/**
 * Wavelength and reentry cycle length, shared by the Tissue and Arrhythmia tabs.
 *
 * Wavelength = conduction velocity (tissue property) x action potential duration
 * (cell property): the length of tissue that is still refractory behind a
 * wavefront. A reentry circuit must be longer than the wavelength, or the wave
 * runs into its own refractory tail.
 *
 * - CV: from first activation times at two columns (20 % and 80 % of the width),
 *   one value per row, then the median over the rows. In homogeneous tissue with
 *   a planar S1 every row gives the same value; the median keeps fibrotic or
 *   blocked rows from dominating.
 * - APD: mean APD of each conducting cell's first beat.
 * - Both can be limited to activations before a given time (the S2 start), so
 *   only the S1 wave is measured.
 */
import { TissueSimulationResults, medianFirstApd, stimulusWindowsOfCell } from './TissueModel';
import { beatsOfCell, classifyBeats } from './measurements';
import { MsCellParams } from './MitchellSchaefferModel';
import { singleBeatErp } from './restitution';

export interface WaveMeasurement {
  /** Conduction velocity (cells/ms), median over rows; null if no row could be measured. */
  cv: number | null;
  /** Number of rows that gave a CV. */
  cvRows: number;
  colA: number;
  colB: number;
  /** Mean first-beat APD (ms); null if no cell completed a beat. */
  meanApd: number | null;
  /** Number of cells in the mean APD. */
  apdCount: number;
  /** cv x meanApd (cells); null if either is missing. */
  wavelength: number | null;
}

/** Wavelength (cells) = CV (cells/ms) x APD (ms), or null if either is missing. */
export function wavelengthOf(cv: number | null, apd: number | null): number | null {
  if (cv === null || apd === null || !isFinite(cv) || !isFinite(apd) || cv <= 0 || apd <= 0) return null;
  return cv * apd;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = values.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * CV, mean first-beat APD and wavelength of the first wave.
 * @param before only use first activations earlier than this time (ms), e.g. the S2 start; omit for all
 */
export function measureWave(results: TissueSimulationResults, before: number = Infinity): WaveMeasurement {
  const { rows, cols, activationTimes, apd, nonConducting } = results;
  const colA = Math.floor(cols * 0.2);
  const colB = Math.floor(cols * 0.8);

  const rowCvs: number[] = [];
  for (let r = 0; r < rows; r++) {
    const a = activationTimes[r][colA];
    const b = activationTimes[r][colB];
    if (a < 0 || b < 0 || a >= before || b >= before || a === b) continue;
    rowCvs.push(Math.abs(colB - colA) / Math.abs(b - a));
  }

  let apdSum = 0;
  let apdCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (nonConducting[r * cols + c]) continue;
      const t = activationTimes[r][c];
      const d = apd[r][c];
      if (t < 0 || t >= before || d < 0) continue;
      apdSum += d;
      apdCount++;
    }
  }

  const cv = median(rowCvs);
  const meanApd = apdCount > 0 ? apdSum / apdCount : null;
  return { cv, cvRows: rowCvs.length, colA, colB, meanApd, apdCount, wavelength: wavelengthOf(cv, meanApd) };
}

export interface CycleLength {
  /** Median interval (ms) between consecutive reentrant beats of the same cell. */
  median: number;
  /** Number of intervals the median is taken over. */
  intervals: number;
  /** Number of cells that contributed at least one interval. */
  cells: number;
}

/**
 * Reentry cycle length: in every cell that activated more often than the stimuli
 * explain, the intervals between its consecutive reentrant beats (the beats after
 * the first `expectedActivations` ones; stimulus responses excluded), then the
 * median over all those intervals. Null when no cell has two reentrant beats.
 */
export function reentryCycleLength(results: TissueSimulationResults, expectedActivations: number): CycleLength | null {
  const n = results.rows * results.cols;
  const reference = medianFirstApd(results);
  const intervals: number[] = [];
  let cells = 0;
  for (let c = 0; c < n; c++) {
    if (results.nonConducting[c]) continue;
    const count = results.beatOffsets[c + 1] - results.beatOffsets[c];
    if (count < expectedActivations + 2) continue;
    const acts = classifyBeats(beatsOfCell(results, c), stimulusWindowsOfCell(results, c), reference)
      .filter((b) => !b.stimulusResponse)
      .map((b) => b.activation);
    if (acts.length < expectedActivations + 2) continue;
    cells++;
    for (let k = expectedActivations + 1; k < acts.length; k++) intervals.push(acts[k] - acts[k - 1]);
  }
  const m = median(intervals);
  return m === null ? null : { median: m, intervals: intervals.length, cells };
}

export interface ErpWavelength {
  /** ERP (ms) of one beat from rest, Cell tab pulse; null if it could not be measured. */
  erp: number | null;
  /** CV x ERP (cells); null if either is missing. */
  wavelength: number | null;
  /** tau_close used for the ERP (the middle of a gradient, if there is one). */
  tauClose: number;
  gradient: boolean;
}

/**
 * Wavelength with the ERP instead of the APD (Advanced mode). The ERP comes from
 * a single cell with the same parameters (singleBeatErp: one S1 from rest, then
 * S2, both amplitude 1.0 for 1 ms). With a tau_close gradient the ERP is taken
 * for the middle of the gradient.
 */
export function erpWavelength(
  cv: number | null,
  cell: Pick<MsCellParams, 'tau_in' | 'tau_out' | 'tau_open' | 'tau_close' | 'v_gate'>,
  gradient: { left: number; right: number } | null = null
): ErpWavelength {
  const tauClose = gradient ? (gradient.left + gradient.right) / 2 : cell.tau_close;
  const params = {
    tau_in: cell.tau_in, tau_out: cell.tau_out, tau_open: cell.tau_open, tau_close: tauClose, v_gate: cell.v_gate
  };
  const erp = singleBeatErp(params);
  return { erp, wavelength: wavelengthOf(cv, erp), tauClose, gradient: gradient !== null };
}
