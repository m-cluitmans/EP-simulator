/**
 * Mitchell-Schaeffer model (Mitchell & Schaeffer, Bull Math Biol 2003)
 *
 * A two-variable phenomenological model of the cardiac action potential with
 * a normalized voltage v (0 = rest, 1 = fully depolarized). Time is in ms.
 *
 *   dv/dt = h v^2 (1 - v) / tau_in  -  v / tau_out  +  I_stim
 *   dh/dt = (1 - h) / tau_open   if v < v_gate   (gate recovers)
 *         = -h / tau_close       if v >= v_gate  (gate closes)
 *
 * - tau_in:    inward current time constant; sets upstroke speed and excitability
 * - tau_out:   outward current time constant
 * - tau_open:  gate recovery time constant; sets how fast the cell becomes excitable again
 * - tau_close: gate closing time constant; the main APD knob
 * - v_gate:    gate switching voltage (not an excitation threshold)
 *
 * APD is approximately tau_close * ln(tau_out / (4 tau_in)), so tau_close sets
 * APD linearly and tau_out only logarithmically.
 *
 * tau_close defaults to 80 ms (the paper uses 150 ms). The shorter APD keeps
 * the reentry wavelength small enough to fit on the 100 x 100 tissue grid.
 */

import { Beat, ClassifiedBeat, StimulusWindow, classifyBeats, detectBeats } from './measurements';

export interface MsParams {
  tau_in: number;     // ms, inward current (excitability, upstroke)
  tau_out: number;    // ms, outward current
  tau_open: number;   // ms, gate recovery
  tau_close: number;  // ms, gate closing (APD)
  v_gate: number;     // gate switching voltage (normalized)
  dt: number;         // ms, time step
}

/** The five model parameters without the time step. */
export type MsCellParams = Omit<MsParams, 'dt'>;

export interface MsResults {
  time: number[];
  v: number[];    // Normalized voltage
  h: number[];    // Gate variable
}

export const DEFAULT_MS_PARAMS: MsParams = {
  tau_in: 0.3,
  tau_out: 6.0,
  tau_open: 120.0,
  tau_close: 80.0,
  v_gate: 0.13,
  dt: 0.01
};

/**
 * Simulate a single cell with forward Euler. The stimulus is a current added to
 * dv/dt inside the step.
 */
export function simulateMitchellSchaeffer(
  params: MsParams = DEFAULT_MS_PARAMS,
  timeSpan: number = 100,
  initialV: number = 0.0,
  initialH: number = 1.0,
  stimulus: (t: number) => number = () => 0
): MsResults {
  const { tau_in, tau_out, tau_open, tau_close, v_gate, dt } = params;
  const nSteps = Math.ceil(timeSpan / dt - 1e-9);

  let v = initialV;
  let h = initialH;
  const results: MsResults = { time: new Array(nSteps), v: new Array(nSteps), h: new Array(nSteps) };

  for (let k = 0; k < nSteps; k++) {
    const t = k * dt;
    results.time[k] = t;
    results.v[k] = v;
    results.h[k] = h;

    const dv = (h * v * v * (1 - v)) / tau_in - v / tau_out + stimulus(t);
    const dh = v < v_gate ? (1 - h) / tau_open : -h / tau_close;

    // Clamp to [0, 1]; below 1e-30 counts as 0, so v decaying at rest never reaches
    // subnormal floats, which are about 20 times slower to compute with
    const vRaw = v + dt * dv;
    v = vRaw < 1e-30 ? 0 : vRaw > 1 ? 1 : vRaw;
    h = Math.max(0, Math.min(1, h + dt * dh));
  }

  return results;
}

/** Rectangular current pulse. */
export function pulse(start: number, duration: number, amplitude: number): (t: number) => number {
  return (t: number) => (t >= start && t < start + duration ? amplitude : 0);
}

/**
 * Apply a single stimulus pulse to a resting cell.
 */
export function applyStimulus(
  baseParams: MsParams = DEFAULT_MS_PARAMS,
  stimulusAmplitude: number = 1.0,
  stimulusDuration: number = 1.0,
  stimulusStart: number = 5.0,
  timeSpan: number = 100
): MsResults {
  return simulateMitchellSchaeffer(baseParams, timeSpan, 0, 1, pulse(stimulusStart, stimulusDuration, stimulusAmplitude));
}

