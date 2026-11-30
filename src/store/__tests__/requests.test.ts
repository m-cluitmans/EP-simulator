/**
 * The Run buttons send exactly what these builders return. These tests check that every
 * student-facing setting reaches the simulation, and that the presets do what they promise.
 */
import cellReducer, { buildCellRequest, updateCellStimulus, updateParameters } from '../slices/cellSlice';
import tissueReducer, {
  buildTissueRequest,
  setObstacle,
  setRepolarizationGradient,
  setTissueSimulationDuration,
  toggleConductionObstacle,
  toggleRepolarizationGradient,
  updateTissueParameters,
  updateTissueStimulus
} from '../slices/tissueSlice';
import arrhythmiaReducer, {
  ArrhythmiaType,
  FibrosisPattern,
  buildArrhythmiaRequest,
  setArrhythmiaGradient,
  setArrhythmiaType,
  setFibrosisPattern,
  setScar,
  updateS1S2Protocol,
  updateTissueParams
} from '../slices/arrhythmiaSlice';
import { MS_CELL_PRESETS, calculateBeats, runCellRequest } from '../../models/MitchellSchaefferModel';
import { runTissueRequest } from '../../models/TissueModel';
import { simulateArrhythmia } from '../../models/ArrhythmiaModel';

const init = { type: '@@INIT' };

jest.setTimeout(120000);

describe('Cell tab request', () => {
  test('the simulation length slider sets the simulated time', () => {
    const state = cellReducer(cellReducer(undefined, init), updateCellStimulus({ timeSpan: 800 }));
    const r = runCellRequest(buildCellRequest(state));
    expect(r.time[r.time.length - 1]).toBeGreaterThan(799);
  });

  test('Reduced Excitability does not fire at a stimulus that fires the Normal Cell', () => {
    let state = cellReducer(undefined, init);
    state = cellReducer(state, updateCellStimulus({ amplitude: 0.08, duration: 1 }));
    expect(calculateBeats(runCellRequest(buildCellRequest(state)))).toHaveLength(1);
    state = cellReducer(state, updateParameters(MS_CELL_PRESETS['Reduced Excitability']));
    expect(calculateBeats(runCellRequest(buildCellRequest(state)))).toHaveLength(0);
  });

  test('S2 settings reach the simulation', () => {
    let state = cellReducer(undefined, init);
    state = cellReducer(state, updateCellStimulus({ s2Enabled: true, s2StartTime: 300, timeSpan: 600 }));
    expect(calculateBeats(runCellRequest(buildCellRequest(state)))).toHaveLength(2);
  });
});

describe('Tissue tab request', () => {
  test('defaults: planar wave, 600 ms', () => {
    const req = buildTissueRequest(tissueReducer(undefined, init));
    expect(req.stimulusType).toBe('planar');
    expect(req.duration).toBe(600);
  });

  test('grid size, duration, obstacle centre and radius reach the simulation', () => {
    let state = tissueReducer(undefined, init);
    state = tissueReducer(state, updateTissueParameters({ rows: 40, cols: 60 }));
    state = tissueReducer(state, setTissueSimulationDuration(100));
    state = tissueReducer(state, toggleConductionObstacle());
    state = tissueReducer(state, setObstacle({ row: 10, col: 45, radius: 4 }));
    const r = runTissueRequest(buildTissueRequest(state));
    expect(r.rows).toBe(40);
    expect(r.cols).toBe(60);
    expect(r.frameTimes[r.frameTimes.length - 1]).toBe(100);
    expect(r.nonConducting[10 * 60 + 45]).toBe(1);
    expect(r.nonConducting[10 * 60 + 40]).toBe(0);
    const count = r.nonConducting.reduce((a, b) => a + b, 0);
    expect(count).toBeGreaterThan(40);  // disc of radius 4: about 50 cells
    expect(count).toBeLessThan(60);
  });

  test('S2 position and gradient reach the simulation', () => {
    let state = tissueReducer(undefined, init);
    state = tissueReducer(state, updateTissueParameters({ rows: 40, cols: 40 }));
    state = tissueReducer(state, updateTissueStimulus({ protocol: 's1s2', s2StartTime: 20, s2Row: 30, s2Col: 30, s2Size: 6 }));
    state = tissueReducer(state, toggleRepolarizationGradient());
    state = tissueReducer(state, setRepolarizationGradient({ left: 50, right: 150 }));
    state = tissueReducer(state, setTissueSimulationDuration(60));
    const req = buildTissueRequest(state);
    expect(req.hasRepolarizationGradient).toBe(true);
    expect(req.tauCloseValues).toEqual({ left: 50, right: 150 });
    const r = runTissueRequest(req);
    // S2 at 20 ms excites its own square before the S1 wave (from the left edge) gets there
    expect(r.activationTimes[30][30]).toBeGreaterThan(19);
    expect(r.activationTimes[30][30]).toBeLessThan(30);
  });
});

describe('Arrhythmia tab request', () => {
  test('the initial Normal type gives S1 only', () => {
    const req = buildArrhythmiaRequest(arrhythmiaReducer(undefined, init));
    expect(req.s2Amplitude).toBe(0);
    expect(req.repolarizationGradient).toBeNull();
  });

  test('choosing Reentry resets earlier changes and gives reentry', () => {
    let state = arrhythmiaReducer(undefined, init);
    state = arrhythmiaReducer(state, updateTissueParams(MS_CELL_PRESETS['Long APD']));
    state = arrhythmiaReducer(state, updateS1S2Protocol({ couplingInterval: 300 }));
    state = arrhythmiaReducer(state, setFibrosisPattern(FibrosisPattern.DIFFUSE));
    state = arrhythmiaReducer(state, setArrhythmiaType(ArrhythmiaType.REENTRY));
    const req = buildArrhythmiaRequest(state);
    expect(req.tau_close).toBe(80);
    expect(req.s2StartTime).toBe(401);
    expect(req.fibrosisPattern).toBe('none');
    expect(req.simulationDuration).toBe(1500);
    const r = simulateArrhythmia({ ...req, simulationDuration: 800 });
    expect(r.blockDetected).toBe(true);
    expect(r.reentryDetected).toBe(true);
  });

  test('Fibrosis type, circular scar and gradient settings reach the request', () => {
    let state = arrhythmiaReducer(undefined, init);
    state = arrhythmiaReducer(state, setArrhythmiaType(ArrhythmiaType.FIBROSIS));
    let req = buildArrhythmiaRequest(state);
    expect(req.fibrosisPattern).toBe('patchy');
    expect(req.fibrosisDensity).toBeCloseTo(0.2);
    expect(req.s2Amplitude).toBeGreaterThan(0);

    state = arrhythmiaReducer(state, setFibrosisPattern(FibrosisPattern.CIRCULAR));
    state = arrhythmiaReducer(state, setScar({ row: 20, col: 70, radius: 8 }));
    state = arrhythmiaReducer(state, setArrhythmiaGradient({ enabled: true, left: 100, right: 60 }));
    req = buildArrhythmiaRequest(state);
    expect(req.fibrosisPattern).toBe('circular');
    expect(req.scar).toEqual({ row: 20, col: 70, radius: 8 });
    expect(req.repolarizationGradient).toEqual({ left: 100, right: 60 });
  });
});
