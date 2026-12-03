import { apdEstimate, fixedPoints, foldGate, vNullcline, vNullclineGate } from '../msAnalysis';
import { DEFAULT_MS_PARAMS, MS_CELL_PRESETS, applyStimulus, findMinimumStimulus } from '../MitchellSchaefferModel';

const normal = MS_CELL_PRESETS['Normal Cell'];

describe('Mitchell-Schaeffer analysis', () => {
  test('the fold of the v-nullcline is at v = 1/2, h = 4 tau_in / tau_out', () => {
    expect(foldGate(normal)).toBeCloseTo(0.2, 10);
    expect(vNullclineGate(normal, 0.5)).toBeCloseTo(0.2, 10);
    const pts = vNullcline(normal);
    const min = pts.reduce((a, b) => (b.h < a.h ? b : a));
    expect(min.v).toBeCloseTo(0.5, 2);
    expect(Math.max(...pts.map((q) => q.h))).toBeLessThanOrEqual(1 + 1e-9);
  });

  test('fixed points exist only above the fold', () => {
    expect(fixedPoints(normal, 0.19)).toBeNull();
    const fp = fixedPoints(normal, 1)!;
    expect(fp.threshold).toBeCloseTo(0.0528, 3);
    expect(fp.plateau).toBeCloseTo(0.9472, 3);
  });

  test('the threshold at rest predicts the smallest 1 ms stimulus that fires', () => {
    for (const tau_in of [0.3, 0.6]) {
      const p = { ...normal, tau_in };
      const th = fixedPoints(p, 1)!.threshold;
      const minStim = findMinimumStimulus(p);
      expect(Math.abs(minStim - th) / th).toBeLessThan(0.08);
    }
  });

  test('h reaches the fold about one APD estimate after the upstroke', () => {
    const r = applyStimulus(DEFAULT_MS_PARAMS, 1, 1, 5, 300);
    const est = apdEstimate(normal)!;
    expect(est).toBeCloseTo(128.8, 1);
    const k = r.h.findIndex((h, i) => r.time[i] > 10 && h <= foldGate(normal));
    expect(Math.abs(r.time[k] - 5 - est)).toBeLessThan(3);
  });

  test('no APD estimate when the fold is above h = 1', () => {
    expect(apdEstimate({ ...normal, tau_in: 2 })).toBeNull();
  });
});
