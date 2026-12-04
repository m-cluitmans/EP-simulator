/**
 * Pseudo-ECG: the extracellular potential at one electrode above the tissue sheet,
 *
 *   φ(x₀) = − Σ ∇v · ∇(1/r)      r = distance from the tissue to the electrode,
 *
 * the usual approximation for a uniform medium (e.g. Gima & Rudy 2002), in arbitrary
 * units. With the minus sign, an activation front moving towards the electrode gives a
 * positive deflection, as in a clinical lead.
 *
 * The sum runs over the faces between neighbouring conducting cells: each face adds its
 * voltage difference times the derivative of 1/r at the middle of the face. Faces next to
 * non-conducting cells add nothing (no current crosses them in the solver either).
 * Positions are in cells; the electrode is `height` cells above the sheet.
 */

export interface Electrode {
  row: number;
  col: number;
  /** Distance above the sheet (cells). */
  height: number;
}

export interface EcgSource {
  rows: number;
  cols: number;
  /** Frame k, cell (r, c) at k * rows * cols + r * cols + c. */
  frames: Float32Array;
  frameTimes: number[];
  nonConducting: Uint8Array;
}

export interface PseudoEcg {
  time: number[];
  phi: Float64Array;
}

/** Face weights: horizontal faces (c, c + 1) then vertical faces (c, c + cols), with their cells. */
function faceWeights(src: EcgSource, e: Electrode) {
  const { rows, cols, nonConducting } = src;
  const a: number[] = [];
  const b: number[] = [];
  const w: number[] = [];
  const h2 = e.height * e.height;
  // d(1/r)/dx at (x, y) = -(x - x0) / r^3
  const dInv = (dxe: number, dye: number, along: number) => {
    const r2 = dxe * dxe + dye * dye + h2;
    return -along / (r2 * Math.sqrt(r2));
  };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const c = i * cols + j;
      if (nonConducting[c]) continue;
      if (j + 1 < cols && !nonConducting[c + 1]) {
        const dx = j + 0.5 - e.col;
        const dy = i - e.row;
        a.push(c); b.push(c + 1); w.push(dInv(dx, dy, dx));
      }
      if (i + 1 < rows && !nonConducting[c + cols]) {
        const dx = j - e.col;
        const dy = i + 0.5 - e.row;
        a.push(c); b.push(c + cols); w.push(dInv(dx, dy, dy));
      }
    }
  }
  return { a: Int32Array.from(a), b: Int32Array.from(b), w: Float64Array.from(w) };
}

/** The pseudo-ECG at one electrode for every stored frame. */
export function pseudoEcg(src: EcgSource, e: Electrode): PseudoEcg {
  const n = src.rows * src.cols;
  const { a, b, w } = faceWeights(src, e);
  const nFrames = src.frameTimes.length;
  const phi = new Float64Array(nFrames);
  const f = src.frames;
  for (let k = 0; k < nFrames; k++) {
    const o = k * n;
    let s = 0;
    for (let q = 0; q < w.length; q++) s += (f[o + b[q]] - f[o + a[q]]) * w[q];
    phi[k] = 0 - s; // not -s: keeps a flat trace at +0
  }
  return { time: src.frameTimes.slice(), phi };
}

/** Default electrode: above the middle of the right edge, 10 cells up. */
export const DEFAULT_ELECTRODE: Electrode = { row: 50, col: 99, height: 10 };
export const ELECTRODE_HEIGHT = { min: 2, max: 40 };

/** The electrode inside a grid of this size (positions are clamped to the grid). */
export function clampElectrode(e: Electrode, rows: number, cols: number): Electrode {
  return {
    row: Math.max(0, Math.min(rows - 1, Math.round(e.row))),
    col: Math.max(0, Math.min(cols - 1, Math.round(e.col))),
    height: Math.max(ELECTRODE_HEIGHT.min, Math.min(ELECTRODE_HEIGHT.max, e.height))
  };
}

/** Largest |φ| of the trace. */
export function ecgMax(ecg: PseudoEcg): number {
  let m = 0;
  for (let k = 0; k < ecg.phi.length; k++) m = Math.max(m, Math.abs(ecg.phi[k]));
  return m;
}

/** Share of the largest |φ| below which the trace counts as baseline. */
export const ECG_BASELINE_FRACTION = 0.05;

/**
 * First and last time the trace is away from baseline (|φ| above ECG_BASELINE_FRACTION of
 * its maximum). For one beat this is the QT interval: the start of the QRS to the end of T.
 * null when the trace is flat or still away from baseline at the end.
 */
export function ecgExtent(ecg: PseudoEcg, fraction = ECG_BASELINE_FRACTION): { onset: number; end: number } | null {
  const level = fraction * ecgMax(ecg);
  if (!(level > 0)) return null;
  let first = -1;
  let last = -1;
  for (let k = 0; k < ecg.phi.length; k++) {
    if (Math.abs(ecg.phi[k]) > level) {
      if (first < 0) first = k;
      last = k;
    }
  }
  if (first < 0 || last >= ecg.phi.length - 1) return null;
  return { onset: ecg.time[first], end: ecg.time[last + 1] };
}

/**
 * Dominant period (ms) of the trace from time `from` on: the lag with the highest
 * autocorrelation between minLag and maxLag. Needs at least two periods of signal.
 */
export function dominantPeriod(ecg: PseudoEcg, from: number, minLag = 50, maxLag = 400): number | null {
  const k0 = ecg.time.findIndex((t) => t >= from);
  if (k0 < 0 || ecg.time.length < 2) return null;
  const step = ecg.time[1] - ecg.time[0];
  const x = Array.from(ecg.phi.slice(k0));
  const mean = x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
  const y = x.map((v) => v - mean);
  const l0 = Math.max(1, Math.round(minLag / step));
  const l1 = Math.min(Math.round(maxLag / step), Math.floor(y.length / 2));
  if (l1 <= l0) return null;
  let best = -Infinity;
  let bestLag = -1;
  for (let lag = l0; lag <= l1; lag++) {
    let s = 0;
    for (let i = 0; i + lag < y.length; i++) s += y[i] * y[i + lag];
    s /= y.length - lag;
    if (s > best) {
      best = s;
      bestLag = lag;
    }
  }
  return best > 0 ? bestLag * step : null;
}
