import { ArrhythmiaSimulationParams, analyzeReentry, analyzeS2, generateFibrosis, simulateArrhythmia } from '../ArrhythmiaModel';
import { DEFAULT_TISSUE_PARAMS, TissueSimulationResults, maskFraction } from '../TissueModel';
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
    expect(r.expectedActivations).toBe(2);
  });

  test('a too-early S2 (300 ms) falls in refractory tissue: no capture, no reentry, no block', () => {
    const r = simulateArrhythmia(reentryPreset({ couplingInterval: 300 }));
    expect(r.s2.outcome).toBe('no-capture');
    expect(r.reentryDetected).toBe(false);
    expect(r.blockDetected).toBe(false);
    // An S2 that did not capture explains no activation
    expect(r.expectedActivations).toBe(1);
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

/**
 * A small synthetic result: every conducting cell has the given activation times
 * (APD 150 ms each), and no stimulus near any cell after t = 10 ms.
 */
function syntheticResults(rows: number, cols: number, acts: (c: number) => number[], blocked: (c: number) => boolean = () => false): TissueSimulationResults {
  const n = rows * cols;
  const offsets = new Int32Array(n + 1);
  const activations: number[] = [];
  const nonConducting = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (blocked(c)) nonConducting[c] = 1;
    const list = nonConducting[c] ? [] : acts(c);
    activations.push(...list);
    offsets[c + 1] = offsets[c] + list.length;
  }
  const near = new Uint8Array(n);
  for (let c = 0; c < n; c += cols) near[c] = 1; // S1 along the left edge
  return {
    rows, cols, dt: 0.05, saveInterval: 5,
    frames: new Float32Array(0), frameTimes: [], snapshots: [],
    activationTimes: [], apd: [],
    nonConducting,
    stimuli: [{ startTime: 1, endTime: 3, near }],
    beatOffsets: offsets,
    beatActivations: Float32Array.from(activations),
    beatApds: new Float32Array(activations.length).fill(150)
  };
}

describe('Arrhythmia analysis details', () => {
  test('reentry after an S2 that did not capture is found when one activation per cell is expected', () => {
    // S1 at ~10 ms, then every cell activates again at ~400 ms with no stimulus: reentry after S1 alone
    const r = syntheticResults(20, 20, (c) => [10 + (c % 20), 400 + (c % 20)]);
    expect(analyzeReentry(r, 1, 800).detected).toBe(true);
    // With two expected activations (as if S2 had captured) the same data would hide it
    expect(analyzeReentry(r, 2, 800).detected).toBe(false);
  });

  test("S2 given but no side can be judged: outcome 'undetermined', not 'none'", () => {
    // Everything around the S2 region (rows 5-14, cols 5-14) is non-conducting
    const inS2 = (c: number) => Math.floor(c / 20) >= 5 && Math.floor(c / 20) < 15 && c % 20 >= 5 && c % 20 < 15;
    const r = syntheticResults(20, 20, () => [10], (c) => !inS2(c));
    const a = analyzeS2(r, { row: 5, col: 5, width: 10, height: 10 }, 300, true);
    expect(a.outcome).toBe('undetermined');
    expect(analyzeS2(r, { row: 5, col: 5, width: 10, height: 10 }, 300, false).outcome).toBe('none');
  });
});

describe('Arrhythmia: slow conduction and fibrosis defaults', () => {
  test('tau_in 0.6 (reduced excitability): an S2 that does not propagate is not reported as reentry', () => {
    const r = simulateArrhythmia(reentryPreset({ tau_in: 0.6, couplingInterval: 515, simulationDuration: 1500 }));
    expect(r.s2.outcome).toBe('no-capture');
    expect(r.reentryDetected).toBe(false);
  });

  test('tau_in 0.6 (reduced excitability): S2 at 540 ms gives unidirectional block and reentry', () => {
    const r = simulateArrhythmia(reentryPreset({ tau_in: 0.6, couplingInterval: 540, simulationDuration: 1500 }));
    expect(r.s2.outcome).toBe('unidirectional-block');
    expect(r.reentryDetected).toBe(true);
  });
});
