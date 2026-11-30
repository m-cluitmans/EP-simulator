import {
  MS_CELL_PRESETS,
  applyStimulus,
  applyS1S2Stimulus,
  calculateAPD,
  calculateBeats,
  findMinimumStimulus,
  DEFAULT_MS_PARAMS,
  DEFAULT_S1S2_PARAMS,
  classifyCellBeats,
  runCellRequest,
  CellSimulationRequest
} from '../MitchellSchaefferModel';
import { classifyBeats, detectBeats, isStimulusResponse } from '../measurements';

const apdOf = (name: string) => calculateAPD(applyStimulus({ ...MS_CELL_PRESETS[name], dt: 0.01 }, 1, 1, 5, 600));

describe('Cell presets', () => {
  test('every preset fires an action potential with the default stimulus (1.0 for 1 ms)', () => {
    Object.keys(MS_CELL_PRESETS).forEach((name) => {
      const beats = calculateBeats(applyStimulus({ ...MS_CELL_PRESETS[name], dt: 0.01 }, 1, 1, 5, 600));
      expect(beats).toHaveLength(1);
      expect(beats[0].apd).not.toBeNull();
    });
  });

  test('APD ordering: Long APD > Normal Cell > Short APD', () => {
    const long = apdOf('Long APD');
    const normal = apdOf('Normal Cell');
    const short = apdOf('Short APD');
    expect(long).toBeGreaterThan(normal * 1.3);
    expect(short).toBeLessThan(normal * 0.75);
    // Normal cell APD (v up 0.5 -> v down 0.1) with tau_close 80
    expect(normal).toBeGreaterThan(150);
    expect(normal).toBeLessThan(180);
  });

  test('Reduced Excitability needs a larger stimulus than Normal Cell', () => {
    const normal = findMinimumStimulus(MS_CELL_PRESETS['Normal Cell']);
    const reduced = findMinimumStimulus(MS_CELL_PRESETS['Reduced Excitability']);
    expect(reduced).toBeGreaterThan(normal * 1.5);
  });

  test('the presets are exactly Normal Cell, Long APD, Short APD and Reduced Excitability', () => {
    expect(Object.keys(MS_CELL_PRESETS)).toEqual(['Normal Cell', 'Long APD', 'Short APD', 'Reduced Excitability']);
  });

  test('Long and Short APD presets do not change excitability', () => {
    const normal = findMinimumStimulus(MS_CELL_PRESETS['Normal Cell']);
    expect(findMinimumStimulus(MS_CELL_PRESETS['Long APD'])).toBeCloseTo(normal, 2);
    expect(findMinimumStimulus(MS_CELL_PRESETS['Short APD'])).toBeCloseTo(normal, 2);
  });
});

describe('Beat measurements', () => {
  test('S1-S2 gives two beats with per-beat APD; the premature beat is shorter', () => {
    const r = applyS1S2Stimulus(DEFAULT_MS_PARAMS, { ...DEFAULT_S1S2_PARAMS, s2Enabled: true, s2StartTime: 250 }, 600);
    const beats = calculateBeats(r);
    expect(beats).toHaveLength(2);
    expect(beats[1].activation).toBeGreaterThan(250);
    expect(beats[1].apd as number).toBeLessThan(beats[0].apd as number);
  });

  test('S2 inside the refractory period gives no second beat', () => {
    const r = applyS1S2Stimulus(DEFAULT_MS_PARAMS, { ...DEFAULT_S1S2_PARAMS, s2Enabled: true, s2StartTime: 100 }, 600);
    expect(calculateBeats(r)).toHaveLength(1);
  });

  test('detectBeats interpolates crossings and leaves an unfinished beat open', () => {
    const time = [0, 1, 2, 3, 4];
    const v = [0, 0.4, 0.6, 0.2, 0.05];
    const beats = detectBeats(v, time);
    expect(beats).toHaveLength(1);
    expect(beats[0].activation).toBeCloseTo(1.5, 5);
    expect(beats[0].apd).toBeCloseTo(3 + 2 / 3 - 1.5, 5);
    expect(detectBeats([0, 0.8, 0.9], [0, 1, 2])[0].apd).toBeNull();
  });
});

describe('Stimulus responses (shared rule)', () => {
  const s2Request = (s2Start: number): CellSimulationRequest => ({
    params: DEFAULT_MS_PARAMS,
    timeSpan: 500,
    stimulusFn: { amplitude: 1, duration: 1, start: 5, s2Enabled: true, s2Amplitude: 1, s2Duration: 1, s2Start: s2Start }
  });
  const classify = (s2Start: number) => {
    const req = s2Request(s2Start);
    return classifyCellBeats(runCellRequest(req), req);
  };

  test('an S2 just after repolarization only gives a stimulus response, not a beat', () => {
    const beats = classify(180);
    expect(beats).toHaveLength(2);
    expect(beats[0].stimulusResponse).toBe(false);
    expect(beats[1].stimulusResponse).toBe(true);
  });

  test('a later S2 captures: a real (shorter) premature beat', () => {
    const beats = classify(250);
    expect(beats).toHaveLength(2);
    expect(beats[1].stimulusResponse).toBe(false);
  });

  test('an S2 during the action potential gives no second response at all', () => {
    expect(classify(100)).toHaveLength(1);
  });

  test('the rule: during or just after a stimulus, and shorter than half the first APD', () => {
    const w = [{ startTime: 100, endTime: 101 }];
    expect(isStimulusResponse(100.5, 40, 160, w)).toBe(true);
    expect(isStimulusResponse(100.5, 90, 160, w)).toBe(false); // long enough: a beat
    expect(isStimulusResponse(150, 40, 160, w)).toBe(false); // not during a stimulus
    expect(isStimulusResponse(100.5, null, 160, w)).toBe(false); // not repolarized: cannot tell
    // the first beat is the reference and never a stimulus response
    expect(classifyBeats([{ activation: 100.5, apd: 20 }], w, 160)[0].stimulusResponse).toBe(false);
  });
});
