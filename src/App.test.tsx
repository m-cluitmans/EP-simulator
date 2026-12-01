/**
 * Smoke test of the three tabs as a student uses them: every tab renders, and the Run buttons
 * produce results (jsdom has no Web Worker, so the simulations run on the main thread here).
 */
import React from 'react';
import { act, render, screen, fireEvent, within } from '@testing-library/react';
import App from './App';
import { store } from './store';
import { setArrhythmiaDuration } from './store/slices/arrhythmiaSlice';
import { setTissueSimulationDuration } from './store/slices/tissueSlice';

jest.setTimeout(180000);

// No Web Worker in jsdom (and its module uses import.meta): run on the main thread
jest.mock('./hooks/createSimulationWorker', () => ({ createSimulationWorker: () => null }));

// jsdom has no canvas; the drawing code skips when getContext returns null
beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
});

const nav = () => screen.getByRole('navigation');

test('Cell tab: presets, labels and a run with per-beat measurements', async () => {
  render(<App />);
  fireEvent.click(within(nav()).getByText('Cell'));

  ['Normal Cell', 'Long APD', 'Short APD'].forEach((name) => {
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });
  expect(screen.queryByText(/Slow Conduction/)).toBeNull();
  expect(screen.queryByText(/Reduced Excitability/)).toBeNull();
  expect(screen.getByText(/Gate switching voltage \(v_gate\)/)).toBeInTheDocument();
  expect(screen.queryByText(/Threshold/)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Short APD' }));
  fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
  await screen.findByText('Action potential measurements');
  // Short APD: about 94 ms
  expect(screen.getByText(/^9\d\.\d ms$/)).toBeInTheDocument();
});

test('Tissue tab: default run (600 ms planar wave) gives activation and conduction velocity', async () => {
  render(<App />);
  fireEvent.click(within(nav()).getByText('Tissue'));
  expect(screen.getByText(/Simulation duration: 600 ms/)).toBeInTheDocument();
  expect(screen.getByText(/Diffusion coefficient D: 0.10/)).toBeInTheDocument();

  // Keep the main-thread run short in the test
  act(() => { store.dispatch(setTissueSimulationDuration(400)); });
  fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
  await screen.findByText('Propagation measurements', {}, { timeout: 60000 });
  expect(screen.getByText(/cells\/ms$/)).toBeInTheDocument();

  fireEvent.click(screen.getByText('S1-S2 protocol'));
  expect(screen.getByText(/S2 centre row/)).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Circular non-conducting obstacle'));
  expect(screen.getByText(/Obstacle radius: 10 cells/)).toBeInTheDocument();
});

test('Arrhythmia tab: one coupling-interval control, circular scar label, a run with result flags', async () => {
  render(<App />);
  fireEvent.click(within(nav()).getByText('Arrhythmia'));

  fireEvent.click(screen.getByText('Reentry'));
  expect(screen.getAllByText(/coupling interval/i).filter((el) => el.tagName === 'LABEL')).toHaveLength(1);
  expect(screen.getByText(/S1-S2 coupling interval: 400 ms/)).toBeInTheDocument();
  expect(screen.queryByText(/S1 Count/i)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Circular scar' }));
  expect(screen.getByText(/Scar radius: 12 cells/)).toBeInTheDocument();

  // Normal propagation, short run
  fireEvent.click(screen.getByText('Normal Propagation'));
  act(() => { store.dispatch(setArrhythmiaDuration(500)); });
  fireEvent.click(screen.getByRole('button', { name: 'Run Simulation' }));
  await screen.findByText('What happened', {}, { timeout: 120000 });
  expect(screen.getByText('Reentry: not detected')).toBeInTheDocument();
  expect(screen.getByText('No S2 was given.')).toBeInTheDocument();
  expect(screen.getByText(/Fibrotic fraction: 0.0 %/)).toBeInTheDocument();
});
