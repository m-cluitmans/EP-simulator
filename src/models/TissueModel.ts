/**
 * Tissue model: 2D monodomain reaction-diffusion with Mitchell-Schaeffer cells.
 *
 *   dv/dt = D * lap(v) + h v^2 (1 - v) / tau_in - v / tau_out + I_stim
 *   dh/dt = (1 - h) / tau_open  if v < v_gate,  -h / tau_close otherwise
 *
 * - Isotropic: D is a scalar (same conduction in every direction).
 * - Space in grid cells (dx = 1), time in ms, voltage normalized 0..1.
 * - Forward Euler with a fixed time step TISSUE_DT = 0.05 ms.
 * - Stimuli are currents added to dv/dt inside the step.
 * - tau_close and tau_in are per-cell arrays (a gradient, or a ParamEvent that
 *   changes them during the run); the other parameters are the same everywhere.
 * - Grid edges and non-conducting cells (obstacle, fibrosis) are no-flux:
 *   a non-conducting neighbour is replaced by the cell's own voltage in the
 *   Laplacian, so no current flows into it. Non-conducting cells are not simulated.
 *
 * Stability: forward Euler for the 5-point Laplacian needs D * dt / dx^2 <= 0.25,
 * i.e. D <= 5 at dt = 0.05. The UI caps D at MAX_DIFFUSION = 2 for a safety margin
 * (conduction velocity at D = 2 differs < 2% from a run with dt = 0.01).
 */

import { MsParams, DEFAULT_MS_PARAMS } from './MitchellSchaefferModel';
import {
  ACTIVATION_THRESHOLD,
  REPOLARIZATION_THRESHOLD,
  ClassifiedBeat,
  GridBeats,
  GridBeatTracker,
  StimulusWindow,
  STIMULUS_RESPONSE_DISTANCE,
  beatsOfCell,
  classifyBeats
} from './measurements';
import { SIMD_KERNEL_BYTES } from './simdKernel';

/** Fixed time step (ms) for all tissue and arrhythmia simulations. */
export const TISSUE_DT = 0.05;
/** Frames are stored every this many ms. */
export const DEFAULT_SAVE_INTERVAL = 5;
/** Largest diffusion coefficient the UI should allow (cells^2/ms). */
export const MAX_DIFFUSION = 2;
/** Smallest diffusion coefficient the UI should allow (cells^2/ms); below this conduction fails on the grid. */
export const MIN_DIFFUSION = 0.02;

export interface TissueParams extends MsParams {
  rows: number;                 // Number of rows in the tissue grid
  cols: number;                 // Number of columns in the tissue grid
  diffusionCoefficient: number; // D (cells^2/ms)
  deltax: number;               // Grid spacing (cells), keep at 1
}

export const DEFAULT_TISSUE_PARAMS: TissueParams = {
  tau_in: DEFAULT_MS_PARAMS.tau_in,
  tau_out: DEFAULT_MS_PARAMS.tau_out,
  tau_open: DEFAULT_MS_PARAMS.tau_open,
  tau_close: DEFAULT_MS_PARAMS.tau_close,
  v_gate: DEFAULT_MS_PARAMS.v_gate,
  dt: TISSUE_DT,
  rows: 100,
  cols: 100,
  diffusionCoefficient: 0.1,
  deltax: 1.0
};

/**
 * One stored frame. `v[row][col]` is the voltage; each row is a Float32Array
 * view into the shared `frames` buffer of the results (no copy).
 */
export interface TissueFrame {
  v: Float32Array[];
  time: number;
}
/** @deprecated use TissueFrame (frames no longer carry h). */
export type TissueData = TissueFrame;

export interface TissueSimulationResults extends GridBeats {
  rows: number;
  cols: number;
  dt: number;
  saveInterval: number;
  /** All frames, voltage only: frame k, cell (r, c) is at k * rows * cols + r * cols + c. */
  frames: Float32Array;
  /** Time (ms) of each frame. */
  frameTimes: number[];
  /** Frames as row views over `frames` (snapshots[k].v[row][col]). */
  snapshots: TissueFrame[];
  /** First activation time (ms, v up through 0.5); -1 if never activated. */
  activationTimes: number[][];
  /** APD (ms) of the first beat (to v down through 0.1); -1 if none completed. */
  apd: number[][];
  /** 1 = non-conducting (obstacle or fibrosis), length rows * cols. */
  nonConducting: Uint8Array;
  /** The stimuli that were applied (for telling stimulus responses from beats). */
  stimuli: AppliedStimulus[];
}

