import {
  DEFAULT_TISSUE_PARAMS,
  MAX_DIFFUSION,
  TISSUE_DT,
  conductionVelocity,
  getCellBeats,
  rectCells,
  resolveTissueParams,
  runTissue,
  runTissueRequest,
  simdKernelAvailable,
  markDisc,
  centredSquareCells
} from '../TissueModel';
import { MS_CELL_PRESETS } from '../MitchellSchaefferModel';

/** Planar wave on a thin strip; returns CV (cells/ms) between columns 20 and 70. */
function stripCV(extra: Record<string, number> = {}, dtOverride?: number): number | null {
  const params = resolveTissueParams({ rows: 3, cols: 80, ...extra });
  const r = runTissue({
    params,
    duration: 450,
    stimuli: [{ startTime: 1, duration: 1, amplitude: 1, cells: rectCells(3, 80, 0, 0, 5, 3) }],
    saveInterval: 50,
    dtOverride
  });
  return conductionVelocity(r, 1, 20, 70);
}

describe('Tissue conduction', () => {
  test('conduction velocity at the default D = 0.1 is about 0.3 cells/ms', () => {
    const cv = stripCV() as number;
    expect(cv).toBeGreaterThan(0.25);
    expect(cv).toBeLessThan(0.35);
  });

  test('Reduced Excitability still conducts in tissue, but more slowly than Normal', () => {
    const normal = stripCV() as number;
    const reduced = stripCV({ tau_in: MS_CELL_PRESETS['Reduced Excitability'].tau_in });
    expect(reduced).not.toBeNull();
    expect(reduced as number).toBeLessThan(normal * 0.7);
  });

  test(`forward Euler is stable and accurate up to D = ${MAX_DIFFUSION} at dt = ${TISSUE_DT}`, () => {
    const coarse = stripCV({ diffusionCoefficient: MAX_DIFFUSION }) as number;
    const fine = stripCV({ diffusionCoefficient: MAX_DIFFUSION }, 0.01) as number;
    expect(coarse).not.toBeNull();
    expect(Math.abs(coarse - fine) / fine).toBeLessThan(0.03);
  });

  test('the default planar stimulus (current 1.0 for 1 ms) activates every cell', () => {
    const r = runTissueRequest({ params: { rows: 20, cols: 40 }, duration: 200, stimulusType: 'planar' });
    const all = r.activationTimes.flat();
    expect(all.every((t) => t > 0)).toBe(true);
  });

  test('a focal S2 (10 x 10, current 1.0 for 1 ms) excites resting tissue and gives per-beat data', () => {
    const r = runTissueRequest({
      params: { rows: 30, cols: 30 },
      duration: 500,
      stimulusType: 's1s2',
      stimulusParams: { s1StartTime: 1, s2StartTime: 350, s2Row: 15, s2Col: 20, s2Size: 10 }
    });
    const beats = getCellBeats(r, 15, 20);
    expect(beats).toHaveLength(2);
    expect(beats[1].activation).toBeGreaterThan(350);
    expect(beats[0].apd as number).toBeGreaterThan(100);
    // The S2 wave reaches the far corner too
    expect(getCellBeats(r, 0, 0)).toHaveLength(2);
  });

  test('an obstacle is no-flux: it never activates and the wave closes behind it', () => {
    const r = runTissueRequest({
      params: { rows: 40, cols: 60 },
      duration: 400,
      stimulusType: 'planar',
      hasObstacle: true,
      obstacleCenter: { row: 20, col: 25 },
      obstacleRadius: 8
    });
    expect(r.activationTimes[20][25]).toBe(-1);
    expect(r.nonConducting[20 * 60 + 25]).toBe(1);
    // Cells right next to the obstacle activate (no current sink)
    expect(r.activationTimes[20][16]).toBeGreaterThan(0);
    expect(r.activationTimes[20][34]).toBeGreaterThan(0);
    // and the far edge activates
    expect(r.activationTimes[20][59]).toBeGreaterThan(0);
  });

  test('frames are Float32Array voltage only, every 5 ms', () => {
    const r = runTissueRequest({ params: { rows: 10, cols: 10 }, duration: 100, stimulusType: 'planar' });
    expect(r.frames).toBeInstanceOf(Float32Array);
    expect(r.frameTimes[1] - r.frameTimes[0]).toBeCloseTo(5, 6);
    expect(r.frames.length).toBe(r.frameTimes.length * 100);
    expect(r.snapshots[3].v[2][4]).toBe(r.frames[3 * 100 + 2 * 10 + 4]);
  });

  test('2000 ms on the default 100 x 100 grid stores well under 50 MB of frames', () => {
    const { rows, cols } = DEFAULT_TISSUE_PARAMS;
    const frames = Math.floor(2000 / 5) + 1;
    expect((frames * rows * cols * 4) / 1e6).toBeLessThan(20);
  });
});

describe('Solver kernels', () => {
  test('the WebAssembly SIMD kernel is available here (so the next test compares two kernels)', () => {
    expect(simdKernelAvailable()).toBe(true);
  });

  test('SIMD and JavaScript kernels give bit-for-bit the same results', () => {
    // Odd column count (scalar tail), an obstacle (irregular cells), a gradient and two stimuli
    const rows = 31;
    const cols = 45;
    const nonConducting = new Uint8Array(rows * cols);
    markDisc(nonConducting, rows, cols, 15, 22, 5);
    const config = {
      params: resolveTissueParams({ rows, cols, diffusionCoefficient: 0.3 }),
      duration: 600,
      stimuli: [
        { startTime: 1, duration: 1, amplitude: 1, cells: rectCells(rows, cols, 0, 0, 3, rows) },
        { startTime: 330, duration: 2, amplitude: 1, cells: centredSquareCells(rows, cols, 8, 35, 6) }
      ],
      nonConducting,
      tauCloseGradient: { left: 60, right: 100 },
      saveInterval: 5
    };
    const a = runTissue({ ...config, useSimd: true });
    const b = runTissue({ ...config, useSimd: false });
    expect(Buffer.from(a.frames.buffer).equals(Buffer.from(b.frames.buffer))).toBe(true);
    expect(Array.from(a.beatOffsets)).toEqual(Array.from(b.beatOffsets));
    expect(Array.from(a.beatActivations)).toEqual(Array.from(b.beatActivations));
    expect(Array.from(a.beatApds)).toEqual(Array.from(b.beatApds));
    expect(a.beatActivations.length).toBeGreaterThan(rows * cols);
  });
});
