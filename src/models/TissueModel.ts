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
  Beat,
  GridBeats,
  GridBeatTracker,
  beatsOfCell
} from './measurements';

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
}

/** A rectangular or arbitrary set of cells receiving a current pulse. */
export interface StimulusRegion {
  startTime: number;
  duration: number;
  amplitude: number;
  /** Cell indices (row * cols + col). Non-conducting cells are ignored. */
  cells: number[];
}

export interface TissueRunConfig {
  params: TissueParams;
  duration: number;
  stimuli: StimulusRegion[];
  nonConducting?: Uint8Array | null;
  /** Linear tau_close gradient from left column to right column. */
  tauCloseGradient?: { left: number; right: number } | null;
  saveInterval?: number;
  /** Override the time step (ms). Only for numerical checks; the app always uses TISSUE_DT. */
  dtOverride?: number;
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

  // Neighbour table with no-flux built in: a missing or non-conducting neighbour points to the cell itself.
  const nb = new Int32Array(4 * n);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const c = i * cols + j;
      const up = i > 0 && !blocked[c - cols] ? c - cols : c;
      const down = i < rows - 1 && !blocked[c + cols] ? c + cols : c;
      const left = j > 0 && !blocked[c - 1] ? c - 1 : c;
      const right = j < cols - 1 && !blocked[c + 1] ? c + 1 : c;
      nb[4 * c] = up;
      nb[4 * c + 1] = down;
      nb[4 * c + 2] = left;
      nb[4 * c + 3] = right;
    }
  }

  // Per-cell tau_close (only when a gradient is requested)
  let invTauClose: Float64Array | null = null;
  const uniformInvTauClose = 1 / params.tau_close;
  if (config.tauCloseGradient) {
    invTauClose = new Float64Array(n);
    const { left, right } = config.tauCloseGradient;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const pos = cols > 1 ? j / (cols - 1) : 0;
        invTauClose[i * cols + j] = 1 / (left + pos * (right - left));
      }
    }
  }

  let v = new Float64Array(n);
  let vNext = new Float64Array(n);
  const h = new Float64Array(n);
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
  const istim = new Float64Array(n);
  let activeKey = '';

  const nSteps = Math.max(1, Math.round(config.duration / dt));
  const saveEvery = Math.max(1, Math.round(saveInterval / dt));
  const nFrames = Math.floor(nSteps / saveEvery) + 1;
  const frames = new Float32Array(nFrames * n);
  const frameTimes: number[] = [0];
  let frameIndex = 1;
  frames.set(v, 0);

  const tracker = new GridBeatTracker(n);
  const progressEvery = Math.max(1, Math.floor(nSteps / 100));

  for (let k = 0; k < nSteps; k++) {
    // Update the stimulus current when the set of active stimuli changes
    let key = '';
    for (let s = 0; s < stimuli.length; s++) {
      if (k >= stimuli[s].kStart && k < stimuli[s].kEnd) key += s + ',';
    }
    if (key !== activeKey) {
      istim.fill(0);
      for (let s = 0; s < stimuli.length; s++) {
        const st = stimuli[s];
        if (k >= st.kStart && k < st.kEnd) {
          for (let q = 0; q < st.cells.length; q++) istim[st.cells[q]] += st.amplitude;
        }
      }
      activeKey = key;
    }

    stepCells(v, vNext, h, nb, blocked, istim, invTauClose, uniformInvTauClose, D, dt, tau_in, tau_out, tau_open, v_gate, tracker, (k + 1) * dt);

    const tmp = v;
    v = vNext;
    vNext = tmp;

    if ((k + 1) % saveEvery === 0) {
      frames.set(v, frameIndex * n);
      frameTimes.push((k + 1) * dt);
      frameIndex++;
    }
    if (onProgress && (k % progressEvery === 0)) onProgress((100 * k) / nSteps);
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
    ...beats
  };
}

/** One forward Euler step for all cells (kept as a separate function so V8 optimizes it well). */
function stepCells(
  v: Float64Array, vNext: Float64Array, h: Float64Array, nb: Int32Array, blocked: Uint8Array,
  istim: Float64Array, invTauClose: Float64Array | null, uniformInvTauClose: number,
  D: number, dt: number, tau_in: number, tau_out: number, tau_open: number, v_gate: number,
  tracker: GridBeatTracker, tNew: number
): void {
  const inBeat = tracker.inBeat;
  const n = v.length;
  const invTauIn = 1 / tau_in;
  const invTauOut = 1 / tau_out;
  const invTauOpen = 1 / tau_open;
  for (let c = 0; c < n; c++) {
    if (blocked[c]) {
      vNext[c] = 0;
      continue;
    }
    const vc = v[c];
    const hc = h[c];
    const b = 4 * c;
    const lap = v[nb[b]] + v[nb[b + 1]] + v[nb[b + 2]] + v[nb[b + 3]] - 4 * vc;
    const dv = D * lap + hc * vc * vc * (1 - vc) * invTauIn - vc * invTauOut + istim[c];
    let vn = vc + dt * dv;
    vn = vn < 0 ? 0 : vn > 1 ? 1 : vn;
    vNext[c] = vn;
    // Beat detection on the same pass: v up through 0.5 starts a beat, v down through 0.1 ends it
    if (inBeat[c] === 0) {
      if (vc < ACTIVATION_THRESHOLD && vn >= ACTIVATION_THRESHOLD) tracker.activate(c, tNew, dt, vc, vn);
    } else if (vc > REPOLARIZATION_THRESHOLD && vn <= REPOLARIZATION_THRESHOLD) {
      tracker.repolarize(c, tNew, dt, vc, vn);
    }
    const hn = vc < v_gate
      ? hc + dt * (1 - hc) * invTauOpen
      : hc - dt * hc * (invTauClose !== null ? invTauClose[c] : uniformInvTauClose);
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

/** All beats of one cell: activation time and APD per beat (apd null if not repolarized). */
export function getCellBeats(results: TissueSimulationResults, row: number, col: number): Beat[] {
  return beatsOfCell(results, row * results.cols + col);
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