/**
 * A stimulus as applied: when it was on, and which cells were close enough to it
 * (the stimulated cells plus STIMULUS_RESPONSE_DISTANCE) for a stimulus response.
 */
export interface AppliedStimulus extends StimulusWindow {
  /** 1 = within STIMULUS_RESPONSE_DISTANCE cells of a stimulated cell; length rows * cols. */
  near: Uint8Array;
}

/** A rectangular or arbitrary set of cells receiving a current pulse. */
export interface StimulusRegion {
  startTime: number;
  duration: number;
  amplitude: number;
  /** Cell indices (row * cols + col). Non-conducting cells are ignored. */
  cells: number[];
}

/**
 * A change of a cell parameter during the run (an intervention): from `time` (ms) on,
 * the cells (all cells when null) use the new value. Applied before the step that
 * starts at `time`, so an event at time 0 equals the static setting.
 */
export interface ParamEvent {
  time: number;
  param: 'tau_close' | 'tau_in';
  value: number;
  cells: number[] | null;
}

export interface TissueRunConfig {
  params: TissueParams;
  duration: number;
  stimuli: StimulusRegion[];
  nonConducting?: Uint8Array | null;
  /** Linear tau_close gradient from left column to right column. */
  tauCloseGradient?: { left: number; right: number } | null;
  /** Parameter changes during the run, applied in time order. */
  paramEvents?: ParamEvent[];
  saveInterval?: number;
  /** Override the time step (ms). Only for numerical checks; the app always uses TISSUE_DT. */
  dtOverride?: number;
  /** Use the WebAssembly SIMD kernel when the platform has it (default true). Same results either way. */
  useSimd?: boolean;
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

/** Cells of a rectangle given by its top-left corner, clipped to the grid. */
export function rectCells(rows: number, cols: number, row: number, col: number, width: number, height: number): number[] {
  const cells: number[] = [];
  const r0 = Math.max(0, Math.round(row));
  const c0 = Math.max(0, Math.round(col));
  const r1 = Math.min(rows, Math.round(row + height));
  const c1 = Math.min(cols, Math.round(col + width));
  for (let i = r0; i < r1; i++) {
    for (let j = c0; j < c1; j++) cells.push(i * cols + j);
  }
  return cells;
}

/** Square of side `size` centred on (row, col), clipped to the grid. */
export function centredSquareCells(rows: number, cols: number, row: number, col: number, size: number): number[] {
  const half = Math.floor(size / 2);
  return rectCells(rows, cols, row - half, col - half, size, size);
}

/** Mark a filled disc (distance <= radius from the centre) in a mask. */
export function markDisc(mask: Uint8Array, rows: number, cols: number, row: number, col: number, radius: number): void {
  const r2 = radius * radius;
  const i0 = Math.max(0, Math.floor(row - radius));
  const i1 = Math.min(rows - 1, Math.ceil(row + radius));
  const j0 = Math.max(0, Math.floor(col - radius));
  const j1 = Math.min(cols - 1, Math.ceil(col + radius));
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const di = i - row;
      const dj = j - col;
      if (di * di + dj * dj <= r2) mask[i * cols + j] = 1;
    }
  }
}

/** Fraction of cells in a mask that are set. */
export function maskFraction(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return mask.length > 0 ? n / mask.length : 0;
}

// ---------------------------------------------------------------------------
// Core solver
// ---------------------------------------------------------------------------

/**
 * Run the tissue model. Used by the Tissue and the Arrhythmia modules.
 */
