/**
 * Shared action potential measurements, used by the Cell, Tissue and
 * Arrhythmia modules so all three report the same quantities.
 *
 * - Activation time: the upward crossing of v = 0.5 (one per beat).
 * - APD: from that activation to the next downward crossing of v = 0.1
 *   (close to APD90 for the normalized Mitchell-Schaeffer voltage).
 *
 * Crossing times are linearly interpolated between samples. A beat that has
 * not repolarized by the end of the recording has apd = null (traces) or
 * -1 (grids, where typed arrays are used).
 */

export const ACTIVATION_THRESHOLD = 0.5;
export const REPOLARIZATION_THRESHOLD = 0.1;

export interface Beat {
  /** Activation time in ms (v crosses 0.5 upwards). */
  activation: number;
  /** APD in ms (activation to v crossing 0.1 downwards); null if not repolarized yet. */
  apd: number | null;
}

function crossingTime(t0: number, t1: number, v0: number, v1: number, level: number): number {
  if (v1 === v0) return t1;
  return t0 + ((t1 - t0) * (level - v0)) / (v1 - v0);
}

/**
 * Detect all beats in a single voltage trace.
 * A new beat can only start after the previous one has repolarized below 0.1.
 */
export function detectBeats(v: ArrayLike<number>, time: ArrayLike<number>): Beat[] {
  const beats: Beat[] = [];
  let inBeat = false;
  for (let i = 1; i < v.length; i++) {
    const v0 = v[i - 1];
    const v1 = v[i];
    if (!inBeat) {
      if (v0 < ACTIVATION_THRESHOLD && v1 >= ACTIVATION_THRESHOLD) {
        beats.push({ activation: crossingTime(time[i - 1], time[i], v0, v1, ACTIVATION_THRESHOLD), apd: null });
        inBeat = true;
      }
    } else if (v0 > REPOLARIZATION_THRESHOLD && v1 <= REPOLARIZATION_THRESHOLD) {
      const last = beats[beats.length - 1];
      last.apd = crossingTime(time[i - 1], time[i], v0, v1, REPOLARIZATION_THRESHOLD) - last.activation;
      inBeat = false;
    }
  }
  return beats;
}

/** Per-cell beat lists in compact form (cell index = row * cols + col). */
export interface GridBeats {
  /** offsets[c] .. offsets[c + 1] index the beats of cell c in the arrays below. Length rows*cols + 1. */
  beatOffsets: Int32Array;
  /** Activation time (ms) of each beat. */
  beatActivations: Float32Array;
  /** APD (ms) of each beat; -1 if the beat had not repolarized by the end of the run. */
  beatApds: Float32Array;
}

/**
 * Records beats for every cell of a grid while a simulation runs.
 *
 * After each time step the solver calls scan(old, new, t, dt) with the voltages
 * before and after the step. scan() looks for the two crossings that matter (v up
 * through 0.5 outside a beat, v down through 0.1 inside a beat) in one tight
 * loop, so the solver's own loop stays free of bookkeeping.
 */
export class GridBeatTracker {
  private readonly n: number;
  /** 1 while a cell is in a beat (activated, not yet below 0.1). */
  readonly inBeat: Uint8Array;
  private readonly openBeat: Int32Array;
  private readonly cellOf: number[] = [];
  private readonly acts: number[] = [];
  private readonly apds: number[] = [];

  constructor(n: number) {
    this.n = n;
    this.inBeat = new Uint8Array(n);
    this.openBeat = new Int32Array(n);
  }

  /** Cell c crossed 0.5 upwards between t - dt (voltage v0) and t (voltage v1). */
  activate(c: number, t: number, dt: number, v0: number, v1: number): void {
    this.openBeat[c] = this.acts.length;
    this.cellOf.push(c);
    this.acts.push(crossingTime(t - dt, t, v0, v1, ACTIVATION_THRESHOLD));
    this.apds.push(-1);
    this.inBeat[c] = 1;
  }

  /** Cell c crossed 0.1 downwards between t - dt (voltage v0) and t (voltage v1). */
  repolarize(c: number, t: number, dt: number, v0: number, v1: number): void {
    const b = this.openBeat[c];
    this.apds[b] = crossingTime(t - dt, t, v0, v1, REPOLARIZATION_THRESHOLD) - this.acts[b];
    this.inBeat[c] = 0;
  }

  /**
   * Check all cells for crossings during one step.
   * @param vOld voltages at time t - dt
   * @param vNew voltages at time t
   */
  scan(vOld: ArrayLike<number>, vNew: ArrayLike<number>, t: number, dt: number): void {
    const act = ACTIVATION_THRESHOLD;
    const rep = REPOLARIZATION_THRESHOLD;
    const n = this.n;
    for (let c = 0; c < n; c++) {
      const v0 = vOld[c];
      const v1 = vNew[c];
      // Cheap pre-check: up through 0.5, or down through 0.1 (most cells do neither)
      if (v1 >= act ? v0 < act : v0 > rep && v1 <= rep) {
        if (this.inBeat[c] === 0) {
          if (v1 >= act && v0 < act) this.activate(c, t, dt, v0, v1);
        } else if (v1 <= rep && v0 > rep) {
          this.repolarize(c, t, dt, v0, v1);
        }
      }
    }
  }

