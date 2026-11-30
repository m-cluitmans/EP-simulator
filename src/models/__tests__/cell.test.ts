import {
  MS_CELL_PRESETS,
  applyStimulus,
  applyS1S2Stimulus,
  calculateAPD,
  calculateBeats,
  findMinimumStimulus,
  DEFAULT_MS_PARAMS,
  DEFAULT_S1S2_PARAMS
} from '../MitchellSchaefferModel';
import { detectBeats } from '../measurements';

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