export function runTissue(config: TissueRunConfig, onProgress?: (percent: number) => void): TissueSimulationResults {
  const { params } = config;
  const rows = params.rows;
  const cols = params.cols;
  const n = rows * cols;
  const dt = config.dtOverride ?? TISSUE_DT;
  const dx = params.deltax > 0 ? params.deltax : 1;
  const D = params.diffusionCoefficient / (dx * dx);
  const { tau_in, tau_out, tau_open, v_gate } = params;
  const saveInterval = config.saveInterval ?? DEFAULT_SAVE_INTERVAL;

  const blocked = config.nonConducting ?? new Uint8Array(n);
  const mesh = buildMesh(rows, cols, blocked);
  const consts = new StepConstants(D, dt, tau_out, tau_open, v_gate);
  const solver = createSolver(n, cols, mesh, consts, config.useSimd ?? true);

  // Per-cell 1/tau_close (uniform unless a gradient is requested)
  const invTauClose = solver.invTauClose;
  if (config.tauCloseGradient) {
    const { left, right } = config.tauCloseGradient;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const pos = cols > 1 ? j / (cols - 1) : 0;
        invTauClose[i * cols + j] = 1 / (left + pos * (right - left));
      }
    }
  } else {
    invTauClose.fill(1 / params.tau_close);
  }
  solver.invTauIn.fill(1 / tau_in);

  // Parameter events as steps, in time order (stable for equal times)
  const events = (config.paramEvents ?? [])
    .filter((e) => e.value > 0 && e.time >= 0)
    .map((e, i) => ({ k: Math.round(e.time / dt), i, e }))
    .sort((a, b) => a.k - b.k || a.i - b.i);
  let nextEvent = 0;
  const applyEvent = (e: ParamEvent) => {
    const target = e.param === 'tau_close' ? invTauClose : solver.invTauIn;
    const inv = 1 / e.value;
    if (e.cells === null) {
      target.fill(inv);
    } else {
      for (const c of e.cells) if (c >= 0 && c < n) target[c] = inv;
    }
  };

  // Non-conducting cells are never updated: they stay at v = 0, h = 0 in both buffers.
  let v = solver.vA;
  let vNext = solver.vB;
  let aToB = true;
  const h = solver.h;
  for (let c = 0; c < n; c++) h[c] = blocked[c] ? 0 : 1;

  // Stimuli as step ranges
  const stimuli = config.stimuli
    .filter((s) => s.amplitude !== 0 && s.duration > 0 && s.cells.length > 0)
    .map((s) => ({
      kStart: Math.round(s.startTime / dt),
      kEnd: Math.round((s.startTime + s.duration) / dt),
      amplitude: s.amplitude,
      cells: s.cells.filter((c) => c >= 0 && c < n && !blocked[c])
    }));
  const istim = solver.istim;
  let activeSet = 0; // bit s is set while stimulus s is on

  const nSteps = Math.max(1, Math.round(config.duration / dt));
  const saveEvery = Math.max(1, Math.round(saveInterval / dt));
  const nFrames = Math.floor(nSteps / saveEvery) + 1;
  const frames = new Float32Array(nFrames * n);
  const frameTimes: number[] = [0];
  let frameIndex = 1;
  frames.set(v, 0);

  const tracker = new GridBeatTracker(n);
  const progressEvery = Math.max(1, Math.floor(nSteps / 100));

  for (let step = 0; step < nSteps; step++) {
    while (nextEvent < events.length && events[nextEvent].k <= step) applyEvent(events[nextEvent++].e);
    // Rebuild the stimulus current only when the set of active stimuli changes
    let set = 0;
    for (let s = 0; s < stimuli.length; s++) {
      if (step >= stimuli[s].kStart && step < stimuli[s].kEnd) set |= 1 << s;
    }
    if (set !== activeSet) {
      istim.fill(0);
      for (let s = 0; s < stimuli.length; s++) {
        if (set & (1 << s)) {
          const st = stimuli[s];
          for (let q = 0; q < st.cells.length; q++) istim[st.cells[q]] += st.amplitude;
        }
      }
      activeSet = set;
    }

    const tNew = (step + 1) * dt;
    solver.stepRuns(aToB);
    stepIrregular(v, vNext, h, istim, invTauClose, solver.invTauIn, mesh.irregular, mesh.nb, consts);
    if (solver.crossings) {
      tracker.checkCells(v, vNext, tNew, dt, solver.events, solver.crossings(aToB));
    } else {
      tracker.scan(v, vNext, tNew, dt);
    }

    const tmp = v;
    v = vNext;
    vNext = tmp;
    aToB = !aToB;

    if ((step + 1) % saveEvery === 0) {
      frames.set(v, frameIndex * n);
      frameTimes.push(tNew);
      frameIndex++;
    }
    if (onProgress && (step % progressEvery === 0)) onProgress((100 * step) / nSteps);
  }
  if (onProgress) onProgress(100);

  const beats = tracker.finish();

  const activationTimes: number[][] = [];
  const apd: number[][] = [];
  for (let i = 0; i < rows; i++) {
    const actRow: number[] = new Array(cols);
    const apdRow: number[] = new Array(cols);
    for (let j = 0; j < cols; j++) {
      const c = i * cols + j;
      const first = beats.beatOffsets[c];
      if (first < beats.beatOffsets[c + 1]) {
        actRow[j] = beats.beatActivations[first];
        apdRow[j] = beats.beatApds[first];
      } else {
        actRow[j] = -1;
        apdRow[j] = -1;
      }
    }
    activationTimes.push(actRow);
    apd.push(apdRow);
  }

  return {
    rows,
    cols,
    dt,
    saveInterval: saveEvery * dt,
    frames,
    frameTimes,
    snapshots: buildSnapshots(frames, frameTimes, rows, cols),
    activationTimes,
    apd,
    nonConducting: blocked,
    stimuli: stimuli.map((st) => ({
      startTime: st.kStart * dt,
      endTime: st.kEnd * dt,
      near: nearMask(st.cells, rows, cols, STIMULUS_RESPONSE_DISTANCE)
    })),
    ...beats
  };
}

