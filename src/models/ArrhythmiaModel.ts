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
  ParamEvent,
  DEFAULT_SAVE_INTERVAL,
  runTissue,
  rectCells,
  markDisc,
  maskFraction,
  medianFirstApd,
  resolveTissueParams,
  stimulusWindowsOfCell
} from './TissueModel';
import { Beat, beatsOfCell, classifyBeats, REPOLARIZATION_THRESHOLD, STIMULUS_RESPONSE_DELAY } from './measurements';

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

/**
 * Two circular scars, one above and one below an open channel (the isthmus).
 * `gap` = open cells between the scars in the scars' centre column; `col` = that
 * column; `radius` = radius of each scar (cells).
 */
export interface IsthmusRegion {
  gap: number;
  col: number;
  radius: number;
}

/**
 * An intervention during the run (Advanced mode). From `time` (ms) on:
 * - tau_close: the cells use τ_close = value (ms); longer refractoriness, like a class III drug
 * - tau_in: the cells use τ_in = value (ms); slower upstroke and conduction, like a class I drug
 * - shock: a current pulse of amplitude `value` for `duration` ms
 * `region` null = all cells, otherwise a rectangle (a partial shock or a local change).
 * These are analogies, not drug or defibrillation models.
 */
export type InterventionKind = 'tau_close' | 'tau_in' | 'shock';
export interface Intervention {
  time: number;
  kind: InterventionKind;
  value: number;
  /** Shock duration (ms); ignored for parameter changes. */
  duration: number;
  region: Rect | null;
}
/** At most this many interventions per run. */
export const MAX_INTERVENTIONS = 3;

export interface ArrhythmiaSimulationParams extends TissueParams {
  s1Amplitude: number;
  s1Duration: number;
  s1StartTime: number;
  s2Amplitude: number;   // 0 disables S2
  s2Duration: number;
  s2StartTime: number;   // = s1StartTime + coupling interval
  s1Location: Rect;
  s2Location: Rect;
  fibrosisPattern: string; // 'none' | 'diffuse' | 'compact' | 'patchy' | 'circular' | 'isthmus'
  fibrosisDensity: number; // target fibrotic fraction (0..1); ignored for 'circular'
  simulationDuration: number;
  saveInterval: number;
  fibrosisSeed?: number;
  /** Centre and radius of the 'circular' scar. */
  scar?: CircleRegion;
  /** The two scars and gap of the 'isthmus' pattern. */
  isthmus?: IsthmusRegion;
  /** Linear tau_close gradient, left column to right column (ms). null/undefined = uniform. */
  repolarizationGradient?: { left: number; right: number } | null;
  /** Changes during the run (Advanced mode), at most MAX_INTERVENTIONS. */
  interventions?: Intervention[];
}

/**
 * - none: no S2 was given
 * - no-capture: S2 fell in refractory tissue
 * - conducted: the S2 wave left the S2 region on every side that could be judged
 * - unidirectional-block: it left on some sides and was blocked on others
 * - undetermined: S2 was given, but no side of the S2 region has enough conducting
 *   tissue around it to judge (fibrosis, grid edge)
 */
export type S2Outcome = 'none' | 'no-capture' | 'conducted' | 'unidirectional-block' | 'undetermined';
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
  /**
   * True when reentrant activations happen in the last 300 ms of the run and the tissue is
   * not quiet at the end (see quietAtEnd).
   */
  sustained: boolean;
  /**
   * True when every cell is below the repolarization level (v < 0.1) in the last frame. With no
   * stimulus to come, nothing can start again: any reentry has ended.
   */
  quietAtEnd: boolean;
}

