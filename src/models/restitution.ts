/**
 * APD restitution of the Mitchell-Schaeffer cell (Advanced mode, Cell tab).
 *
 * Two protocols, as in the openCARP restitution example and the MSB1007 mini-assignment:
 *
 * - S1-S2: pace `beats` S1 pulses at a basic cycle length (BCL), then give one S2 at a
 *   coupling interval (CI) after the last S1. One point per CI: the S2 response's APD
 *   against the diastolic interval (DI) before it.
 * - Dynamic: pace `beats` S1 pulses at each BCL and measure the last beats (steady state).
 *   One point per BCL, and the beat pattern there (1:1, alternans, 2:1 block).
 *
 * Definitions are those of the rest of the app: activation at v = 0.5 upwards, APD to
 * v = 0.1 downwards, and a response shorter than half the first APD that starts during
 * (or just after) a stimulus is a stimulus response, not an action potential.
 * DI = activation of the beat minus the end (activation + APD) of the beat before it.
 *
 * The sweeps need tens of millions of time steps, so they use their own integrator that
 * keeps only the beats (same equations, time step and clamping as simulateMitchellSchaeffer,
 * same crossing interpolation as detectBeats).
 */
import { MsCellParams } from './MitchellSchaefferModel';
import {
  ACTIVATION_THRESHOLD,
  Beat,
  isStimulusResponse,
  REPOLARIZATION_THRESHOLD,
  StimulusWindow,
  STIMULUS_RESPONSE_DELAY,
} from './measurements';

export const RESTITUTION_DT = 0.01;

export interface PulseSettings {
  amplitude: number;
  duration: number;
}

export interface S1S2RestitutionProtocol {
  kind: 's1s2';
  s1: PulseSettings & { start: number };
  /** Basic cycle length of the pacing train (ms). */
  bcl: number;
  /** Number of S1 pulses before the S2. */
  beats: number;
  s2: PulseSettings;
  /** Coupling intervals (S2 start minus last S1 start) to test, in ms. */
  ciFrom: number;
  ciTo: number;
  ciStep: number;
}

export interface DynamicRestitutionProtocol {
  kind: 'dynamic';
  s1: PulseSettings & { start: number };
  /** Number of S1 pulses at each BCL. */
  beats: number;
  /** BCLs to test, from long to short (ms). */
  bclFrom: number;
  bclTo: number;
  bclStep: number;
}

export type RestitutionProtocol = S1S2RestitutionProtocol | DynamicRestitutionProtocol;

export type ResponseKind = 'captured' | 'stimulus response' | 'no response';
export type BeatPattern = '1:1' | 'alternans' | '2:1' | 'irregular';

export interface RestitutionPoint {
  /** Coupling interval (S1-S2) or BCL (dynamic), ms. */
  interval: number;
  /** What the S2 (S1-S2) or the last S1 (dynamic) did. */
  response: ResponseKind;
  /** APD of the response (ms); null without a response or if it did not end. */
  apd: number | null;
  /** DI before the response (ms); null without a response. */
  di: number | null;
  /** Dynamic only: the pattern of the last four pulses. */
  pattern?: BeatPattern;
  /** Dynamic only: APD and DI of the captured beat before the last captured one. */
  previousApd?: number | null;
  previousDi?: number | null;
}

export interface SlopeSummary {
  /** Largest slope dAPD/dDI between neighbouring points. */
  max: number | null;
  /** DI (midpoint) where that largest slope was found. */
  maxAtDi: number | null;
  /** DI where the slope falls through 1 going to longer DIs; null if it never exceeds 1. */
  diAtSlopeOne: number | null;
}

export interface RestitutionResult {
  protocol: RestitutionProtocol;
  points: RestitutionPoint[];
  /** APD of the first beat from rest: the reference of the stimulus-response rule. */
  referenceApd: number | null;
  /** S1-S2 only: APD of the last S1 beat (without an S2). */
  lastS1Apd: number | null;
  /** S1-S2 only: shortest coupling interval that captured (the ERP at this BCL); null if none did. */
  erp: number | null;
  /** Slope over the action potentials only (the app's capture rule). */
  slope: SlopeSummary;
  /** Slope with the stimulus responses included (graded responses near the refractory period). */
  slopeAll: SlopeSummary;
}

// ---------------------------------------------------------------------------
// Lean integrator
// ---------------------------------------------------------------------------

interface Pulse {
  start: number;
  end: number;
  amp: number;
}