/** Cells within `distance` (square neighbourhood) of any of the given cells. */
function nearMask(cells: number[], rows: number, cols: number, distance: number): Uint8Array {
  const mask = new Uint8Array(rows * cols);
  for (const c of cells) {
    const i = Math.floor(c / cols);
    const j = c % cols;
    for (let a = Math.max(0, i - distance); a <= Math.min(rows - 1, i + distance); a++) {
      for (let b = Math.max(0, j - distance); b <= Math.min(cols - 1, j + distance); b++) mask[a * cols + b] = 1;
    }
  }
  return mask;
}

/**
 * Grid layout for the solver. A conducting cell whose four neighbours all exist
 * and conduct is "regular": regular cells are stored as runs of consecutive
 * indices and use direct neighbour indices. All other conducting cells (grid
 * edge, next to non-conducting tissue) are "irregular" and use the neighbour
 * table, in which a missing or non-conducting neighbour points to the cell
 * itself (no-flux). Non-conducting cells are in neither list.
 */
interface Mesh {
  runStart: Int32Array;
  runEnd: Int32Array;
  irregular: Int32Array;
  nb: Int32Array;
}

function buildMesh(rows: number, cols: number, blocked: Uint8Array): Mesh {
  const n = rows * cols;
  const nb = new Int32Array(4 * n);
  const starts: number[] = [];
  const ends: number[] = [];
  const irregular: number[] = [];
  for (let i = 0; i < rows; i++) {
    let runOpen = -1;
    for (let j = 0; j < cols; j++) {
      const c = i * cols + j;
      let regular = false;
      if (!blocked[c]) {
        const hasUp = i > 0 && !blocked[c - cols];
        const hasDown = i < rows - 1 && !blocked[c + cols];
        const hasLeft = j > 0 && !blocked[c - 1];
        const hasRight = j < cols - 1 && !blocked[c + 1];
        nb[4 * c] = hasUp ? c - cols : c;
        nb[4 * c + 1] = hasDown ? c + cols : c;
        nb[4 * c + 2] = hasLeft ? c - 1 : c;
        nb[4 * c + 3] = hasRight ? c + 1 : c;
        regular = hasUp && hasDown && hasLeft && hasRight;
        if (!regular) irregular.push(c);
      }
      if (regular && runOpen < 0) runOpen = c;
      if (!regular && runOpen >= 0) {
        starts.push(runOpen);
        ends.push(c);
        runOpen = -1;
      }
    }
    if (runOpen >= 0) {
      starts.push(runOpen);
      ends.push(i * cols + cols);
    }
  }
  return { runStart: Int32Array.from(starts), runEnd: Int32Array.from(ends), irregular: Int32Array.from(irregular), nb };
}

