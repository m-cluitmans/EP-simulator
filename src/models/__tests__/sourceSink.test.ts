/**
 * Advanced mode, goal 5: the too-small S2 (source-sink) as a tutorial task in the Tissue tab.
 * Measured on the 100 x 100 grid (dt 0.05) on 14 Dec 2026, with the Tissue tab's default S2
 * (amplitude 1, 1 ms) given at 700 ms, after S1 has passed and the tissue has recovered.
 */
import { runTissueRequest, cellTrace } from '../TissueModel';

jest.setTimeout(120000);

/** Highest v at a cell from time t0 on. */
function peakFrom(r: ReturnType<typeof runTissueRequest>, row: number, col: number, t0: number): number {
  const tr = cellTrace(r, row, col);
  let m = 0;
  tr.time.forEach((t, i) => { if (t >= t0 && tr.v[i] > m) m = tr.v[i]; });
  return m;
}

function s2Run(size: number, D: number, tau_in = 0.3) {
  const r = runTissueRequest({
    params: { tau_in, diffusionCoefficient: D },
    duration: 1000,
    stimulusType: 's1s2',
    stimulusParams: { s1Amplitude: 1, s1Duration: 1, s1StartTime: 1, s2StartTime: 700, s2Duration: 1, s2Amplitude: 1, s2Row: 50, s2Col: 75, s2Size: size },
  });
  return { centre: peakFrom(r, 50, 75, 700), far: peakFrom(r, 50, 50, 701) };
}

describe('source-sink: the smallest S2 that starts a wave', () => {
  test('D 2: a 2-cell S2 fails (its own cells barely depolarize), a 3-cell S2 propagates', () => {
    const small = s2Run(2, 2);
    expect(small.centre).toBeLessThan(0.15);
    expect(small.far).toBeLessThan(0.1);
    const big = s2Run(3, 2);
    expect(big.far).toBeGreaterThan(0.8);
  });

  test('D 2, tau_in 0.5: lower excitability needs a bigger S2 (3 fails, 4 propagates)', () => {
    expect(s2Run(3, 2, 0.5).far).toBeLessThan(0.1);
    expect(s2Run(4, 2, 0.5).far).toBeGreaterThan(0.8);
  });

  test('D 0.1 (the default): even the smallest S2 the slider allows propagates', () => {
    expect(s2Run(2, 0.1).far).toBeGreaterThan(0.8);
  });
});
