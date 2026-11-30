/**
 * Arrhythmia model: S1-S2 protocol on the 2D tissue model, with optional
 * fibrosis (non-conducting cells), a repolarization gradient, and automatic
 * detection of reentry and unidirectional block of the S2 wave.
 *
 * Uses the same solver as the Tissue tab (runTissue): stimulus as a current,
 * no-flux around non-conducting cells, fixed dt = 0.05 ms.
 */

import {
  TissueParams,
  TissueSimulationResults,
  StimulusRegion,
  DEFAULT_SAVE_INTERVAL,
  runTissue,
  rectCells,
  markDisc,
  maskFraction,
  resolveTissueParams
} from './TissueModel';

export interface Rect {
  row: number;    // top row
  col: number;    // left column
  width: number;  // columns
  height: number; // rows
}

export interface CircleRegion {
  row: number;    // centre row
  col: number;    // centre column
  radius: number; // cells
}

export interface ArrhythmiaSimulationParams extends TissueParams {
  s1Amplitude: number;
  s1Duration: number;
  s1StartTime: number;
  s2Amplitude: number;   // 0 disables S2
  s2Duration: number;
  s2StartTime: number;   // = s1StartTime + coupling interval
  s1Location: Rect;
  s2Location: Rect;
  fibrosisPattern: string; // 'none' | 'diffuse' | 'compact' | 'patchy' | 'circular'
  fibrosisDensity: number; // target fibrotic fraction (0..1); ignored for 'circular'
  simulationDuration: number;
  saveInterval: number;
  fibrosisSeed?: number;
  /** Centre and radius of the 'circular' scar. */
  scar?: CircleRegion;
  /** Linear tau_close gradient, left column to right column (ms). null/undefined = uniform. */
  repolarizationGradient?: { left: number; right: number } | null;
}

export type S2Outcome = 'none' | 'no-capture' | 'conducted' | 'unidirectional-block';
export type Side = 'left' | 'right' | 'top' | 'bottom';
export type SideResult = 'conducted' | 'blocked' | 'n/a';

export interface ReentryAnalysis {
  detected: boolean;
  /** Number of cells that activated more often than the stimuli explain (detected needs >= MIN_REENTRY_CELLS). */
  cellCount: number;
  /** Time (ms) of the first extra (reentrant) activation, or null. */
  firstTime: number | null;
  /** Time (ms) of the last extra activation, or null. */
  lastTime: number | null;
  /** Largest number of extra activations of a single cell (= completed reentrant cycles). */
  cycles: number;
  /** True when reentrant activations are still happening in the last 300 ms of the run. */
  sustained: boolean;
}

export interface S2Analysis {
  outcome: S2Outcome;
  sides: Record<Side, SideResult>;
}

export interface ArrhythmiaResults extends TissueSimulationResults {
  reentryDetected: boolean;
  blockDetected: boolean;
  /** Up to 20 cells where reentry first showed up (earliest extra activations). */
  reentryLocations: { row: number; col: number }[];
  /** Cells just outside the S2 region on the side(s) where the S2 wave blocked. */
  blockLocations: { row: number; col: number }[];
  reentry: ReentryAnalysis;
  s2: S2Analysis;
  /** Actual fraction of non-conducting (fibrotic) cells, 0..1. */
  fibroticFraction: number;
  /** Activations per cell explained by the stimuli (1 for S1, 2 with S2). */
  expectedActivations: number;
}

/** Distance (cells) outside the S2 region at which conduction is checked. */
export const S2_PROBE_DISTANCE = 3;
/** A side reached more than this many ms after the fastest side counts as blocked. */
export const S2_BLOCK_DELAY = 40;
/** If no side is reached within this many ms after S2, S2 did not capture. */
export const S2_CAPTURE_WINDOW = 120;
/** Reentry counts as sustained if extra activations occur within this many ms of the end. */
export const SUSTAINED_WINDOW = 300;
/**
 * A response that starts while the cell is being stimulated and lasts less than this
 * fraction of the tissue's median first-beat APD is a graded (local) response to the
 * current in still-refractory tissue, not an action potential. It is not counted as
 * an activation for reentry detection.
 */
export const GRADED_RESPONSE_FRACTION = 0.5;
/** Graded responses are looked for in cells up to this distance (cells) from a stimulus ... */
export const GRADED_RESPONSE_DISTANCE = 3;
/** ... and starting up to this many ms after the stimulus ends. */
export const GRADED_RESPONSE_DELAY = 20;
/** Reentry must re-excite at least this many cells (a reentrant wave re-excites a region, not a cell). */
export const MIN_REENTRY_CELLS = 25;