/**
 * S1-S2 stimulus protocol parameters (times in ms).
 */
export interface S1S2StimulusParams {
  s1Amplitude: number;
  s1Duration: number;
  s1StartTime: number;
  s2Enabled: boolean;
  s2Amplitude: number;
  s2Duration: number;
  s2StartTime: number;
}

export const DEFAULT_S1S2_PARAMS: S1S2StimulusParams = {
  s1Amplitude: 1.0,
  s1Duration: 1.0,
  s1StartTime: 5.0,
  s2Enabled: false,
  s2Amplitude: 1.0,
  s2Duration: 1.0,
  s2StartTime: 200.0
};

/**
 * Apply an S1 (and optionally S2) stimulus to a resting cell.
 */
export function applyS1S2Stimulus(
  baseParams: MsParams = DEFAULT_MS_PARAMS,
  s1s2Params: S1S2StimulusParams = DEFAULT_S1S2_PARAMS,
  timeSpan: number = 500
): MsResults {
  const s1 = pulse(s1s2Params.s1StartTime, s1s2Params.s1Duration, s1s2Params.s1Amplitude);
  const s2 = s1s2Params.s2Enabled
    ? pulse(s1s2Params.s2StartTime, s1s2Params.s2Duration, s1s2Params.s2Amplitude)
    : () => 0;
  return simulateMitchellSchaeffer(baseParams, timeSpan, 0, 1, (t) => s1(t) + s2(t));
}

/**
 * All beats in a cell trace: activation (v up through 0.5) and APD (to v down through 0.1).
 */
export function calculateBeats(results: MsResults): Beat[] {
  return detectBeats(results.v, results.time);
}

/** When the stimuli of a cell request were on (S1, and S2 if enabled). */
export function cellStimulusWindows(request: CellSimulationRequest): StimulusWindow[] {
  const s = request.stimulusFn;
  if (!s) return [];
  const windows: StimulusWindow[] = s1Starts(request).map((t) => ({ startTime: t, endTime: t + (s.duration ?? 1) }));
  if (s.s2Enabled) {
    const s2Start = s.s2Start ?? 200;
    windows.push({ startTime: s2Start, endTime: s2Start + (s.s2Duration ?? 1) });
  }
  return windows;
}

/**
 * All responses in a cell trace, each marked as an action potential or a
 * stimulus response (v pushed over 0.5 by the current while still refractory;
 * see isStimulusResponse in measurements.ts).
 */
export function classifyCellBeats(results: MsResults, request: CellSimulationRequest): ClassifiedBeat[] {
  return classifyBeats(calculateBeats(results), cellStimulusWindows(request));
}

/**
 * APD (ms) of the first beat: from v crossing 0.5 upwards to v crossing 0.1
 * downwards. Returns -1 if there is no complete beat.
 */
export function calculateAPD(results: MsResults): number {
  const beats = calculateBeats(results);
  if (beats.length === 0 || beats[0].apd === null) return -1;
  return beats[0].apd;
}

/**
 * Maximum upstroke velocity (dv/dt max, normalized voltage per ms).
 */
export function calculateMaxUpstrokeVelocity(results: MsResults): number {
  const { v, time } = results;
  let maxUpstroke = 0;
  for (let i = 1; i < v.length; i++) {
    const dvdt = (v[i] - v[i - 1]) / (time[i] - time[i - 1]);
    if (dvdt > maxUpstroke) maxUpstroke = dvdt;
  }
  return maxUpstroke;
}

/**
 * Smallest stimulus amplitude (1 ms pulse unless given) that produces an action
 * potential (v reaching 0.5) in a resting cell. Bisection to 0.001.
 */
export function findMinimumStimulus(params: MsCellParams, duration: number = 1.0, dt: number = 0.01): number {
  let lo = 0;
  let hi = 2;
  const p: MsParams = { ...params, dt };
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const r = applyStimulus(p, mid, duration, 5, 60);
    const beats = detectBeats(r.v, r.time);
    if (beats.length > 0) hi = mid; else lo = mid;
  }
  return hi;
}