/** Start and end (ms) of a shock; used to tell activations the shock caused directly. */
export interface ShockWindow {
  startTime: number;
  endTime: number;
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
  /** Activations per cell explained by the stimuli: 1 for S1, 2 when an S2 was given and did not fail to capture. */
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
/*
 * Stimulus responses (v pushed over 0.5 by the stimulus current in tissue that is
 * still refractory) are not counted as activations. The rule is shared with the
 * Cell and Tissue tabs: see isStimulusResponse in measurements.ts.
 */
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
  scar?: CircleRegion,
  isthmus?: IsthmusRegion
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
    case 'isthmus': {
      const { upper, lower } = isthmusScars(rows, isthmus ?? defaultIsthmus(rows, cols));
      markDisc(mask, rows, cols, upper.row, upper.col, upper.radius);
      markDisc(mask, rows, cols, lower.row, lower.col, lower.radius);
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

/** Default isthmus: a 6-cell gap in the middle column, scars that reach the top and bottom edges. */
export function defaultIsthmus(rows: number, cols: number): IsthmusRegion {
  return { gap: 6, col: Math.floor(cols / 2), radius: isthmusEdgeRadius(rows, 6) };
}

/** First open row of the gap (the gap is centred in the grid). */
export function isthmusTop(rows: number, gap: number): number {
  return Math.floor((rows - Math.max(0, Math.round(gap))) / 2);
}

/** Smallest scar radius at which both scars reach past the top and bottom edges. */
export function isthmusEdgeRadius(rows: number, gap: number): number {
  const g = Math.max(0, Math.round(gap));
  const top = isthmusTop(rows, g);
  return Math.max(Math.ceil(top / 2), Math.ceil((rows - top - g) / 2));
}

/** Centres of the two scars: the upper ends just above the gap, the lower just below it. */
export function isthmusScars(rows: number, isthmus: IsthmusRegion): { upper: CircleRegion; lower: CircleRegion } {
  const g = Math.max(0, Math.round(isthmus.gap));
  const r = Math.max(1, Math.round(isthmus.radius));
  const top = isthmusTop(rows, g);
  return {
    upper: { row: top - 1 - r, col: isthmus.col, radius: r },
    lower: { row: top + g + r, col: isthmus.col, radius: r }
  };
}

function rectBounds(rect: Rect, rows: number, cols: number) {
  return {
    r0: Math.max(0, Math.round(rect.row)),
    r1: Math.min(rows - 1, Math.round(rect.row + rect.height) - 1),
    c0: Math.max(0, Math.round(rect.col)),
    c1: Math.min(cols - 1, Math.round(rect.col + rect.width) - 1)
  };
}

/**
 * Reentry: some cell activates more often than the delivered stimuli can explain
 * (once for S1, once more for the S2 wave). An extra activation can only come
 * from a wave that travelled around and re-excited tissue it had already passed.
 * Stimulus responses (see isStimulusResponse in measurements.ts) are not counted
 * as activations.
 */
export function analyzeReentry(
  results: TissueSimulationResults,
  expectedActivations: number,
  duration: number,
  /** S2 start time when S2 did not propagate: cells S2 stimulated directly may respond once more. */
  localS2Start: number | null = null,
  /**
   * Shocks. A shock captured when at least MIN_REENTRY_CELLS cells close to its area activated
   * while it was on or up to STIMULUS_RESPONSE_DELAY ms after it. Like S2, a captured shock
   * explains one more activation per cell: the cell's first activation from the shock on
   * (directly, or by the wave a partial shock starts in recovered tissue).
   */
  shocks: ShockWindow[] = []
): ReentryAnalysis & { locations: { row: number; col: number }[] } {
  const { rows, cols, nonConducting } = results;
  const n = rows * cols;
  const referenceApd = medianFirstApd(results);
  let cellCount = 0;
  let cycles = 0;
  let firstTime: number | null = null;
  let lastTime: number | null = null;
  const candidates: { c: number; t: number }[] = [];

  // Which shocks captured: cells near the shock that fired a real beat during it
  const isShockWindow = (w: { startTime: number; endTime: number }, shock: ShockWindow) =>
    Math.abs(w.startTime - shock.startTime) < 1e-6 && Math.abs(w.endTime - shock.endTime) < 1e-6;
  const captures = shocks.map(() => 0);
  if (shocks.length > 0) {
    for (let c = 0; c < n; c++) {
      if (nonConducting[c]) continue;
      const windows = stimulusWindowsOfCell(results, c);
      const beats = classifyBeats(beatsOfCell(results, c), windows, referenceApd).filter((b) => !b.stimulusResponse);
      shocks.forEach((shock, k) => {
        if (!windows.some((w) => isShockWindow(w, shock))) return;
        if (beats.some((b) => b.activation >= shock.startTime && b.activation <= shock.endTime + STIMULUS_RESPONSE_DELAY)) captures[k]++;
      });
    }
  }
  const capturedShocks = shocks.filter((_, k) => captures[k] >= MIN_REENTRY_CELLS);

  for (let c = 0; c < n; c++) {
    if (nonConducting[c]) continue;
    const all: Beat[] = beatsOfCell(results, c);
    const windows = stimulusWindowsOfCell(results, c);
    // An S2 that did not propagate still explains one response in the cells it stimulated
    const expected = expectedActivations +
      (localS2Start !== null && windows.some((w) => Math.abs(w.startTime - localS2Start) < 1e-6) ? 1 : 0);
    if (all.length <= expected) continue; // cannot have extra activations
    let acts = classifyBeats(all, windows, referenceApd)
      .filter((b) => !b.stimulusResponse)
      .map((b) => b.activation);
    for (const shock of capturedShocks) {
      const k = acts.findIndex((t) => t >= shock.startTime);
      if (k >= 0) acts = acts.filter((_, i) => i !== k);
    }
    const extra = acts.length - expected;
    if (extra <= 0) continue;
    cellCount++;
    if (extra > cycles) cycles = extra;
    const tFirstExtra = acts[expected];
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
  const quietAtEnd = isQuietAtEnd(results);
  return {
    detected,
    cellCount,
    firstTime,
    lastTime,
    cycles,
    sustained: detected && lastTime !== null && lastTime >= duration - SUSTAINED_WINDOW && !quietAtEnd,
    quietAtEnd,
    locations: detected ? locations : []
  };
}

/** True when every cell is below REPOLARIZATION_THRESHOLD in the last stored frame. */
export function isQuietAtEnd(results: TissueSimulationResults): boolean {
  const n = results.rows * results.cols;
  const k = results.frameTimes.length - 1;
  const { frames } = results;
  for (let c = k * n; c < (k + 1) * n; c++) if (frames[c] >= REPOLARIZATION_THRESHOLD) return false;
  return true;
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
  if (judged.length === 0) return { outcome: 'undetermined', sides, blockLocations: [] };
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
  const nonConducting = generateFibrosis(rows, cols, pattern, params.fibrosisDensity ?? 0, params.fibrosisSeed ?? Date.now(), params.scar, params.isthmus);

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

  // Interventions: shocks are stimuli, parameter changes are events of the solver
  const interventions = (params.interventions ?? []).slice(0, MAX_INTERVENTIONS);
  const regionCells = (r: Rect | null) => (r ? rectCells(rows, cols, r.row, r.col, r.width, r.height) : null);
  const shocks: ShockWindow[] = [];
  const paramEvents: ParamEvent[] = [];
  for (const iv of interventions) {
    if (iv.kind === 'shock') {
      if (!(iv.value > 0) || !(iv.duration > 0)) continue;
      stimuli.push({
        startTime: iv.time,
        duration: iv.duration,
        amplitude: iv.value,
        cells: regionCells(iv.region) ?? rectCells(rows, cols, 0, 0, cols, rows)
      });
      shocks.push({ startTime: iv.time, endTime: iv.time + iv.duration });
    } else if (iv.value > 0) {
      paramEvents.push({ time: iv.time, param: iv.kind, value: iv.value, cells: regionCells(iv.region) });
    }
  }

  const results = runTissue(
    {
      params: tissueParams,
      duration,
      stimuli,
      nonConducting,
      tauCloseGradient: params.repolarizationGradient ?? null,
      paramEvents,
      saveInterval: params.saveInterval ?? DEFAULT_SAVE_INTERVAL
    },
    progressCallback
  );

  // Judge S2 first: an S2 that did not capture explains no activation
  const s2 = analyzeS2(results, s2Location, s2StartTime, s2Enabled);
  const expectedActivations = s2Enabled && s2.outcome !== 'no-capture' ? 2 : 1;
  const noCapture = s2Enabled && s2.outcome === 'no-capture';
  // Stimulus windows are stored at whole time steps: match the shocks to them the same way
  const dt = results.dt;
  const shockWindows = shocks.map((w) => ({ startTime: Math.round(w.startTime / dt) * dt, endTime: Math.round(w.endTime / dt) * dt }));
  const reentry = analyzeReentry(results, expectedActivations, duration, noCapture ? s2StartTime : null, shockWindows);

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
      sustained: reentry.sustained,
      quietAtEnd: reentry.quietAtEnd
    },
    s2: { outcome: s2.outcome, sides: s2.sides },
    fibroticFraction: maskFraction(nonConducting),
    expectedActivations
  };
}

/** Worker / fallback entry point. */
export const runArrhythmiaRequest = simulateArrhythmia;

/** Cells this far past the narrowest point of the isthmus count as its exit. */
export const ISTHMUS_EXIT_DISTANCE = 5;

export interface IsthmusPassage {
  /** Middle cell of the gap (narrowest point). */
  row: number;
  col: number;
  /** First activation (ms) ISTHMUS_EXIT_DISTANCE cells before the gap (to the left), or null. */
  entryCol: number;
  entry: number | null;
  /** First activation (ms) at the middle of the gap, or null. */
  centre: number | null;
  /** First activation (ms) ISTHMUS_EXIT_DISTANCE cells further on (to the right), or null. */
  exitCol: number;
  exit: number | null;
}

/**
 * Did the first wave get through the isthmus? First activations before the gap, at its
 * narrowest point and at its exit, along the middle row of the gap. Entry and exit cover
 * the same distance, so their times compare the wave going in with the wave coming out.
 */
export function isthmusPassage(results: TissueSimulationResults, isthmus: IsthmusRegion): IsthmusPassage {
  const g = Math.max(0, Math.round(isthmus.gap));
  const row = isthmusTop(results.rows, g) + Math.floor(g / 2);
  const col = Math.min(results.cols - 1, Math.max(0, Math.round(isthmus.col)));
  const exitCol = Math.min(results.cols - 1, col + ISTHMUS_EXIT_DISTANCE);
  const entryCol = Math.max(0, col - ISTHMUS_EXIT_DISTANCE);
  const at = (c: number) => {
    const t = results.activationTimes[row][c];
    return t >= 0 ? t : null;
  };
  return { row, col, entryCol, entry: at(entryCol), centre: at(col), exitCol, exit: at(exitCol) };
}
