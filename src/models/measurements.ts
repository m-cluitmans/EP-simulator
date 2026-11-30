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
 * The solver checks the crossings itself (it already has the old and new
 * voltage of every cell) and calls activate()/repolarize(); `inBeat` tells it
 * which crossing to look for. update() does the same for callers that only
 * have whole voltage arrays.
 */
export class GridBeatTracker {
  private readonly n: number;
  private readonly prev: Float64Array;
  /** 1 while a cell is in a beat (activated, not yet below 0.1). */
  readonly inBeat: Uint8Array;
  private readonly openBeat: Int32Array;
  private readonly cellOf: number[] = [];
  private readonly acts: number[] = [];
  private readonly apds: number[] = [];

  constructor(n: number, initialV?: ArrayLike<number>) {
    this.n = n;
    this.prev = new Float64Array(n);
    if (initialV) {
      for (let i = 0; i < n; i++) this.prev[i] = initialV[i];
    }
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
   * Check all cells against their previous voltages.
   * @param v voltages at time t
   * @param t time of `v` (ms); the previous voltages belong to t - dt
   * @param skip optional mask of cells to ignore (non-conducting tissue)
   */
  update(v: ArrayLike<number>, t: number, dt: number, skip?: Uint8Array | null): void {
    const prev = this.prev;
    for (let i = 0; i < this.n; i++) {
      if (skip && skip[i]) continue;
      const v0 = prev[i];
      const v1 = v[i];
      if (!this.inBeat[i]) {
        if (v0 < ACTIVATION_THRESHOLD && v1 >= ACTIVATION_THRESHOLD) this.activate(i, t, dt, v0, v1);
      } else if (v0 > REPOLARIZATION_THRESHOLD && v1 <= REPOLARIZATION_THRESHOLD) {
        this.repolarize(i, t, dt, v0, v1);
      }
      prev[i] = v1;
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
