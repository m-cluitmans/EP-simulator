/**
 * Opening a share link: the app switches to the tab, loads its settings, shows a notice and
 * removes the hash. A bad link shows a notice and loads nothing.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';
import { store } from './store';
import { encodeShareHash, defaultSettings } from './utils/shareLink';

jest.mock('./hooks/createSimulationWorker', () => ({ createSimulationWorker: () => null }));

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
});

test('a Tissue link opens the Tissue tab with its settings and clears the hash', () => {
  const settings = defaultSettings('tissue');
  settings.stimulus = { ...settings.stimulus, protocol: 's1s2', s2StartTime: 350, s2Col: 50, s2Size: 20 };
  settings.simulationDuration = 1500;
  window.history.replaceState(null, '', '/' + encodeShareHash({ tab: 'tissue', settings }));

  render(<App />);
  expect(screen.getByText(/Settings loaded from a shared link/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Tissue Propagation' })).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Copy link to these settings' }).length).toBe(1);
  const t = store.getState().tissue;
  expect(t.stimulus.protocol).toBe('s1s2');
  expect(t.stimulus.s2StartTime).toBe(350);
  expect(t.stimulus.s2Size).toBe(20);
  expect(t.simulationDuration).toBe(1500);
  expect(window.location.hash).toBe('');
});

test('a damaged link shows a notice and does not crash', () => {
  window.history.replaceState(null, '', '/#s=e30garbage!!');
  render(<App />);
  expect(screen.getByText(/This link could not be read/)).toBeInTheDocument();
  expect(window.location.hash).toBe('');
});