/** Constants of the forward Euler step (computed once per run). */
class StepConstants {
  readonly D: number;
  readonly dt: number;
  readonly invTauOut: number;
  readonly invTauOpen: number;
  readonly vGate: number;
  constructor(D: number, dt: number, tau_out: number, tau_open: number, vGate: number) {
    this.D = D;
    this.dt = dt;
    this.invTauOut = 1 / tau_out;
    this.invTauOpen = 1 / tau_open;
    this.vGate = vGate;
  }
}

/**
 * The solver's arrays and its update of the regular runs. With WebAssembly SIMD
 * available the arrays live in WebAssembly memory and the runs are updated by
 * the module in simdKernel.ts (two cells per instruction, the same operations in
 * the same order as stepRuns below, so bit-for-bit the same results). Otherwise
 * plain typed arrays and the JavaScript stepRuns are used.
 */
interface Solver {
  vA: Float64Array;
  vB: Float64Array;
  h: Float64Array;
  istim: Float64Array;
  invTauClose: Float64Array;
  invTauIn: Float64Array;
  /** Update the regular runs from vA into vB (aToB) or from vB into vA. */
  stepRuns: (aToB: boolean) => void;
  /**
   * SIMD pre-filter for beat detection: writes the cells that may have crossed 0.5
   * up or 0.1 down during the last step into `events` and returns their number.
   * null: use GridBeatTracker.scan instead.
   */
  crossings: ((aToB: boolean) => number) | null;
  events: Int32Array;
}

let simdModule: WebAssembly.Module | null | undefined;

/** The compiled SIMD kernel, or null when this platform cannot run it. */
function getSimdModule(): WebAssembly.Module | null {
  if (simdModule === undefined) {
    try {
      simdModule = typeof WebAssembly !== 'undefined' && WebAssembly.validate(SIMD_KERNEL_BYTES)
        ? new WebAssembly.Module(SIMD_KERNEL_BYTES)
        : null;
    } catch {
      simdModule = null;
    }
  }
  return simdModule;
}

/** True when this platform runs the WebAssembly SIMD kernel (otherwise the JavaScript kernel is used). */
export function simdKernelAvailable(): boolean {
  return getSimdModule() !== null;
}

type SimdCrossings = (oldOff: number, newOff: number, n: number, eventsOff: number, act: number, rep: number) => number;
type SimdStepRuns = (
  vOff: number, vNextOff: number, hOff: number, istimOff: number, invTauCloseOff: number, invTauInOff: number,
  runsOff: number, nRuns: number, colsBytes: number,
  D: number, dt: number, invTauOut: number, invTauOpen: number, vGate: number
) => void;

function createSolver(n: number, cols: number, mesh: Mesh, k: StepConstants, useSimd: boolean): Solver {
  const wasm = useSimd ? getSimdModule() : null;
  if (wasm) {
    try {
      const nRuns = mesh.runStart.length;
      const bytes = 6 * 8 * n + 8 * nRuns + 4 * (n + 2);
      const memory = new WebAssembly.Memory({ initial: Math.ceil(bytes / 65536) + 1 });
      const exports = new WebAssembly.Instance(wasm, { env: { mem: memory } }).exports;
      const step = exports.stepRuns as SimdStepRuns;
      const crossings = exports.crossings as SimdCrossings;
      const buf = memory.buffer;
      const [offA, offB, offH, offIs, offItc, offIti, offRuns] = [0, 8 * n, 16 * n, 24 * n, 32 * n, 40 * n, 48 * n];
      const offEvents = offRuns + 8 * nRuns;
      const runs = new Int32Array(buf, offRuns, 2 * nRuns);
      for (let r = 0; r < nRuns; r++) {
        runs[2 * r] = mesh.runStart[r];
        runs[2 * r + 1] = mesh.runEnd[r];
      }
      const colsBytes = 8 * cols;
      return {
        vA: new Float64Array(buf, offA, n),
        vB: new Float64Array(buf, offB, n),
        h: new Float64Array(buf, offH, n),
        istim: new Float64Array(buf, offIs, n),
        invTauClose: new Float64Array(buf, offItc, n),
        invTauIn: new Float64Array(buf, offIti, n),
        stepRuns: (aToB) => step(
          aToB ? offA : offB, aToB ? offB : offA, offH, offIs, offItc, offIti, offRuns, nRuns, colsBytes,
          k.D, k.dt, k.invTauOut, k.invTauOpen, k.vGate
        ),
        crossings: (aToB) => crossings(
          aToB ? offA : offB, aToB ? offB : offA, n, offEvents, ACTIVATION_THRESHOLD, REPOLARIZATION_THRESHOLD
        ),
        events: new Int32Array(buf, offEvents, n + 2)
      };
    } catch {
      // fall through to the JavaScript kernel
    }
  }
  const solver: Solver = {
    vA: new Float64Array(n),
    vB: new Float64Array(n),
    h: new Float64Array(n),
    istim: new Float64Array(n),
    invTauClose: new Float64Array(n),
    invTauIn: new Float64Array(n),
    stepRuns: (aToB) => stepRuns(
      aToB ? solver.vA : solver.vB, aToB ? solver.vB : solver.vA, solver.h, solver.istim, solver.invTauClose, solver.invTauIn,
      mesh.runStart, mesh.runEnd, cols, k
    ),
    crossings: null,
    events: new Int32Array(0)
  };
  return solver;
}