/** A periodic train of pulses, plus optional extra pulses. */
interface Stimulus {
  train?: { start: number; bcl: number; beats: number; duration: number; amp: number };
  extra: Pulse[];
}

interface RunOut {
  beats: Beat[];
  v: number;
  h: number;
}

/**
 * Integrate from (v0, h0) for `steps` steps of dt, starting at time t0 = k0·dt (k0 an
 * integer, so stimulus timing matches a run from 0). Records beats only.
 */
function integrate(p: MsCellParams, k0: number, steps: number, v0: number, h0: number, stim: Stimulus): RunOut {
  const dt = RESTITUTION_DT;
  const { tau_in, tau_out, tau_open, tau_close, v_gate } = p;
  let v = v0;
  let h = h0;
  const beats: Beat[] = [];
  let inBeat = false;
  // Train pulse i is on for t in [start + i·bcl, start + i·bcl + duration). Track the next one
  // instead of using a modulo every step.
  const tr = stim.train;
  let trI = 0;
  let trNext = Infinity;
  if (tr && tr.beats > 0) {
    trI = Math.max(0, Math.floor((k0 * dt - tr.start - tr.duration) / tr.bcl) + 1);
    trNext = trI < tr.beats ? tr.start + trI * tr.bcl : Infinity;
  }
  const extra = stim.extra;
  for (let k = k0; k < k0 + steps; k++) {
    const t = k * dt;
    let j = 0;
    if (tr && t >= trNext) {
      if (t < trNext + tr.duration) {
        j += tr.amp;
      } else {
        trI++;
        trNext = trI < tr.beats ? tr.start + trI * tr.bcl : Infinity;
        if (t >= trNext && t < trNext + tr.duration) j += tr.amp;
      }
    }
    for (let i = 0; i < extra.length; i++) {
      if (t >= extra[i].start && t < extra[i].end) j += extra[i].amp;
    }
    const dv = (h * v * v * (1 - v)) / tau_in - v / tau_out + j;
    const dh = v < v_gate ? (1 - h) / tau_open : -h / tau_close;
    const vRaw = v + dt * dv;
    // Clamp to [0, 1]; values below 1e-30 become 0, so v decaying at rest never
    // reaches subnormal floats (which are about 20 times slower to compute with)
    const vn = vRaw < 1e-30 ? 0 : vRaw > 1 ? 1 : vRaw;
    const hRaw = h + dt * dh;
    h = hRaw < 0 ? 0 : hRaw > 1 ? 1 : hRaw;
    const tn = (k + 1) * dt;
    if (!inBeat) {
      if (v < ACTIVATION_THRESHOLD && vn >= ACTIVATION_THRESHOLD) {
        beats.push({ activation: vn === v ? tn : t + ((tn - t) * (ACTIVATION_THRESHOLD - v)) / (vn - v), apd: null });
        inBeat = true;
      }
    } else if (v > REPOLARIZATION_THRESHOLD && vn <= REPOLARIZATION_THRESHOLD) {
      const last = beats[beats.length - 1];
      last.apd = (vn === v ? tn : t + ((tn - t) * (REPOLARIZATION_THRESHOLD - v)) / (vn - v)) - last.activation;
      inBeat = false;
    }
    v = vn;
  }
  return { beats, v, h };
}

const steps = (ms: number) => Math.round(ms / RESTITUTION_DT);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The beat whose upstroke follows a stimulus starting at `start` (within the stimulus-response delay). */
function beatAfter(beats: ReadonlyArray<Beat>, start: number, duration: number): number {
  return beats.findIndex((b) => b.activation >= start && b.activation <= start + duration + STIMULUS_RESPONSE_DELAY);
}

function diBefore(beats: ReadonlyArray<Beat>, i: number): number | null {
  if (i <= 0) return null;
  const prev = beats[i - 1];
  if (prev.apd === null) return null;
  return beats[i].activation - (prev.activation + prev.apd);
}

/** APD of the first beat from rest for a protocol's S1. */
export function referenceApdOf(params: MsCellParams, s1: PulseSettings & { start: number }): number | null {
  const r = integrate(params, 0, steps(s1.start + 600), 0, 1, {
    extra: [{ start: s1.start, end: s1.start + s1.duration, amp: s1.amplitude }],
  });
  return r.beats.length > 0 ? r.beats[0].apd : null;
}