/**
 * Cell presets. The name of each preset matches its measured effect
 * (see the tests in src/models/__tests__).
 *
 * - Long APD / Short APD change only tau_close, the main APD knob, so their
 *   excitability and conduction stay as in the Normal Cell.
 * - There is no excitability preset: students raise tau_in themselves (0.3 -> 0.6
 *   doubles the stimulus needed, slows the upstroke and conduction, and shortens
 *   the APD somewhat; see the tests).
 */
export const MS_CELL_PRESETS: Record<string, MsCellParams> = {
  "Normal Cell": {
    tau_in: 0.3,
    tau_out: 6.0,
    tau_open: 120.0,
    tau_close: 80.0,
    v_gate: 0.13
  },
  "Long APD": {
    tau_in: 0.3,
    tau_out: 6.0,
    tau_open: 120.0,
    tau_close: 150.0, // Gate closes more slowly: longer APD (the paper's value)
    v_gate: 0.13
  },
  "Short APD": {
    tau_in: 0.3,
    tau_out: 6.0,
    tau_open: 120.0,
    tau_close: 40.0,  // Gate closes quickly: shorter APD
    v_gate: 0.13
  }
};

/** Request handled by the worker (and the main-thread fallback) for a cell run. */
export interface CellSimulationRequest {
  params: MsParams;
  timeSpan?: number;
  initialV?: number;
  initialH?: number;
  stimulusFn?: {
    amplitude?: number;
    duration?: number;
    start?: number;
    s2Enabled?: boolean;
    s2Amplitude?: number;
    s2Duration?: number;
    s2Start?: number;
    /** A train of S1 pulses (Advanced mode): `beats` pulses every `bcl` ms from `start`. */
    train?: { bcl: number; beats: number };
  };
}

/** Start times (ms) of the S1 pulses of a request: one, or a train. */
export function s1Starts(request: CellSimulationRequest): number[] {
  const s = request.stimulusFn;
  if (!s) return [];
  const start = s.start ?? 5;
  const train = s.train;
  if (!train || !(train.beats > 1) || !(train.bcl > 0)) return [start];
  return Array.from({ length: Math.floor(train.beats) }, (_, i) => start + i * train.bcl);
}

/** Run a cell simulation from a request object (used by the worker and the fallback). */
export function runCellRequest(request: CellSimulationRequest): MsResults {
  const p = request.params ?? DEFAULT_MS_PARAMS;
  const params: MsParams = {
    tau_in: p.tau_in ?? DEFAULT_MS_PARAMS.tau_in,
    tau_out: p.tau_out ?? DEFAULT_MS_PARAMS.tau_out,
    tau_open: p.tau_open ?? DEFAULT_MS_PARAMS.tau_open,
    tau_close: p.tau_close ?? DEFAULT_MS_PARAMS.tau_close,
    v_gate: p.v_gate ?? DEFAULT_MS_PARAMS.v_gate,
    dt: p.dt ?? DEFAULT_MS_PARAMS.dt
  };
  const s = request.stimulusFn;
  let stimulus: (t: number) => number = () => 0;
  if (s) {
    const starts = s1Starts(request);
    const dur = s.duration ?? 1;
    const amp = s.amplitude ?? 1;
    let s1: (t: number) => number;
    if (starts.length === 1) {
      s1 = pulse(starts[0], dur, amp);
    } else {
      // Train: on for `dur` ms every bcl from the first start, `starts.length` times
      const first = starts[0];
      const bcl = starts[1] - starts[0];
      const end = starts[starts.length - 1] + dur;
      s1 = (t) => (t >= first && t < end && (t - first) % bcl < dur ? amp : 0);
    }
    const s2 = s.s2Enabled ? pulse(s.s2Start ?? 200, s.s2Duration ?? 1, s.s2Amplitude ?? 1) : () => 0;
    stimulus = (t) => s1(t) + s2(t);
  }
  return simulateMitchellSchaeffer(params, request.timeSpan ?? 500, request.initialV ?? 0, request.initialH ?? 1, stimulus);
}