/*
 * The two step functions below do the same forward Euler update and differ only
 * in how the Laplacian finds the neighbours (direct indices vs the neighbour table).
 * For each cell:
 *   dv = D lap(v) + h v^2 (1 - v) / tau_in - v / tau_out + I_stim;  v += dt dv (clamped to 0..1)
 *   h += dt (1 - h) / tau_open if v < v_gate, else h -= dt h / tau_close (clamped to 0..1)
 * Keep both copies (and the SIMD kernel, scripts/build-simd-kernel.js) identical,
 * operation for operation, so a cell gets bit-for-bit the same result whichever
 * list it is in and whichever kernel runs. Beat detection runs afterwards in
 * GridBeatTracker.scan (a separate tight loop is faster than branching here).
 */

function stepRuns(
  v: Float64Array, vNext: Float64Array, h: Float64Array, istim: Float64Array, invTauClose: Float64Array, invTauIn: Float64Array,
  runStart: Int32Array, runEnd: Int32Array, cols: number, k: StepConstants
): void {
  const D = k.D;
  const dt = k.dt;
  const invTauOut = k.invTauOut;
  const invTauOpen = k.invTauOpen;
  const vGate = k.vGate;
  for (let r = 0; r < runStart.length; r++) {
    const end = runEnd[r];
    for (let c = runStart[r]; c < end; c++) {
      const vc = v[c];
      const hc = h[c];
      const lap = v[c - cols] + v[c + cols] + v[c - 1] + v[c + 1] - 4 * vc;
      const dv = D * lap + hc * vc * vc * (1 - vc) * invTauIn[c] - vc * invTauOut + istim[c];
      let vn = vc + dt * dv;
      vn = vn < 0 ? 0 : vn > 1 ? 1 : vn;
      vNext[c] = vn;
      const hn = vc < vGate ? hc + dt * (1 - hc) * invTauOpen : hc - dt * hc * invTauClose[c];
      h[c] = hn < 0 ? 0 : hn > 1 ? 1 : hn;
    }
  }
}

function stepIrregular(
  v: Float64Array, vNext: Float64Array, h: Float64Array, istim: Float64Array, invTauClose: Float64Array, invTauIn: Float64Array,
  cells: Int32Array, nb: Int32Array, k: StepConstants
): void {
  const D = k.D;
  const dt = k.dt;
  const invTauOut = k.invTauOut;
  const invTauOpen = k.invTauOpen;
  const vGate = k.vGate;
  for (let q = 0; q < cells.length; q++) {
    const c = cells[q];
    const vc = v[c];
    const hc = h[c];
    const b = 4 * c;
    const lap = v[nb[b]] + v[nb[b + 1]] + v[nb[b + 2]] + v[nb[b + 3]] - 4 * vc;
    const dv = D * lap + hc * vc * vc * (1 - vc) * invTauIn[c] - vc * invTauOut + istim[c];
    let vn = vc + dt * dv;
    vn = vn < 0 ? 0 : vn > 1 ? 1 : vn;
    vNext[c] = vn;
    const hn = vc < vGate ? hc + dt * (1 - hc) * invTauOpen : hc - dt * hc * invTauClose[c];
    h[c] = hn < 0 ? 0 : hn > 1 ? 1 : hn;
  }
}

