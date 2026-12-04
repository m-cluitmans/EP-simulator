/**
 * Pseudo-ECG (Advanced mode, item 5 of the plan). Expected values measured first (4 Dec 2026):
 * planar wave from the left at D 2, electrode above the middle of the right edge, 10 cells up.
 */
import reducer, { ArrhythmiaType, buildArrhythmiaRequest, setArrhythmiaType } from '../../store/slices/arrhythmiaSlice';
import { simulateArrhythmia } from '../ArrhythmiaModel';
import { MS_CELL_PRESETS } from '../MitchellSchaefferModel';
import { runTissueRequest, TissueSimulationRequest } from '../TissueModel';
import { reentryCycleLength } from '../wavelength';
import { DEFAULT_ELECTRODE, PseudoEcg, dominantPeriod, ecgExtent, ecgMax, pseudoEcg } from '../pseudoEcg';

const planar = (extra: Partial<TissueSimulationRequest> = {}, cell = {}) =>
  runTissueRequest({ params: { diffusionCoefficient: 2, ...cell }, duration: 600, stimulusType: 'planar', ...extra });
const gradient = (left: number, right: number) => planar({ hasRepolarizationGradient: true, tauCloseValues: { left, right } });

/** The value of largest magnitude between t0 and t1, relative to the trace's maximum. */
function extreme(ecg: PseudoEcg, t0: number, t1: number): number {
  let best = 0;
  ecg.phi.forEach((v, k) => {
    if (ecg.time[k] >= t0 && ecg.time[k] <= t1 && Math.abs(v) > Math.abs(best)) best = v;
  });
  return best / ecgMax(ecg);
}
const QRS: [number, number] = [0, 65];
const T: [number, number] = [80, 400];

describe('pseudo-ECG of a planar wave', () => {
  const normal = planar();
  const ecg = pseudoEcg(normal, DEFAULT_ELECTRODE);

  test('flat before the stimulus and after full repolarization', () => {
    expect(ecg.phi[0]).toBe(0);
    expect(Math.abs(ecg.phi[ecg.phi.length - 1])).toBeLessThan(0.01 * ecgMax(ecg));
  });

  test('QRS positive for a wave towards the electrode, negative for a wave away from it', () => {
    expect(extreme(ecg, ...QRS)).toBeGreaterThan(0.9);
    expect(extreme(pseudoEcg(normal, { row: 50, col: 0, height: 10 }), ...QRS)).toBeLessThan(-0.8);
  });

  test('flat ST segment, then a T wave opposite to the QRS when the APD is the same everywhere', () => {
    expect(Math.abs(extreme(ecg, 70, 100))).toBeLessThan(0.1);
    expect(extreme(ecg, ...T)).toBeLessThan(-0.25);
  });

  test('the T wave turns upright when the cells near the electrode repolarize first', () => {
    expect(extreme(pseudoEcg(gradient(120, 50), DEFAULT_ELECTRODE), ...T)).toBeGreaterThan(0.25);
    expect(extreme(pseudoEcg(gradient(60, 100), DEFAULT_ELECTRODE), ...T)).toBeLessThan(-0.4);
  });

  test('QT: Long APD > Normal > Short APD (345, 225, 155 ms)', () => {
    const qt = (name: string) => {
      const x = ecgExtent(pseudoEcg(planar({}, MS_CELL_PRESETS[name]), DEFAULT_ELECTRODE));
      return x ? x.end - x.onset : NaN;
    };
    expect(qt('Long APD')).toBeCloseTo(345, -1);
    expect(qt('Normal Cell')).toBeCloseTo(225, -1);
    expect(qt('Short APD')).toBeCloseTo(155, -1);
  });
});

test('during the default reentry the dominant period equals the cycle length within 10 %', () => {
  const r = simulateArrhythmia({
    ...buildArrhythmiaRequest(reducer(undefined, setArrhythmiaType(ArrhythmiaType.REENTRY))),
    simulationDuration: 2000
  });
  const cycle = reentryCycleLength(r, r.expectedActivations);
  expect(cycle).not.toBeNull();
  for (const e of [DEFAULT_ELECTRODE, { row: 0, col: 50, height: 10 }, { row: 50, col: 50, height: 10 }]) {
    const period = dominantPeriod(pseudoEcg(r, e), (r.reentry.firstTime as number) + 200);
    expect(Math.abs((period as number) - cycle!.median) / cycle!.median).toBeLessThan(0.1);
  }
});
