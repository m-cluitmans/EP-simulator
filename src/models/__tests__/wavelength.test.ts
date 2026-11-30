import { measureWave, reentryCycleLength, wavelengthOf } from '../wavelength';
import { TissueSimulationResults, runTissueRequest } from '../TissueModel';
import { simulateArrhythmia } from '../ArrhythmiaModel';
import { DEFAULT_TISSUE_PARAMS } from '../TissueModel';
import { initialS1S2Protocol, DEFAULT_COUPLING_INTERVAL } from '../../store/slices/arrhythmiaSlice';

jest.setTimeout(120000);

/**
 * A small fake result: a planar wave crossing `cols` columns at `cv` cells/ms,
 * every cell with first-beat APD `apd`, plus extra beats per cell from `extra`.
 */
function fakeResults(rows: number, cols: number, cv: number, apd: number, extra: (c: number) => number[] = () => []): TissueSimulationResults {
  const n = rows * cols;
  const activationTimes: number[][] = [];
  const apdGrid: number[][] = [];
  const offsets = new Int32Array(n + 1);
  const acts: number[] = [];
  const apds: number[] = [];
  for (let r = 0; r < rows; r++) {
    activationTimes.push([]);
    apdGrid.push([]);
    for (let c = 0; c < cols; c++) {
      const t = 10 + c / cv;
      activationTimes[r].push(t);
      apdGrid[r].push(apd);
      const cell = r * cols + c;
      offsets[cell] = acts.length;
      acts.push(t);
      apds.push(apd);
      extra(cell).forEach((tt) => {
        acts.push(tt);
        apds.push(apd * 0.8);
      });
    }
  }
  offsets[n] = acts.length;
  return {
    rows,
    cols,
    dt: 0.05,
    saveInterval: 5,
    frames: new Float32Array(0),
    frameTimes: [],
    snapshots: [],
    activationTimes,
    apd: apdGrid,
    nonConducting: new Uint8Array(n),
    stimuli: [],
    beatOffsets: offsets,
    beatActivations: Float32Array.from(acts),
    beatApds: Float32Array.from(apds)
  };
}

describe('wavelength helper', () => {
  test('wavelength = CV x APD, null when either is missing', () => {
    expect(wavelengthOf(0.3, 160)).toBeCloseTo(48, 6);
    expect(wavelengthOf(null, 160)).toBeNull();
    expect(wavelengthOf(0.3, null)).toBeNull();
    expect(wavelengthOf(0, 160)).toBeNull();
  });

  test('measureWave reads CV (columns 20 % to 80 %), mean APD and their product', () => {
    const w = measureWave(fakeResults(4, 50, 0.25, 120));
    expect(w.colA).toBe(10);
    expect(w.colB).toBe(40);
    expect(w.cv).toBeCloseTo(0.25, 4);
    expect(w.cvRows).toBe(4);
    expect(w.meanApd).toBeCloseTo(120, 6);
    expect(w.wavelength).toBeCloseTo(30, 3);
  });

  test('measureWave ignores activations at or after the limit (only the S1 wave counts)', () => {
    // The wave reaches column 40 at 10 + 160 = 170 ms; a limit of 100 ms excludes it
    const w = measureWave(fakeResults(4, 50, 0.25, 120), 100);
    expect(w.cv).toBeNull();
    expect(w.wavelength).toBeNull();
    // Only the cells activated before 100 ms count for the APD
    expect(w.apdCount).toBe(4 * 23);
  });

  test('measureWave skips fibrotic rows instead of failing', () => {
    const r = fakeResults(5, 50, 0.2, 100);
    r.activationTimes[2][10] = -1; // a non-conducting probe cell
    const w = measureWave(r);
    expect(w.cvRows).toBe(4);
    expect(w.cv).toBeCloseTo(0.2, 4);
  });

  test('reentry cycle length: median interval between reentrant beats', () => {
    // Every cell: S1 + S2 (expected 2), then reentrant beats every 150 ms (cell 0 at 170 ms once)
    const r = fakeResults(3, 10, 0.5, 100, (c) => (c === 0 ? [300, 500, 670] : [300, 500, 650, 800, 950]));
    const cl = reentryCycleLength(r, 2);
    expect(cl).not.toBeNull();
    expect(cl!.median).toBeCloseTo(150, 6);
    expect(cl!.cells).toBe(30);
  });

  test('reentry cycle length is null without two reentrant beats in a cell', () => {
    const r = fakeResults(3, 10, 0.5, 100, () => [300, 500]);
    expect(reentryCycleLength(r, 2)).toBeNull();
  });
});

describe('wavelength in real runs', () => {
  test('Tissue tab default planar wave: CV about 0.3 cells/ms, APD about 165 ms, wavelength about 49 cells', () => {
    const r = runTissueRequest({ params: { rows: 6 }, duration: 600, stimulusType: 'planar' });
    const w = measureWave(r);
    expect(w.cv as number).toBeGreaterThan(0.28);
    expect(w.cv as number).toBeLessThan(0.32);
    expect(w.meanApd as number).toBeGreaterThan(155);
    expect(w.meanApd as number).toBeLessThan(175);
    expect(w.wavelength as number).toBeGreaterThan(44);
    expect(w.wavelength as number).toBeLessThan(54);
  });

  test('default Reentry preset: S1 wavelength about 49 cells and a cycle length of about 170 ms', () => {
    const p = initialS1S2Protocol;
    const s2Start = 1 + DEFAULT_COUPLING_INTERVAL;
    const r = simulateArrhythmia({
      ...DEFAULT_TISSUE_PARAMS,
      s1Amplitude: p.s1Amplitude,
      s1Duration: p.s1Duration,
      s1StartTime: 1,
      s1Location: p.s1Location,
      s2Amplitude: p.s2Amplitude,
      s2Duration: p.s2Duration,
      s2StartTime: s2Start,
      s2Location: p.s2Location,
      fibrosisPattern: 'none',
      fibrosisDensity: 0,
      fibrosisSeed: 12345,
      simulationDuration: 1500,
      saveInterval: 5
    });
    expect(r.reentryDetected).toBe(true);
    const w = measureWave(r, s2Start);
    expect(w.wavelength as number).toBeGreaterThan(44);
    expect(w.wavelength as number).toBeLessThan(54);
    const cl = reentryCycleLength(r, r.expectedActivations);
    expect(cl).not.toBeNull();
    expect(cl!.median).toBeGreaterThan(150);
    expect(cl!.median).toBeLessThan(190);
  });
});