/** Build row-view snapshots over a frames buffer (no copy). */
export function buildSnapshots(frames: Float32Array, frameTimes: number[], rows: number, cols: number): TissueFrame[] {
  const n = rows * cols;
  const snapshots: TissueFrame[] = [];
  for (let k = 0; k < frameTimes.length; k++) {
    const v: Float32Array[] = new Array(rows);
    for (let i = 0; i < rows; i++) {
      v[i] = frames.subarray(k * n + i * cols, k * n + (i + 1) * cols);
    }
    snapshots.push({ v, time: frameTimes[k] });
  }
  return snapshots;
}

// ---------------------------------------------------------------------------
// Result accessors for the UI
// ---------------------------------------------------------------------------

/** Voltage of one cell in one frame. */
export function frameValue(results: TissueSimulationResults, frame: number, row: number, col: number): number {
  return results.frames[frame * results.rows * results.cols + row * results.cols + col];
}

/** Voltage trace of one cell over all frames. */
export function cellTrace(results: TissueSimulationResults, row: number, col: number): { time: number[]; v: number[] } {
  const n = results.rows * results.cols;
  const c = row * results.cols + col;
  const v: number[] = new Array(results.frameTimes.length);
  for (let k = 0; k < v.length; k++) v[k] = results.frames[k * n + c];
  return { time: results.frameTimes.slice(), v };
}

/** Stimulus windows that can explain a response of cell c (stimuli close enough to it). */
export function stimulusWindowsOfCell(results: TissueSimulationResults, c: number): StimulusWindow[] {
  return (results.stimuli ?? []).filter((s) => s.near[c] === 1);
}

const medianApdCache = new WeakMap<TissueSimulationResults, number | null>();

/** Median first-beat APD over the tissue (ms), or null; the reference for a cell whose first beat did not repolarize. */
export function medianFirstApd(results: TissueSimulationResults): number | null {
  if (medianApdCache.has(results)) return medianApdCache.get(results) as number | null;
  const values: number[] = [];
  const { beatOffsets, beatApds } = results;
  for (let c = 0; c + 1 < beatOffsets.length; c++) {
    if (beatOffsets[c] < beatOffsets[c + 1] && beatApds[beatOffsets[c]] > 0) values.push(beatApds[beatOffsets[c]]);
  }
  values.sort((a, b) => a - b);
  const median = values.length > 0 ? values[Math.floor(values.length / 2)] : null;
  medianApdCache.set(results, median);
  return median;
}

/**
 * All responses of one cell: activation time and APD per response (apd null if
 * not repolarized), each marked as a beat or a stimulus response (see
 * isStimulusResponse in measurements.ts).
 */
export function getCellBeats(results: TissueSimulationResults, row: number, col: number): ClassifiedBeat[] {
  const c = row * results.cols + col;
  return classifyBeats(beatsOfCell(results, c), stimulusWindowsOfCell(results, c), medianFirstApd(results));
}

/** True when the cell is non-conducting (obstacle or fibrosis). */
export function isNonConducting(results: TissueSimulationResults, row: number, col: number): boolean {
  return results.nonConducting[row * results.cols + col] === 1;
}

/**
 * Conduction velocity (cells/ms) along a row, from first activation times at two columns.
 * Returns null if either column did not activate.
 */
export function conductionVelocity(results: TissueSimulationResults, row: number, colA: number, colB: number): number | null {
  const a = results.activationTimes[row][colA];
  const b = results.activationTimes[row][colB];
  if (a < 0 || b < 0 || b === a) return null;
  return Math.abs(colB - colA) / Math.abs(b - a);
}

// ---------------------------------------------------------------------------
// Tissue tab request (worker + main-thread fallback)
// ---------------------------------------------------------------------------