/** Slope summary of APD against DI over the given points. */
export function restitutionSlope(points: ReadonlyArray<{ di: number | null; apd: number | null }>): SlopeSummary {
  const pts = points
    .filter((p) => p.di !== null && p.apd !== null)
    .map((p) => ({ di: p.di as number, apd: p.apd as number }))
    .sort((a, b) => a.di - b.di);
  const slopes: { di: number; s: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const dDi = pts[i].di - pts[i - 1].di;
    if (dDi <= 1e-6) continue;
    slopes.push({ di: (pts[i].di + pts[i - 1].di) / 2, s: (pts[i].apd - pts[i - 1].apd) / dDi });
  }
  if (slopes.length === 0) return { max: null, maxAtDi: null, diAtSlopeOne: null };
  let best = slopes[0];
  for (const s of slopes) if (s.s > best.s) best = s;
  // Longest DI at which the slope falls through 1
  let diAtSlopeOne: number | null = null;
  for (let i = 1; i < slopes.length; i++) {
    const a = slopes[i - 1];
    const b = slopes[i];
    if (a.s >= 1 && b.s < 1) diAtSlopeOne = a.di + ((b.di - a.di) * (a.s - 1)) / (a.s - b.s);
  }
  return { max: best.s, maxAtDi: best.di, diAtSlopeOne };
}

/** Steps of a sweep, from `from` towards `to` (either direction), inclusive; at most 500. */
export function sweepValues(from: number, to: number, step: number): number[] {
  const s = Math.abs(step) > 0 ? Math.abs(step) : 10;
  const dir = to >= from ? 1 : -1;
  const n = Math.floor(Math.abs(to - from) / s + 1e-9);
  return Array.from({ length: Math.min(n + 1, 500) }, (_, i) => Number((from + dir * i * s).toFixed(6)));
}

// ---------------------------------------------------------------------------
// S1-S2
// ---------------------------------------------------------------------------

export interface S1S2Prepared {
  params: MsCellParams;
  protocol: S1S2RestitutionProtocol;
  /** State and step index at the start of the last S1 pulse. */
  v0: number;
  h0: number;
  k0: number;
  /** Absolute time of the last S1 start. */
  lastStart: number;
  referenceApd: number | null;
  /** APD of the last S1 beat when no S2 follows. */
  lastS1Apd: number | null;
}

/** Pace the train up to the last S1 once; every S2 continues from there. */
export function prepareS1S2(params: MsCellParams, protocol: S1S2RestitutionProtocol): S1S2Prepared {
  const beats = Math.max(1, Math.floor(protocol.beats));
  const { s1, bcl } = protocol;
  const lastStart = s1.start + (beats - 1) * bcl;
  const k0 = steps(lastStart);
  const train: Stimulus = { train: { start: s1.start, bcl, beats, duration: s1.duration, amp: s1.amplitude }, extra: [] };
  const pre = integrate(params, 0, k0, 0, 1, train);
  const tail = integrate(params, k0, steps(600), pre.v, pre.h, train);
  const i = beatAfter(tail.beats, lastStart, s1.duration);
  return {
    params,
    protocol,
    v0: pre.v,
    h0: pre.h,
    k0,
    lastStart,
    referenceApd: referenceApdOf(params, s1),
    lastS1Apd: i >= 0 ? tail.beats[i].apd : null,
  };
}

/** One S2 coupling interval. */
export function s1s2Point(prep: S1S2Prepared, ci: number): RestitutionPoint {
  const { params, protocol, v0, h0, k0, lastStart, referenceApd } = prep;
  const { s1, s2, bcl } = protocol;
  const beatsN = Math.max(1, Math.floor(protocol.beats));
  const s2Start = lastStart + ci;
  const stim: Stimulus = {
    train: { start: s1.start, bcl, beats: beatsN, duration: s1.duration, amp: s1.amplitude },
    extra: [{ start: s2Start, end: s2Start + s2.duration, amp: s2.amplitude }],
  };
  const r = integrate(params, k0, steps(ci + 600), v0, h0, stim);
  const windows: StimulusWindow[] = [
    { startTime: lastStart, endTime: lastStart + s1.duration },
    { startTime: s2Start, endTime: s2Start + s2.duration },
  ];
  const iS2 = r.beats.findIndex((b) => b.activation >= s2Start);
  if (iS2 < 0) return { interval: ci, response: 'no response', apd: null, di: null };
  const b = r.beats[iS2];
  return {
    interval: ci,
    response: isStimulusResponse(b.activation, b.apd, referenceApd, windows) ? 'stimulus response' : 'captured',
    apd: b.apd,
    di: diBefore(r.beats, iS2),
  };
}

// ---------------------------------------------------------------------------
// Dynamic
// ---------------------------------------------------------------------------

