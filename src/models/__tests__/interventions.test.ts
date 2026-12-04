/**
 * Interventions during a run (Advanced mode, item 4 of the plan). The numbers in the
 * expectations were measured first (4 Dec 2026) on the Reentry preset: reentry starts
 * at 549 ms, cycle length 169 ms, and runs to the end of a 1500 ms run.
 */
import reducer, { ArrhythmiaType, buildArrhythmiaRequest, setArrhythmiaType } from '../../store/slices/arrhythmiaSlice';
import { Intervention, Rect, simulateArrhythmia } from '../ArrhythmiaModel';
import { DEFAULT_TISSUE_PARAMS, ParamEvent, rectCells, runTissue, TissueRunConfig } from '../TissueModel';

const preset = (type: ArrhythmiaType) => buildArrhythmiaRequest(reducer(undefined, setArrhythmiaType(type)));
const run = (interventions: Intervention[], duration = 1500, type = ArrhythmiaType.REENTRY) =>
  simulateArrhythmia({ ...preset(type), simulationDuration: duration, interventions });
const shock = (time: number, region: Rect | null = null): Intervention => ({ time, kind: 'shock', value: 1, duration: 2, region });
const change = (kind: 'tau_close' | 'tau_in', value: number, time: number): Intervention => ({ time, kind, value, duration: 0, region: null });
const LEFT_HALF: Rect = { row: 0, col: 0, width: 50, height: 100 };
const CYCLE = 169;

describe('interventions on the Reentry preset', () => {
  test('without interventions reentry goes on to the end', () => {
    const r = run([]);
    expect(r.reentry.sustained).toBe(true);
    expect(r.reentry.quietAtEnd).toBe(false);
  });

  test('a full shock stops reentry at the shock', () => {
    const r = run([shock(700)]);
    expect(r.reentry.detected).toBe(true); // it was there before the shock
    expect(r.reentry.sustained).toBe(false);
    expect(r.reentry.quietAtEnd).toBe(true);
    expect(r.reentry.lastTime as number).toBeLessThanOrEqual(705);
  });

  test('a shock on the left half does not stop it', () => {
    const r = run([shock(700, LEFT_HALF)]);
    expect(r.reentry.sustained).toBe(true);
  });

  test('tau_close 250 ms from 700 ms stops it within two cycles', () => {
    const r = run([change('tau_close', 250, 700)], 2000);
    expect(r.reentry.sustained).toBe(false);
    expect(r.reentry.quietAtEnd).toBe(true);
    expect(r.reentry.lastTime as number).toBeLessThanOrEqual(700 + 2 * CYCLE + 5);
  });

  test('tau_close 150 ms from 600 ms only slows it', () => {
    const r = run([change('tau_close', 150, 600)]);
    expect(r.reentry.sustained).toBe(true);
  });

  test('tau_in 0.65 from 600 ms stops it; tau_in 0.5 does not', () => {
    const stopped = run([change('tau_in', 0.65, 600)]);
    expect(stopped.reentry.sustained).toBe(false);
    expect(stopped.reentry.quietAtEnd).toBe(true);
    expect(stopped.reentry.lastTime as number).toBeLessThan(700);
    expect(run([change('tau_in', 0.5, 600)]).reentry.sustained).toBe(true);
  });
});

describe('shocks are not counted as reentry', () => {
  test.each([
    ['full', null],
    ['left half', LEFT_HALF],
    ['small square', { row: 45, col: 45, width: 10, height: 10 }],
  ])('%s shock in recovered tissue after a single S1 wave', (_name, region) => {
    const r = run([shock(700, region as Rect | null)], 1200, ArrhythmiaType.NORMAL);
    expect(r.reentry.detected).toBe(false);
  });
});

describe('parameter events in the solver', () => {
  const small = (extra: Partial<TissueRunConfig> = {}, params = {}): TissueRunConfig => ({
    params: { ...DEFAULT_TISSUE_PARAMS, rows: 30, cols: 30, ...params },
    duration: 300,
    stimuli: [{ startTime: 1, duration: 2, amplitude: 1, cells: rectCells(30, 30, 0, 0, 3, 30) }],
    ...extra,
  });
  const same = (a: Float32Array, b: Float32Array) => a.length === b.length && a.every((x, i) => x === b[i]);

  test('an event at time 0 equals the static setting', () => {
    const events: ParamEvent[] = [
      { time: 0, param: 'tau_in', value: 0.5, cells: null },
      { time: 0, param: 'tau_close', value: 120, cells: null },
    ];
    const a = runTissue(small({ paramEvents: events }));
    const b = runTissue(small({}, { tau_in: 0.5, tau_close: 120 }));
    expect(same(a.frames, b.frames)).toBe(true);
  });

  test('nothing changes before the event', () => {
    const a = runTissue(small({ paramEvents: [{ time: 100, param: 'tau_in', value: 0.7, cells: null }] }));
    const b = runTissue(small());
    const n = 30 * 30;
    const before = a.frameTimes.findIndex((t) => t > 100); // first frame after the event
    expect(same(a.frames.subarray(0, before * n), b.frames.subarray(0, before * n))).toBe(true);
    expect(same(a.frames, b.frames)).toBe(false);
  });

  test('SIMD and JavaScript kernels give the same result with regional events', () => {
    const events: ParamEvent[] = [
      { time: 50, param: 'tau_in', value: 0.6, cells: rectCells(30, 30, 5, 10, 10, 10) },
      { time: 120, param: 'tau_close', value: 200, cells: rectCells(30, 30, 0, 15, 15, 30) },
    ];
    const a = runTissue({ ...small({ paramEvents: events }), useSimd: true });
    const b = runTissue({ ...small({ paramEvents: events }), useSimd: false });
    expect(same(a.frames, b.frames)).toBe(true);
    expect(Array.from(a.beatActivations)).toEqual(Array.from(b.beatActivations));
  });
});