export interface TissueStimulusParams {
  // Planar stimulus (left edge, full height)
  startTime?: number;
  duration?: number;
  amplitude?: number;
  width?: number;
  // S1 (planar, left edge) and S2 (square centred on s2Row, s2Col)
  s1StartTime?: number;
  s1Duration?: number;
  s1Amplitude?: number;
  s2StartTime?: number;
  s2Duration?: number;
  s2Amplitude?: number;
  s2Row?: number;
  s2Col?: number;
  s2Size?: number;
}

export interface TissueSimulationRequest {
  params?: Partial<TissueParams>;
  duration?: number;
  stimulusType?: 'planar' | 's1s2' | 'none';
  stimulusParams?: TissueStimulusParams;
  hasObstacle?: boolean;
  obstacleCenter?: { row: number; col: number };
  obstacleRadius?: number;
  hasRepolarizationGradient?: boolean;
  tauCloseValues?: { left: number; right: number };
  saveInterval?: number;
}

export const DEFAULT_TISSUE_DURATION = 600;
export const DEFAULT_STIMULUS_WIDTH = 5;
export const DEFAULT_S2_SIZE = 10;

/** Merge request params with defaults (`??`, so 0 is kept). */
export function resolveTissueParams(p: Partial<TissueParams> | undefined): TissueParams {
  const d = DEFAULT_TISSUE_PARAMS;
  const q = p ?? {};
  return {
    tau_in: q.tau_in ?? d.tau_in,
    tau_out: q.tau_out ?? d.tau_out,
    tau_open: q.tau_open ?? d.tau_open,
    tau_close: q.tau_close ?? d.tau_close,
    v_gate: q.v_gate ?? d.v_gate,
    dt: TISSUE_DT,
    rows: q.rows ?? d.rows,
    cols: q.cols ?? d.cols,
    diffusionCoefficient: q.diffusionCoefficient ?? d.diffusionCoefficient,
    deltax: q.deltax ?? d.deltax
  };
}

/** Run a Tissue tab simulation from a request object. */
export function runTissueRequest(request: TissueSimulationRequest, onProgress?: (percent: number) => void): TissueSimulationResults {
  const params = resolveTissueParams(request.params);
  const { rows, cols } = params;
  const sp = request.stimulusParams ?? {};
  const width = sp.width ?? DEFAULT_STIMULUS_WIDTH;
  const stimuli: StimulusRegion[] = [];

  if (request.stimulusType === 's1s2') {
    stimuli.push({
      startTime: sp.s1StartTime ?? sp.startTime ?? 1,
      duration: sp.s1Duration ?? sp.duration ?? 1,
      amplitude: sp.s1Amplitude ?? sp.amplitude ?? 1,
      cells: rectCells(rows, cols, 0, 0, width, rows)
    });
    stimuli.push({
      startTime: sp.s2StartTime ?? 450,
      duration: sp.s2Duration ?? 1,
      amplitude: sp.s2Amplitude ?? 1,
      cells: centredSquareCells(
        rows, cols,
        sp.s2Row ?? Math.floor(rows / 2),
        sp.s2Col ?? Math.floor(cols * 0.75),
        sp.s2Size ?? DEFAULT_S2_SIZE
      )
    });
  } else if (request.stimulusType !== 'none') {
    stimuli.push({
      startTime: sp.startTime ?? sp.s1StartTime ?? 1,
      duration: sp.duration ?? sp.s1Duration ?? 1,
      amplitude: sp.amplitude ?? sp.s1Amplitude ?? 1,
      cells: rectCells(rows, cols, 0, 0, width, rows)
    });
  }

  let nonConducting: Uint8Array | null = null;
  if (request.hasObstacle) {
    nonConducting = new Uint8Array(rows * cols);
    const centre = request.obstacleCenter ?? { row: Math.floor(rows / 2), col: Math.floor(cols / 2) };
    markDisc(nonConducting, rows, cols, centre.row, centre.col, request.obstacleRadius ?? 10);
  }

  return runTissue(
    {
      params,
      duration: request.duration ?? DEFAULT_TISSUE_DURATION,
      stimuli,
      nonConducting,
      tauCloseGradient: request.hasRepolarizationGradient ? request.tauCloseValues ?? { left: 60, right: 100 } : null,
      saveInterval: request.saveInterval ?? DEFAULT_SAVE_INTERVAL
    },
    onProgress
  );
}