/**
 * Simple pseudo-random number generator with seed (Park-Miller LCG).
 */
export class SeededRandom {
  private seed: number;

  constructor(seed: number = Date.now()) {
    this.seed = Math.floor(seed) % 2147483647;
    if (this.seed <= 0) this.seed += 2147483646;
  }

  /** Pseudo-random number in (0, 1). */
  next(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Random integer between min and max (inclusive). */
  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
}

function scatterDiscs(
  mask: Uint8Array, rows: number, cols: number, density: number, random: SeededRandom,
  minRadius: number, maxRadius: number, fill: number
): void {
  const target = Math.round(density * rows * cols);
  let count = 0;
  for (let k = 0; k < 2000 && count < target; k++) {
    const cr = random.nextInt(0, rows - 1);
    const cc = random.nextInt(0, cols - 1);
    const radius = random.nextInt(minRadius, maxRadius);
    const r2 = radius * radius;
    for (let i = Math.max(0, cr - radius); i <= Math.min(rows - 1, cr + radius) && count < target; i++) {
      for (let j = Math.max(0, cc - radius); j <= Math.min(cols - 1, cc + radius) && count < target; j++) {
        const di = i - cr;
        const dj = j - cc;
        const c = i * cols + j;
        if (di * di + dj * dj <= r2 && !mask[c] && random.next() < fill) {
          mask[c] = 1;
          count++;
        }
      }
    }
  }
}

/**
 * Generate a fibrosis mask (1 = non-conducting). For diffuse, patchy and compact
 * patterns `density` is the target fibrotic fraction; the actual fraction is
 * within about 1% of it (diffuse is random per cell). 'circular' is one solid
 * disc (a scar) and ignores density.
 */
export function generateFibrosis(
  rows: number,
  cols: number,
  pattern: string,
  density: number,
  seed: number = Date.now(),
  scar?: CircleRegion
): Uint8Array {
  const mask = new Uint8Array(rows * cols);
  const random = new SeededRandom(seed);
  const d = Math.max(0, Math.min(1, density));

  switch (pattern) {
    case 'diffuse':
      for (let c = 0; c < rows * cols; c++) {
        if (random.next() < d) mask[c] = 1;
      }
      break;
    case 'patchy':
      // Many small patches (radius 3-12 cells, 70% filled)
      scatterDiscs(mask, rows, cols, d, random, 3, 12, 0.7);
      break;
    case 'compact':
      // A few large, nearly solid regions (radius 8-20 cells, 90% filled)
      scatterDiscs(mask, rows, cols, d, random, 8, 20, 0.9);
      break;
    case 'circular': {
      const s = scar ?? defaultScar(rows, cols);
      markDisc(mask, rows, cols, s.row, s.col, s.radius);
      break;
    }
    default:
      break;
  }
  return mask;
}

export function defaultScar(rows: number, cols: number): CircleRegion {
  return { row: Math.floor(rows / 2), col: Math.floor(cols / 2), radius: 12 };
}

function rectBounds(rect: Rect, rows: number, cols: number) {
  return {
    r0: Math.max(0, Math.round(rect.row)),
    r1: Math.min(rows - 1, Math.round(rect.row + rect.height) - 1),
    c0: Math.max(0, Math.round(rect.col)),
    c1: Math.min(cols - 1, Math.round(rect.col + rect.width) - 1)
  };
}

/** Where and when a stimulus was applied (cells near it as a 0/1 mask). */
export interface AppliedStimulus {
  mask: Uint8Array;
  startTime: number;
  endTime: number;
}

function medianFirstApd(results: TissueSimulationResults): number {
  const values: number[] = [];
  results.apd.forEach((row) => row.forEach((a) => { if (a > 0) values.push(a); }));
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

/**
 * Reentry: some cell activates more often than the delivered stimuli can explain
 * (once for S1, once more for the S2 wave). An extra activation can only come
 * from a wave that travelled around and re-excited tissue it had already passed.
 * Graded responses (v pushed over 0.5 by the stimulus current in tissue that is
 * still refractory) are not counted as activations.
 */
export function analyzeReentry(
  results: TissueSimulationResults,
  expectedActivations: number,
  duration: number,
  stimuli: AppliedStimulus[] = []
): ReentryAnalysis & { locations: { row: number; col: number }[] } {
  const { rows, cols, beatOffsets, beatActivations, beatApds, nonConducting } = results;
  const n = rows * cols;
  const gradedLimit = GRADED_RESPONSE_FRACTION * medianFirstApd(results);
  let cellCount = 0;
  let cycles = 0;
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  const candidates: { c: number; t: number }[] = [];

  for (let c = 0; c < n; c++) {
    if (nonConducting[c]) continue;
    const acts: number[] = [];
    for (let k = beatOffsets[c]; k < beatOffsets[c + 1]; k++) {
      const t = beatActivations[k];
      const apd = beatApds[k];
      const graded = apd >= 0 && apd < gradedLimit &&
        stimuli.some((s) => s.mask[c] === 1 && t >= s.startTime && t <= s.endTime + GRADED_RESPONSE_DELAY);
      if (!graded) acts.push(t);
    }
    const extra = acts.length - expectedActivations;
    if (extra <= 0) continue;
    cellCount++;
    if (extra > cycles) cycles = extra;
    const tFirstExtra = acts[expectedActivations];
    const tLast = acts[acts.length - 1];
    candidates.push({ c, t: tFirstExtra });
    if (firstTime === null || tFirstExtra < firstTime) firstTime = tFirstExtra;
    if (lastTime === null || tLast > lastTime) lastTime = tLast;
  }

  // Markers: earliest extra activations, spread out (at least 6 cells apart)
  candidates.sort((a, b) => a.t - b.t);
  const locations: { row: number; col: number }[] = [];
  for (let k = 0; k < candidates.length && locations.length < 20; k++) {
    const row = Math.floor(candidates[k].c / cols);
    const col = candidates[k].c % cols;
    if (locations.every((p) => Math.abs(p.row - row) + Math.abs(p.col - col) >= 6)) {
      locations.push({ row, col });
    }
  }

  const detected = cellCount >= MIN_REENTRY_CELLS;
  return {
    detected,
    cellCount,
    firstTime,
    lastTime,
    cycles,
    sustained: detected && lastTime !== null && lastTime >= duration - SUSTAINED_WINDOW,
    locations: detected ? locations : []
  };
}

/**
 * What happened to the S2 wave. For each side of the S2 region we take the time
 * after S2 at which a quarter of the conducting tissue S2_PROBE_DISTANCE cells
 * outside that side has activated. The fastest side shows that S2 captured. A side
 * reached more than S2_BLOCK_DELAY ms after the fastest side was not reached
 * directly (only later, by the wave travelling around), so the S2 wave blocked
 * there. Unidirectional block = at least one side conducts and at least one side
 * blocks. Sides with too little conducting tissue (fibrosis, grid edge) are 'n/a'.
 */
export function analyzeS2(
  results: TissueSimulationResults,
  s2Location: Rect,
  s2StartTime: number,
  s2Enabled: boolean
): S2Analysis & { blockLocations: { row: number; col: number }[] } {
  const sides: Record<Side, SideResult> = { left: 'n/a', right: 'n/a', top: 'n/a', bottom: 'n/a' };
  if (!s2Enabled) return { outcome: 'none', sides, blockLocations: [] };

  const { rows, cols, beatOffsets, beatActivations, nonConducting } = results;
  const { r0, r1, c0, c1 } = rectBounds(s2Location, rows, cols);
  const d = S2_PROBE_DISTANCE;

  const probes: Record<Side, { row: number; col: number }[]> = { left: [], right: [], top: [], bottom: [] };
  if (c0 - d >= 0) for (let i = r0; i <= r1; i++) probes.left.push({ row: i, col: c0 - d });
  if (c1 + d < cols) for (let i = r0; i <= r1; i++) probes.right.push({ row: i, col: c1 + d });
  if (r0 - d >= 0) for (let j = c0; j <= c1; j++) probes.top.push({ row: r0 - d, col: j });
  if (r1 + d < rows) for (let j = c0; j <= c1; j++) probes.bottom.push({ row: r1 + d, col: j });

  // Delay (ms after S2) until a quarter of each side's conducting probe cells activated
  const reach: Partial<Record<Side, number>> = {};
  (Object.keys(probes) as Side[]).forEach((side) => {
    const delays: number[] = [];
    let eligible = 0;
    probes[side].forEach((p) => {
      const c = p.row * cols + p.col;
      if (nonConducting[c]) return;
      eligible++;
      for (let k = beatOffsets[c]; k < beatOffsets[c + 1]; k++) {
        if (beatActivations[k] >= s2StartTime) {
          delays.push(beatActivations[k] - s2StartTime);
          break;
        }
      }
    });
    if (eligible < Math.max(4, 0.25 * probes[side].length)) return; // mostly fibrotic: no verdict
    delays.sort((a, b) => a - b);
    const need = Math.max(1, Math.ceil(0.25 * eligible));
    reach[side] = delays.length >= need ? delays[need - 1] : Infinity;
  });

  const judged = Object.keys(reach) as Side[];
  if (judged.length === 0) return { outcome: 'none', sides, blockLocations: [] };
  const fastest = Math.min(...judged.map((s) => reach[s] as number));
  if (!(fastest <= S2_CAPTURE_WINDOW)) {
    judged.forEach((s) => { sides[s] = 'blocked'; });
    return { outcome: 'no-capture', sides, blockLocations: [] };
  }

  const blockLocations: { row: number; col: number }[] = [];
  let blocked = 0;
  judged.forEach((side) => {
    if ((reach[side] as number) <= fastest + S2_BLOCK_DELAY) {
      sides[side] = 'conducted';
    } else {
      sides[side] = 'blocked';
      blocked++;
      probes[side].forEach((p, idx) => {
        if (idx % 3 === 0 && !nonConducting[p.row * cols + p.col]) blockLocations.push(p);
      });
    }
  });

  return { outcome: blocked > 0 ? 'unidirectional-block' : 'conducted', sides, blockLocations };
}

/**
 * Run the arrhythmia simulation (synchronous; run it in the Web Worker).
 */
export function simulateArrhythmia(
  params: ArrhythmiaSimulationParams,
  progressCallback?: (progress: number) => void
): ArrhythmiaResults {
  const tissueParams = resolveTissueParams(params);
  const { rows, cols } = tissueParams;
  const duration = params.simulationDuration ?? 1500;

  const pattern = params.fibrosisPattern ?? 'none';
  const nonConducting = generateFibrosis(rows, cols, pattern, params.fibrosisDensity ?? 0, params.fibrosisSeed ?? Date.now(), params.scar);

  const s1Location = params.s1Location ?? { row: 0, col: 0, width: 5, height: rows };
  const s2Location = params.s2Location ?? { row: 30, col: 60, width: 20, height: 40 };
  const s2Enabled = (params.s2Amplitude ?? 0) > 0 && (params.s2Duration ?? 0) > 0;
  const s2StartTime = params.s2StartTime ?? 300;

  const stimuli: StimulusRegion[] = [
    {
      startTime: params.s1StartTime ?? 1,
      duration: params.s1Duration ?? 2,
      amplitude: params.s1Amplitude ?? 1,
      cells: rectCells(rows, cols, s1Location.row, s1Location.col, s1Location.width, s1Location.height)
    }
  ];
  if (s2Enabled) {
    stimuli.push({
      startTime: s2StartTime,
      duration: params.s2Duration,
      amplitude: params.s2Amplitude,
      cells: rectCells(rows, cols, s2Location.row, s2Location.col, s2Location.width, s2Location.height)
    });
  }

  const results = runTissue(
    {
      params: tissueParams,
      duration,
      stimuli,
      nonConducting,
      tauCloseGradient: params.repolarizationGradient ?? null,
      saveInterval: params.saveInterval ?? DEFAULT_SAVE_INTERVAL
    },
    progressCallback
  );

  const applied: AppliedStimulus[] = stimuli.map((st) => {
    // The stimulated cells plus a margin (graded responses spread a few cells electrotonically)
    const mask = new Uint8Array(rows * cols);
    const g = GRADED_RESPONSE_DISTANCE;
    st.cells.forEach((c) => {
      const i = Math.floor(c / cols);
      const j = c % cols;
      for (let a = Math.max(0, i - g); a <= Math.min(rows - 1, i + g); a++) {
        for (let b = Math.max(0, j - g); b <= Math.min(cols - 1, j + g); b++) mask[a * cols + b] = 1;
      }
    });
    return { mask, startTime: st.startTime, endTime: st.startTime + st.duration };
  });
  const expectedActivations = s2Enabled ? 2 : 1;
  const reentry = analyzeReentry(results, expectedActivations, duration, applied);
  const s2 = analyzeS2(results, s2Location, s2StartTime, s2Enabled);

  return {
    ...results,
    reentryDetected: reentry.detected,
    reentryLocations: reentry.locations,
    blockDetected: s2.outcome === 'unidirectional-block',
    blockLocations: s2.blockLocations,
    reentry: {
      detected: reentry.detected,
      cellCount: reentry.cellCount,
      firstTime: reentry.firstTime,
      lastTime: reentry.lastTime,
      cycles: reentry.cycles,
      sustained: reentry.sustained
    },
    s2: { outcome: s2.outcome, sides: s2.sides },
    fibroticFraction: maskFraction(nonConducting),
    expectedActivations
  };
}

/** Worker / fallback entry point. */
export const runArrhythmiaRequest = simulateArrhythmia;
