import {
  dynamicPoint,
  prepareS1S2,
  referenceApdOf,
  restitutionCsv,
  restitutionSlope,
  runRestitution,
  s1s2Point,
  sweepValues,
  S1S2RestitutionProtocol,
  DynamicRestitutionProtocol,
} from '../restitution';
import { calculateAPD, MS_CELL_PRESETS, applyStimulus, DEFAULT_MS_PARAMS, runCellRequest, classifyCellBeats } from '../MitchellSchaefferModel';

const normal = MS_CELL_PRESETS['Normal Cell'];
const longApd = MS_CELL_PRESETS['Long APD'];
const s1 = { amplitude: 1, duration: 1, start: 5 };
const s2 = { amplitude: 1, duration: 1 };
const s1s2 = (over: Partial<S1S2RestitutionProtocol> = {}): S1S2RestitutionProtocol => ({
  kind: 's1s2', s1, bcl: 400, beats: 10, s2, ciFrom: 190, ciTo: 210, ciStep: 10, ...over,
});
const dyn: DynamicRestitutionProtocol = { kind: 'dynamic', s1, beats: 20, bclFrom: 600, bclTo: 120, bclStep: 10 };

describe('restitution', () => {
  test('the lean integrator gives the Cell tab APD', () => {
    const cellTab = calculateAPD(applyStimulus(DEFAULT_MS_PARAMS, 1, 1, 5, 400));
    expect(referenceApdOf(normal, s1)).toBeCloseTo(cellTab, 1);
  });

  test('a single S1 then S2: same capture as the Cell tab (S2 at 205 ms with S1 at 5 ms)', () => {
    const prep = prepareS1S2(normal, s1s2({ beats: 1 }));
    expect(s1s2Point(prep, 195).response).toBe('stimulus response');
    expect(s1s2Point(prep, 200).response).toBe('captured');
    const req = { params: DEFAULT_MS_PARAMS, timeSpan: 500, stimulusFn: { amplitude: 1, duration: 1, start: 5, s2Enabled: true, s2Start: 205, s2Amplitude: 1, s2Duration: 1 } };
    const beats = classifyCellBeats(runCellRequest(req), req);
    expect(beats[1].stimulusResponse).toBe(false);
  });

  test('S1-S2 after 10 beats at BCL 400: steady-state S1 APD, ERP 200 ms', () => {
    const r = runRestitution(normal, s1s2());
    expect(r.referenceApd).toBeCloseTo(165.4, 0);
    expect(r.lastS1Apd as number).toBeGreaterThan(154);
    expect(r.lastS1Apd as number).toBeLessThan(158);
    expect(r.points.map((p) => p.response)).toEqual(['stimulus response', 'captured', 'captured']);
    expect(r.erp).toBe(200);
    // DI rises with the coupling interval, and so does the APD
    expect(r.points[2].di as number).toBeGreaterThan(r.points[1].di as number);
    expect(r.points[2].apd as number).toBeGreaterThan(r.points[1].apd as number);
  });

  test('Normal Cell: slope below 1 for action potentials, above 1 with the stimulus responses', () => {
    const r = runRestitution(normal, s1s2({ ciFrom: 160, ciTo: 300, ciStep: 10 }));
    expect(r.slope.max as number).toBeLessThan(1);
    expect(r.slope.diAtSlopeOne).toBeNull();
    expect(r.slopeAll.max as number).toBeGreaterThan(1.5);
    expect(r.slopeAll.diAtSlopeOne as number).toBeGreaterThan(35);
    expect(r.slopeAll.diAtSlopeOne as number).toBeLessThan(50);
  });

  test('Long APD: steeper restitution, slope 1 near DI 76 ms, ERP 290 ms, curve above Normal', () => {
    const r = runRestitution(longApd, s1s2({ ciFrom: 280, ciTo: 360, ciStep: 10 }));
    expect(r.erp).toBe(290);
    expect(r.slope.max as number).toBeGreaterThan(1.3);
    expect(r.slope.diAtSlopeOne as number).toBeGreaterThan(70);
    expect(r.slope.diAtSlopeOne as number).toBeLessThan(85);
    const n = runRestitution(normal, s1s2({ ciFrom: 300, ciTo: 300 }));
    const l = runRestitution(longApd, s1s2({ ciFrom: 400, ciTo: 400 }));
    expect(l.points[0].apd as number).toBeGreaterThan(n.points[0].apd as number);
  });

  test('dynamic pacing of the Normal Cell: adaptation, alternans at BCL 150, 2:1 block at 140', () => {
    const ref = referenceApdOf(normal, s1);
    const at = (bcl: number) => dynamicPoint(normal, dyn, bcl, ref);
    const p400 = at(400);
    const p200 = at(200);
    expect(p400.pattern).toBe('1:1');
    expect(p400.apd as number).toBeCloseTo(156, -0.5);
    expect(p200.pattern).toBe('1:1');
    expect(p200.apd as number).toBeCloseTo(119, -0.5);
    const p150 = at(150);
    expect(p150.pattern).toBe('alternans');
    expect(Math.abs((p150.apd as number) - (p150.previousApd as number))).toBeGreaterThan(4);
    expect(at(140).pattern).toBe('2:1');
  });

  test('restitutionSlope finds the slope-1 crossing', () => {
    const pts = [0, 10, 20, 30, 40, 50].map((di) => ({ di, apd: 100 * (1 - Math.exp(-di / 15)) }));
    const s = restitutionSlope(pts);
    // d/dDI = (100/15) e^(-DI/15) = 1 at DI = 15 ln(100/15) ≈ 28.5
    expect(s.diAtSlopeOne as number).toBeGreaterThan(24);
    expect(s.diAtSlopeOne as number).toBeLessThan(33);
    expect(restitutionSlope([{ di: 10, apd: 50 }]).max).toBeNull();
  });

  test('sweepValues and CSV', () => {
    expect(sweepValues(190, 210, 10)).toEqual([190, 200, 210]);
    expect(sweepValues(600, 580, 10)).toEqual([600, 590, 580]);
    const r = runRestitution(normal, s1s2());
    const csv = restitutionCsv(r, normal).trim().split('\n');
    expect(csv.filter((l) => !l.startsWith('#'))).toHaveLength(1 + 3);
    expect(csv.some((l) => l.startsWith('coupling_interval_ms,response,di_ms,apd_ms'))).toBe(true);
  });
});
