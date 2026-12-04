/**
 * Advanced mode, item 3: the isthmus (two scars with a gap) and the wavelength with the ERP.
 * The critical gaps were measured on the 100 x 100 grid (D 0.1, dt 0.05) on 4 Dec 2026.
 */
import {
  generateFibrosis, isthmusEdgeRadius, isthmusPassage, isthmusScars, isthmusTop, simulateArrhythmia,
  ArrhythmiaSimulationParams
} from '../ArrhythmiaModel';
import { DEFAULT_TISSUE_PARAMS } from '../TissueModel';
import { MS_CELL_PRESETS } from '../MitchellSchaefferModel';
import { singleBeatErp } from '../restitution';
import { erpWavelength, wavelengthOf } from '../wavelength';

jest.setTimeout(120000);

function isthmusRun(gap: number, tau_in: number, duration = 700): ArrhythmiaSimulationParams {
  return {
    ...DEFAULT_TISSUE_PARAMS,
    tau_in,
    s1Amplitude: 1, s1Duration: 2, s1StartTime: 1,
    s1Location: { row: 0, col: 0, width: 5, height: 100 },
    s2Amplitude: 0, s2Duration: 2, s2StartTime: 400,
    s2Location: { row: 30, col: 60, width: 20, height: 40 },
    fibrosisPattern: 'isthmus', fibrosisDensity: 0,
    isthmus: { gap, col: 50, radius: isthmusEdgeRadius(100, gap) },
    simulationDuration: duration, saveInterval: 5,
  };
}

describe('isthmus geometry', () => {
  test.each([1, 2, 4, 7, 10])('gap %i: exactly that many open cells in the centre column, scars reach both edges', (gap) => {
    const radius = isthmusEdgeRadius(100, gap);
    const mask = generateFibrosis(100, 100, 'isthmus', 0, 1, undefined, { gap, col: 50, radius });
    const open: number[] = [];
    for (let r = 0; r < 100; r++) if (!mask[r * 100 + 50]) open.push(r);
    expect(open.length).toBe(gap);
    expect(open[0]).toBe(isthmusTop(100, gap));
    expect(open[gap - 1] - open[0]).toBe(gap - 1); // one channel
    const { upper, lower } = isthmusScars(100, { gap, col: 50, radius });
    expect(upper.row - upper.radius).toBeLessThan(0);
    expect(lower.row + lower.radius).toBeGreaterThanOrEqual(100);
  });
});

describe('isthmus conduction (source-sink)', () => {
  test('default excitability (tau_in 0.3): even a 1-cell gap conducts', () => {
    const r = simulateArrhythmia(isthmusRun(1, 0.3, 300));
    const p = isthmusPassage(r, { gap: 1, col: 50, radius: isthmusEdgeRadius(100, 1) });
    expect(p.centre).not.toBeNull();
    expect(p.exit).not.toBeNull();
  });

  test('tau_in 0.8: a 2-cell gap blocks at the exit, a 3-cell gap conducts', () => {
    const blocked = simulateArrhythmia(isthmusRun(2, 0.8));
    const pb = isthmusPassage(blocked, { gap: 2, col: 50, radius: isthmusEdgeRadius(100, 2) });
    expect(pb.centre).not.toBeNull();
    expect(pb.exit).toBeNull();
    const open = simulateArrhythmia(isthmusRun(3, 0.8));
    const po = isthmusPassage(open, { gap: 3, col: 50, radius: isthmusEdgeRadius(100, 3) });
    expect(po.centre).not.toBeNull();
    expect(po.exit).not.toBeNull();
    // The wave slows on its way out: more time for the 5 cells after the gap than for the 5 before
    expect((po.exit as number) - (po.centre as number)).toBeGreaterThan((po.centre as number) - (po.entry as number) + 10);
  });
});

describe('ERP and the wavelength with the ERP', () => {
  test('single-beat ERP of the presets (Cell tab pulse)', () => {
    expect(singleBeatErp(MS_CELL_PRESETS['Normal Cell'])).toBe(200);
    expect(singleBeatErp(MS_CELL_PRESETS['Long APD'])).toBe(324);
    expect(singleBeatErp(MS_CELL_PRESETS['Short APD'])).toBe(124);
  });

  test('CV x ERP; with a gradient the ERP is taken at the middle tau_close', () => {
    const normal = MS_CELL_PRESETS['Normal Cell'];
    const w = erpWavelength(0.3, normal);
    expect(w.erp).toBe(200);
    expect(w.wavelength).toBeCloseTo(wavelengthOf(0.3, 200) as number, 9);
    const g = erpWavelength(0.3, normal, { left: 60, right: 100 });
    expect(g.tauClose).toBe(80);
    expect(g.gradient).toBe(true);
    expect(g.erp).toBe(200);
    expect(erpWavelength(null, normal).wavelength).toBeNull();
  });
});