/** Pace `beats` pulses at one BCL and read the pattern of the last four. */
export function dynamicPoint(params: MsCellParams, protocol: DynamicRestitutionProtocol, bcl: number, referenceApd: number | null): RestitutionPoint {
  const beatsN = Math.max(4, Math.floor(protocol.beats));
  const { s1 } = protocol;
  const starts = Array.from({ length: beatsN }, (_, i) => s1.start + i * bcl);
  const r = integrate(params, 0, steps(starts[starts.length - 1] + bcl + 400), 0, 1, {
    train: { start: s1.start, bcl, beats: beatsN, duration: s1.duration, amp: s1.amplitude },
    extra: [],
  });
  const windows: StimulusWindow[] = starts.map((t) => ({ startTime: t, endTime: t + s1.duration }));
  const isResponse = (i: number) => i > 0 && isStimulusResponse(r.beats[i].activation, r.beats[i].apd, referenceApd, windows);
  // Response to each of the last four pulses
  const last = starts.slice(-4).map((t) => {
    const i = beatAfter(r.beats, t, s1.duration);
    if (i < 0) return { i, kind: 'no response' as ResponseKind };
    return { i, kind: (isResponse(i) ? 'stimulus response' : 'captured') as ResponseKind };
  });
  const captured = last.map((x) => x.kind === 'captured');
  const capturedIdx = last.filter((x) => x.kind === 'captured').map((x) => x.i);
  let pattern: BeatPattern;
  if (captured.every(Boolean)) {
    const a = r.beats[capturedIdx[3]].apd;
    const b = r.beats[capturedIdx[2]].apd;
    pattern = a !== null && b !== null && Math.abs(a - b) > 2 ? 'alternans' : '1:1';
  } else if (
    (captured[0] && !captured[1] && captured[2] && !captured[3]) ||
    (!captured[0] && captured[1] && !captured[2] && captured[3])
  ) {
    pattern = '2:1';
  } else {
    pattern = 'irregular';
  }
  if (capturedIdx.length === 0) {
    return { interval: bcl, response: last[3].kind, apd: null, di: null, pattern };
  }
  const iLast = capturedIdx[capturedIdx.length - 1];
  const iPrev = capturedIdx.length >= 2 ? capturedIdx[capturedIdx.length - 2] : -1;
  return {
    interval: bcl,
    response: 'captured',
    apd: r.beats[iLast].apd,
    di: diBefore(r.beats, iLast),
    pattern,
    previousApd: iPrev >= 0 ? r.beats[iPrev].apd : null,
    previousDi: iPrev >= 0 ? diBefore(r.beats, iPrev) : null,
  };
}

// ---------------------------------------------------------------------------
// Whole sweep
// ---------------------------------------------------------------------------

export function sweepIntervals(protocol: RestitutionProtocol): number[] {
  return protocol.kind === 's1s2'
    ? sweepValues(protocol.ciFrom, protocol.ciTo, protocol.ciStep)
    : sweepValues(protocol.bclFrom, protocol.bclTo, protocol.bclStep);
}

/** The points a restitution curve is drawn through (dynamic: 1:1 and both alternans beats). */
export function curvePoints(
  protocol: RestitutionProtocol,
  points: ReadonlyArray<RestitutionPoint>,
  includeStimulusResponses: boolean
): { di: number; apd: number; kind: 'captured' | 'previous' | 'stimulus response' }[] {
  const out: { di: number; apd: number; kind: 'captured' | 'previous' | 'stimulus response' }[] = [];
  for (const p of points) {
    if (protocol.kind === 'dynamic') {
      if (p.pattern !== '1:1' && p.pattern !== 'alternans') continue;
      if (p.di !== null && p.apd !== null) out.push({ di: p.di, apd: p.apd, kind: 'captured' });
      if (p.pattern === 'alternans' && p.previousDi != null && p.previousApd != null) {
        out.push({ di: p.previousDi, apd: p.previousApd, kind: 'previous' });
      }
    } else if (p.di !== null && p.apd !== null) {
      if (p.response === 'captured') out.push({ di: p.di, apd: p.apd, kind: 'captured' });
      else if (includeStimulusResponses && p.response === 'stimulus response') out.push({ di: p.di, apd: p.apd, kind: 'stimulus response' });
    }
  }
  return out;
}

