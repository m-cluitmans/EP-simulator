import { ArrhythmiaSimulationParams, generateFibrosis, simulateArrhythmia } from '../ArrhythmiaModel';
import { DEFAULT_TISSUE_PARAMS, maskFraction } from '../TissueModel';
import { initialS1S2Protocol, DEFAULT_COUPLING_INTERVAL } from '../../store/slices/arrhythmiaSlice';

/** The Reentry preset as the slice sets it up, with optional overrides. */
function reentryPreset(over: Partial<ArrhythmiaSimulationParams> & { couplingInterval?: number } = {}): ArrhythmiaSimulationParams {
  const p = initialS1S2Protocol;
  const ci = over.couplingInterval ?? DEFAULT_COUPLING_INTERVAL;
  return {
    ...DEFAULT_TISSUE_PARAMS,
    s1Amplitude: p.s1Amplitude,
    s1Duration: p.s1Duration,
    s1StartTime: 1,
    s1Location: p.s1Location,
    s2Amplitude: p.s2Amplitude,
    s2Duration: p.s2Duration,
    s2StartTime: 1 + ci,
    s2Location: p.s2Location,
    fibrosisPattern: 'none',
    fibrosisDensity: 0,
    fibrosisSeed: 12345,
    simulationDuration: 800,
    saveInterval: 5,
    ...over
  };
}

// Full 100 x 100 runs: a few seconds each
jest.setTimeout(120000);

describe('Arrhythmia: reentry and block detection', () => {
  test('the default Reentry preset reenters (unidirectional block, S2 blocked to the right)', () => {
    const r = simulateArrhythmia(reentryPreset());
    expect(r.s2.outcome).toBe('unidirectional-block');
    expect(r.s2.sides.left).toBe('conducted');
    expect(r.s2.sides.right).toBe('blocked');
    expect(r.blockDetected).toBe(true);
    expect(r.reentryDetected).toBe(true);
    expect(r.reentry.cellCount).toBeGreaterThan(5000);
    expect(r.reentryLocations.length).toBeGreaterThan(0);
  });

  test('a too-early S2 (300 ms) falls in refractory tissue: no capture, no reentry, no block', () => {
    const r = simulateArrhythmia(reentryPreset({ couplingInterval: 300 }));
    expect(r.s2.outcome).toBe('no-capture');
    expect(r.reentryDetected).toBe(false);
    expect(r.blockDetected).toBe(false);
  });

  test('a late S2 (500 ms) conducts in all directions: no block, no reentry', () => {
    const r = simulateArrhythmia(reentryPreset({ couplingInterval: 500 }));
    expect(r.s2.outcome).toBe('conducted');
    expect(r.reentryDetected).toBe(false);
    expect(r.blockDetected).toBe(false);
  });

  test('patchy fibrosis without S2: no reentry and no block markers', () => {
    const r = simulateArrhythmia(
      reentryPreset({ s2Amplitude: 0, fibrosisPattern: 'patchy', fibrosisDensity: 0.2, simulationDuration: 600 })
    );
    expect(r.reentryDetected).toBe(false);
    expect(r.blockDetected).toBe(false);
    expect(r.blockLocations).toHaveLength(0);
    expect(r.fibroticFraction).toBeGreaterThan(0.19);
    expect(r.fibroticFraction).toBeLessThan(0.21);
  });

  test('per-beat lists: a cell in the reentry has more than two beats, each with its own APD', () => {
    const r = simulateArrhythmia(reentryPreset());
    const c = 50 * r.cols + 70; // inside the S2 region
    const n = r.beatOffsets[c + 1] - r.beatOffsets[c];
    expect(n).toBeGreaterThanOrEqual(3);
    const firstApd = r.beatApds[r.beatOffsets[c]];
    expect(firstApd).toBeGreaterThan(150);
  });
});

describe('Fibrosis generation', () => {
  test('density is the fibrotic fraction for diffuse, patchy and compact', () => {
    ['diffuse', 'patchy', 'compact'].forEach((pattern) => {
      const f = maskFraction(generateFibrosis(100, 100, pattern, 0.2, 42));
      expect(f).toBeGreaterThan(0.18);
      expect(f).toBeLessThan(0.22);
    });
  });

  test('circular scar is a solid disc at the given centre', () => {
    const m = generateFibrosis(100, 100, 'circular', 0, 1, { row: 30, col: 40, radius: 10 });
    expect(m[30 * 100 + 40]).toBe(1);
    expect(m[30 * 100 + 51]).toBe(0);
    const f = maskFraction(m);
    expect(f).toBeGreaterThan(0.029);
    expect(f).toBeLessThan(0.034);
  });

  test('the same seed gives the same pattern', () => {
    const a = generateFibrosis(50, 50, 'patchy', 0.2, 7);
    const b = generateFibrosis(50, 50, 'patchy', 0.2, 7);
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});
