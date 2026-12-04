/**
 * Advanced mode (MSB1007): off by default, and then the app is exactly the basic app the
 * bachelor class uses; the header switch adds the extra tools; links can carry it.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import App from './App';
import { store } from './store';
import { setAdvanced } from './store/slices/uiSlice';
import { buildCellRequest, updateCellStimulus } from './store/slices/cellSlice';
import { resetTissueState } from './store/slices/tissueSlice';
import { decodeShareHash, defaultSettings, encodeShareHash } from './utils/shareLink';
import { s1Starts } from './models/MitchellSchaefferModel';
import {
  ArrhythmiaType, FibrosisPattern, INTERVENTION_KINDS, buildArrhythmiaRequest, setArrhythmiaType, setIntervention, setIsthmus
} from './store/slices/arrhythmiaSlice';
import { isthmusEdgeRadius } from './models/ArrhythmiaModel';

jest.setTimeout(120000);

jest.mock('./hooks/createSimulationWorker', () => ({ createSimulationWorker: () => null }));

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
});

afterEach(() => {
  act(() => {
    store.dispatch(setAdvanced(false));
  });
});

const nav = () => screen.getByRole('navigation');
const ADVANCED_TEXTS = [/Pace with a train of S1 pulses/, /Run sweep/, /DI before/];

test('basic mode (the default): no advanced controls in the Cell and Model tabs', () => {
  expect(store.getState().ui.advanced).toBe(false);
  render(<App />);
  fireEvent.click(within(nav()).getByText('Cell'));
  ADVANCED_TEXTS.forEach((t) => expect(screen.queryByText(t)).toBeNull());
  fireEvent.click(within(nav()).getByText('Model'));
  expect(screen.queryByText(/Advanced: the model in context/)).toBeNull();
  expect(screen.getByRole('switch', { name: 'Advanced mode' })).toHaveAttribute('aria-checked', 'false');
});

test('the header switch adds the pacing train, the restitution tool and the Model sections', () => {
  render(<App />);
  fireEvent.click(screen.getByRole('switch', { name: 'Advanced mode' }));
  expect(store.getState().ui.advanced).toBe(true);
  fireEvent.click(within(nav()).getByText('Cell'));
  expect(screen.getByText(/Pace with a train of S1 pulses/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Run sweep/ })).toBeInTheDocument();
  fireEvent.click(within(nav()).getByText('Model'));
  expect(screen.getByText(/Advanced: the model in context/)).toBeInTheDocument();
  expect(screen.getByText('The gate as a two-state channel')).toBeInTheDocument();
  expect(screen.getByText('From this app to openCARP')).toBeInTheDocument();
});

test('the train is used only in Advanced mode', () => {
  act(() => {
    store.dispatch(updateCellStimulus({ trainEnabled: true, trainBcl: 300, trainBeats: 5 }));
  });
  const basic = buildCellRequest(store.getState().cell, false);
  expect(basic.stimulusFn?.train).toBeUndefined();
  expect(basic.timeSpan).toBe(store.getState().cell.stimulus.timeSpan);
  const adv = buildCellRequest(store.getState().cell, true);
  expect(adv.stimulusFn?.train).toEqual({ bcl: 300, beats: 5 });
  expect(s1Starts(adv)).toEqual([5, 305, 605, 905, 1205]);
  expect(adv.timeSpan).toBeGreaterThanOrEqual(5 + 5 * 300);
  act(() => {
    store.dispatch(updateCellStimulus({ trainEnabled: false, trainBcl: 400, trainBeats: 10 }));
  });
});

test('links: basic links carry no Advanced flag, advanced ones do, and #adv switches it on', () => {
  const settings = defaultSettings('cell');
  const basicHash = encodeShareHash({ tab: 'cell', settings });
  expect(decodeShareHash(basicHash).payload?.advanced).toBeUndefined();
  const trainSettings = { ...settings, stimulus: { ...settings.stimulus, trainEnabled: true, trainBcl: 250, trainBeats: 12 } };
  const advHash = encodeShareHash({ tab: 'cell', settings: trainSettings, advanced: true });
  const back = decodeShareHash(advHash).payload;
  expect(back?.advanced).toBe(true);
  expect(back?.tab === 'cell' && back.settings.stimulus.trainBcl).toBe(250);
  expect(back?.tab === 'cell' && back.settings.stimulus.trainBeats).toBe(12);

  window.history.replaceState(null, '', '/' + advHash);
  render(<App />);
  expect(store.getState().ui.advanced).toBe(true);
  expect(screen.getByText(/Pace with a train of S1 pulses/)).toBeInTheDocument();
});

test('#model-adv opens the Model tab in Advanced mode', () => {
  window.history.replaceState(null, '', '/#model-adv');
  render(<App />);
  expect(store.getState().ui.advanced).toBe(true);
  expect(screen.getByText(/Advanced: the model in context/)).toBeInTheDocument();
  expect(window.location.hash).toBe('');
});

test('the restitution tool runs a sweep in the page: ERP 200 ms for the Normal Cell at BCL 400', async () => {
  render(<App />);
  fireEvent.click(screen.getByRole('switch', { name: 'Advanced mode' }));
  fireEvent.click(within(nav()).getByText('Cell'));
  fireEvent.click(screen.getByRole('button', { name: /Run sweep/ }));
  expect(await screen.findByText('200 ms', {}, { timeout: 60000 })).toBeInTheDocument();
  expect(screen.getByText(/ERP at this BCL/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument();
  expect(screen.getByText('stays below 1')).toBeInTheDocument();
  // With the stimulus responses the curve is steeper than 1
  fireEvent.click(screen.getByLabelText(/Include the stimulus responses/));
  expect(screen.getByText(/^DI 4\d ms$/)).toBeInTheDocument();
});

describe('Advanced mode, Arrhythmia tab: the isthmus', () => {
  test('the Isthmus type and pattern appear only in Advanced mode', () => {
    render(<App />);
    fireEvent.click(within(nav()).getByText('Arrhythmia'));
    expect(screen.queryByText('Isthmus (Advanced)')).toBeNull();
    expect(screen.queryByText('Two scars, isthmus')).toBeNull();
    act(() => {
      store.dispatch(setAdvanced(true));
    });
    fireEvent.click(screen.getByText('Isthmus (Advanced)'));
    const s = store.getState().arrhythmia;
    expect(s.selectedArrhythmiaType).toBe(ArrhythmiaType.ISTHMUS);
    expect(s.tissueParams.tau_in).toBe(0.8);
    expect(s.fibrosisPattern).toBe(FibrosisPattern.ISTHMUS);
    expect(screen.getByText('Two scars, isthmus')).toBeInTheDocument();
    const req = buildArrhythmiaRequest(s);
    expect(req.isthmus).toEqual({ gap: 4, col: 50, radius: 24 });
    expect(req.s2Amplitude).toBe(0);
    // Narrowing the gap keeps the scars at the edges
    act(() => {
      store.dispatch(setIsthmus({ gap: 2 }));
    });
    expect(store.getState().arrhythmia.isthmus.radius).toBe(isthmusEdgeRadius(100, 2));
    act(() => {
      store.dispatch(setArrhythmiaType(ArrhythmiaType.REENTRY));
    });
  });

  test('links carry the isthmus', () => {
    const settings = defaultSettings('arrhythmia');
    const withIsthmus = {
      ...settings,
      selectedArrhythmiaType: ArrhythmiaType.ISTHMUS,
      fibrosisPattern: FibrosisPattern.ISTHMUS,
      isthmus: { gap: 3, col: 40, radius: 30, toEdges: false },
    };
    const back = decodeShareHash(encodeShareHash({ tab: 'arrhythmia', settings: withIsthmus, advanced: true })).payload;
    expect(back?.tab === 'arrhythmia' && back.settings.isthmus).toEqual({ gap: 3, col: 40, radius: 30, toEdges: false });
    expect(back?.tab === 'arrhythmia' && back.settings.fibrosisPattern).toBe(FibrosisPattern.ISTHMUS);
  });
});

describe('Advanced mode, Arrhythmia tab: interventions', () => {
  afterEach(() => {
    act(() => {
      store.dispatch(setArrhythmiaType(ArrhythmiaType.REENTRY));
    });
  });

  test('the panel appears only in Advanced mode; Add enables a slot', () => {
    render(<App />);
    fireEvent.click(within(nav()).getByText('Arrhythmia'));
    expect(screen.queryByLabelText('Interventions')).toBeNull();
    act(() => {
      store.dispatch(setAdvanced(true));
    });
    const panel = screen.getByLabelText('Interventions');
    fireEvent.click(within(panel).getByText('+ Add an intervention'));
    expect(store.getState().arrhythmia.interventions[0].enabled).toBe(true);
    expect(within(panel).getByTestId('intervention-0')).toBeInTheDocument();
    // A partial shock adds a map tool to draw its area
    fireEvent.click(within(panel).getByLabelText(/Shock all cells/));
    expect(screen.getByRole('button', { name: 'Draw area ⚡1' })).toBeInTheDocument();
  });

  test('requests carry interventions only in Advanced mode', () => {
    act(() => {
      store.dispatch(setArrhythmiaType(ArrhythmiaType.REENTRY));
      store.dispatch(setIntervention({ index: 1, update: { enabled: true, kind: 'tau_close', time: 650 } }));
    });
    const s = store.getState().arrhythmia;
    // A new kind starts at its own starting value
    expect(s.interventions[1].value).toBe(INTERVENTION_KINDS.tau_close.start);
    expect(buildArrhythmiaRequest(s)).not.toHaveProperty('interventions');
    expect(buildArrhythmiaRequest(s, true).interventions).toEqual([
      { time: 650, kind: 'tau_close', value: 250, duration: 2, region: null },
    ]);
    // Nothing enabled: the advanced request equals the basic one
    act(() => {
      store.dispatch(setArrhythmiaType(ArrhythmiaType.REENTRY));
    });
    const t = store.getState().arrhythmia;
    expect(buildArrhythmiaRequest(t, true)).toEqual(buildArrhythmiaRequest(t));
  });

  test('links carry the interventions', () => {
    const settings = defaultSettings('arrhythmia');
    const interventions = settings.interventions.map((iv) => ({ ...iv, region: { ...iv.region } }));
    interventions[0] = { ...interventions[0], enabled: true, time: 800, everywhere: false, region: { row: 0, col: 0, width: 90, height: 100 } };
    interventions[2] = { ...interventions[2], enabled: true, kind: 'tau_in', value: 0.6, time: 600 };
    const back = decodeShareHash(encodeShareHash({ tab: 'arrhythmia', settings: { ...settings, interventions }, advanced: true }));
    expect(back.adjusted).toEqual([]);
    expect(back.payload?.tab === 'arrhythmia' && back.payload.settings.interventions).toEqual(interventions);
  });
});

describe('Advanced mode: pseudo-ECG', () => {
  test('Tissue tab: electrode tool and trace only in Advanced mode; QT and the D hint', async () => {
    render(<App />);
    fireEvent.click(within(nav()).getByText('Tissue'));
    expect(screen.queryByRole('button', { name: 'Place electrode' })).toBeNull();
    act(() => {
      store.dispatch(setAdvanced(true));
    });
    expect(screen.getByRole('button', { name: 'Place electrode' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Run Simulation' })[0]);
    const panel = await screen.findByTestId('pseudo-ecg', {}, { timeout: 90000 });
    expect(within(panel).getByTestId('ecg-qt').textContent).toMatch(/\d+ ms/);
    fireEvent.click(within(panel).getByRole('button', { name: 'set D to 2' }));
    expect(store.getState().tissue.params.diffusionCoefficient).toBe(2);
    act(() => {
      store.dispatch(setAdvanced(false));
    });
    expect(screen.queryByTestId('pseudo-ecg')).toBeNull();
    act(() => {
      store.dispatch(resetTissueState());
    });
  });

  test('links carry the electrode', () => {
    const t = defaultSettings('tissue');
    const back = decodeShareHash(encodeShareHash({ tab: 'tissue', settings: { ...t, electrode: { row: 10, col: 0, height: 25 } }, advanced: true }));
    expect(back.payload?.tab === 'tissue' && back.payload.settings.electrode).toEqual({ row: 10, col: 0, height: 25 });
    const a = defaultSettings('arrhythmia');
    const back2 = decodeShareHash(encodeShareHash({ tab: 'arrhythmia', settings: { ...a, electrode: { row: 0, col: 50, height: 5 } } }));
    expect(back2.payload?.tab === 'arrhythmia' && back2.payload.settings.electrode).toEqual({ row: 0, col: 50, height: 5 });
  });
});