export function summarize(
  protocol: RestitutionProtocol,
  points: RestitutionPoint[],
  referenceApd: number | null,
  lastS1Apd: number | null
): RestitutionResult {
  let erp: number | null = null;
  if (protocol.kind === 's1s2') {
    const captured = points.filter((p) => p.response === 'captured').map((p) => p.interval);
    erp = captured.length > 0 ? Math.min(...captured) : null;
  }
  return {
    protocol,
    points,
    referenceApd,
    lastS1Apd,
    erp,
    slope: restitutionSlope(curvePoints(protocol, points, false)),
    slopeAll: restitutionSlope(curvePoints(protocol, points, true)),
  };
}

export function runRestitution(params: MsCellParams, protocol: RestitutionProtocol): RestitutionResult {
  const intervals = sweepIntervals(protocol);
  if (protocol.kind === 's1s2') {
    const prep = prepareS1S2(params, protocol);
    return summarize(protocol, intervals.map((ci) => s1s2Point(prep, ci)), prep.referenceApd, prep.lastS1Apd);
  }
  const ref = referenceApdOf(params, protocol.s1);
  return summarize(protocol, intervals.map((bcl) => dynamicPoint(params, protocol, bcl, ref)), ref, null);
}

/** CSV text of a sweep, one row per point. */
export function restitutionCsv(result: RestitutionResult, params: MsCellParams): string {
  const pr = result.protocol;
  const head = [
    `# EP Simulator restitution sweep (${pr.kind === 's1s2' ? 'S1-S2' : 'dynamic'})`,
    `# tau_in=${params.tau_in}, tau_out=${params.tau_out}, tau_open=${params.tau_open}, tau_close=${params.tau_close}, v_gate=${params.v_gate}`,
    pr.kind === 's1s2'
      ? `# S1: ${pr.beats} pulses at BCL ${pr.bcl} ms (amplitude ${pr.s1.amplitude}, ${pr.s1.duration} ms); S2 amplitude ${pr.s2.amplitude}, ${pr.s2.duration} ms; coupling interval = S2 start - last S1 start`
      : `# ${pr.beats} S1 pulses per BCL (amplitude ${pr.s1.amplitude}, ${pr.s1.duration} ms); pattern of the last four pulses`,
    '# APD: activation (v up through 0.5) to v down through 0.1. DI: activation minus the end of the previous beat.',
    `# Stimulus response: APD under half the first APD from rest (${result.referenceApd === null ? '-' : result.referenceApd.toFixed(2)} ms), starting during or up to ${STIMULUS_RESPONSE_DELAY} ms after a pulse.`,
  ];
  const cols =
    pr.kind === 's1s2'
      ? ['coupling_interval_ms', 'response', 'di_ms', 'apd_ms']
      : ['bcl_ms', 'pattern', 'response', 'di_ms', 'apd_ms', 'previous_di_ms', 'previous_apd_ms'];
  const f = (x: number | null | undefined) => (x === null || x === undefined ? '' : x.toFixed(2));
  const rows = result.points.map((p) =>
    pr.kind === 's1s2'
      ? [p.interval, p.response, f(p.di), f(p.apd)].join(',')
      : [p.interval, p.pattern ?? '', p.response, f(p.di), f(p.apd), f(p.previousDi), f(p.previousApd)].join(',')
  );
  return [...head, cols.join(','), ...rows].join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// ERP of a single beat from rest (for the wavelength with the ERP)
// ---------------------------------------------------------------------------

/** The Cell tab's default pulse: amplitude 1.0 for 1 ms. */
export const CELL_TAB_PULSE: PulseSettings = { amplitude: 1, duration: 1 };

/**
 * Effective refractory period of one beat from rest: the shortest S1-S2 coupling
 * interval (whole ms) at which S2 gives a full action potential, found by
 * bisection between 1 ms and `maxCi`. Same capture rule as the Cell tab (a
 * response shorter than half the first APD is a stimulus response). Null when
 * even `maxCi` does not capture or the cell does not fire at all.
 */
export function singleBeatErp(params: MsCellParams, pulse: PulseSettings = CELL_TAB_PULSE, maxCi: number = 1000): number | null {
  const protocol: S1S2RestitutionProtocol = {
    kind: 's1s2',
    s1: { ...pulse, start: 5 },
    bcl: 1000,
    beats: 1,
    s2: { ...pulse },
    ciFrom: 1,
    ciTo: maxCi,
    ciStep: 1,
  };
  const prep = prepareS1S2(params, protocol);
  if (prep.referenceApd === null) return null;
  const captures = (ci: number) => s1s2Point(prep, ci).response === 'captured';
  if (!captures(maxCi)) return null;
  let lo = 1; // assumed not to capture (S2 during S1)
  let hi = maxCi;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (captures(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}