  /**
   * The same check as scan(), but only for the listed cells (a superset of the
   * cells that crossed, e.g. from the SIMD pre-filter).
   */
  checkCells(vOld: ArrayLike<number>, vNew: ArrayLike<number>, t: number, dt: number, cells: ArrayLike<number>, count: number): void {
    const act = ACTIVATION_THRESHOLD;
    const rep = REPOLARIZATION_THRESHOLD;
    for (let q = 0; q < count; q++) {
      const c = cells[q];
      const v0 = vOld[c];
      const v1 = vNew[c];
      if (this.inBeat[c] === 0) {
        if (v1 >= act && v0 < act) this.activate(c, t, dt, v0, v1);
      } else if (v1 <= rep && v0 > rep) {
        this.repolarize(c, t, dt, v0, v1);
      }
    }
  }

  /** Pack the recorded beats per cell (beats of a cell stay in time order). */
  finish(): GridBeats {
    const n = this.n;
    const total = this.acts.length;
    const beatOffsets = new Int32Array(n + 1);
    for (let k = 0; k < total; k++) beatOffsets[this.cellOf[k] + 1]++;
    for (let c = 0; c < n; c++) beatOffsets[c + 1] += beatOffsets[c];
    const fill = beatOffsets.slice(0, n);
    const beatActivations = new Float32Array(total);
    const beatApds = new Float32Array(total);
    for (let k = 0; k < total; k++) {
      const pos = fill[this.cellOf[k]]++;
      beatActivations[pos] = this.acts[k];
      beatApds[pos] = this.apds[k];
    }
    return { beatOffsets, beatActivations, beatApds };
  }
}

/** Beats of one grid cell as a plain list. */
export function beatsOfCell(beats: GridBeats, cellIndex: number): Beat[] {
  const out: Beat[] = [];
  for (let k = beats.beatOffsets[cellIndex]; k < beats.beatOffsets[cellIndex + 1]; k++) {
    const apd = beats.beatApds[k];
    out.push({ activation: beats.beatActivations[k], apd: apd < 0 ? null : apd });
  }
  return out;
}

/** Number of beats (activations) of one grid cell. */
export function beatCountOfCell(beats: GridBeats, cellIndex: number): number {
  return beats.beatOffsets[cellIndex + 1] - beats.beatOffsets[cellIndex];
}

// ---------------------------------------------------------------------------
// Stimulus responses (one rule for the Cell, Tissue and Arrhythmia tabs)
// ---------------------------------------------------------------------------

/**
 * A strong stimulus current can push v over 0.5 in a cell that is still
 * refractory. v then falls back soon after the current stops: a stimulus
 * response, not an action potential. The rule used everywhere:
 *
 *   a beat (other than the cell's first) is a stimulus response when it starts
 *   while a stimulus is on, or up to STIMULUS_RESPONSE_DELAY ms after it ends,
 *   and its APD is shorter than STIMULUS_RESPONSE_FRACTION of the cell's first APD.
 *
 * In tissue, only stimuli at most STIMULUS_RESPONSE_DISTANCE cells away count
 * (the current spreads a few cells electrotonically).
 */
export const STIMULUS_RESPONSE_FRACTION = 0.5;
/** ms after the end of a stimulus in which a response can still be a stimulus response. */
export const STIMULUS_RESPONSE_DELAY = 20;
/** cells from a stimulated cell within which a response can be a stimulus response. */
export const STIMULUS_RESPONSE_DISTANCE = 3;

/** When a stimulus was on (ms). */
export interface StimulusWindow {
  startTime: number;
  endTime: number;
}

/** A beat with the stimulus-response verdict. */
export interface ClassifiedBeat extends Beat {
  /** True when this is a stimulus response, not an action potential (see STIMULUS_RESPONSE_FRACTION). */
  stimulusResponse: boolean;
}

/**
 * The rule above for one response.
 * @param referenceApd the APD of the cell's first beat (ms)
 */
export function isStimulusResponse(
  activation: number,
  apd: number | null,
  referenceApd: number | null,
  windows: ReadonlyArray<StimulusWindow>
): boolean {
  if (apd === null || apd < 0 || referenceApd === null || !(referenceApd > 0)) return false;
  if (apd >= STIMULUS_RESPONSE_FRACTION * referenceApd) return false;
  for (let i = 0; i < windows.length; i++) {
    const w = windows[i];
    if (activation >= w.startTime && activation <= w.endTime + STIMULUS_RESPONSE_DELAY) return true;
  }
  return false;
}

/**
 * Mark the stimulus responses among a cell's beats. The first beat is the
 * reference and is never a stimulus response.
 * @param fallbackReferenceApd used when the first beat has not repolarized (e.g. the tissue's median APD)
 */
export function classifyBeats(
  beats: ReadonlyArray<Beat>,
  windows: ReadonlyArray<StimulusWindow>,
  fallbackReferenceApd: number | null = null
): ClassifiedBeat[] {
  const first = beats.length > 0 ? beats[0].apd : null;
  const reference = first !== null && first > 0 ? first : fallbackReferenceApd;
  return beats.map((b, i) => ({
    ...b,
    stimulusResponse: i > 0 && isStimulusResponse(b.activation, b.apd, reference, windows)
  }));
}
