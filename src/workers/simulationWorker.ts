/* eslint-disable no-restricted-globals */
/// <reference lib="webworker" />

/**
 * Simulation worker for the Cell, Tissue and Arrhythmia tabs.
 *
 * Messages in:  { type: 'cell-simulation' | 'tissue-simulation' | 'arrhythmia-simulation', ...request }
 * Messages out: { type: 'start' | 'progress' | 'result' | 'error', payload?, error? }
 *
 * Cancel a run by terminating the worker (useSimulation does this).
 * Tissue and arrhythmia results transfer their frame buffer instead of copying it.
 */

import { CellSimulationRequest, runCellRequest } from '../models/MitchellSchaefferModel';
import { TissueSimulationRequest, runTissueRequest } from '../models/TissueModel';
import { ArrhythmiaSimulationParams, simulateArrhythmia } from '../models/ArrhythmiaModel';

type WorkerMessage =
  | ({ type: 'cell-simulation' } & CellSimulationRequest)
  | ({ type: 'tissue-simulation' } & TissueSimulationRequest)
  | ({ type: 'arrhythmia-simulation' } & ArrhythmiaSimulationParams);

function send(type: 'start' | 'progress' | 'result' | 'error', payload?: unknown, error?: string, transfer?: Transferable[]) {
  if (transfer && transfer.length > 0) {
    self.postMessage({ type, payload, error }, { transfer });
  } else {
    self.postMessage({ type, payload, error });
  }
}

/** Progress reporter that maps 0-100 onto [from, to]; sends only on a change of >= 1 %, at most every 100 ms. */
function progressReporter(from: number, to: number) {
  let last = -Infinity;
  let lastTime = -Infinity;
  return (percent: number) => {
    const p = Math.round(from + ((to - from) * percent) / 100);
    const now = Date.now();
    if ((p - last >= 1 && now - lastTime >= 100) || percent >= 100) {
      send('progress', p);
      last = p;
      lastTime = now;
    }
  };
}

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const data = event.data;
  try {
    send('start');
    if (!data || !data.type) {
      throw new Error("Invalid message format: missing 'type' property");
    }

    switch (data.type) {
      case 'cell-simulation': {
        send('progress', 10);
        const results = runCellRequest(data);
        send('result', results);
        break;
      }
      case 'tissue-simulation': {
        const results = runTissueRequest(data, progressReporter(2, 98));
        send('result', results, undefined, [results.frames.buffer as ArrayBuffer]);
        break;
      }
      case 'arrhythmia-simulation': {
        const results = simulateArrhythmia(data, progressReporter(2, 98));
        send('result', results, undefined, [results.frames.buffer as ArrayBuffer]);
        break;
      }
      default:
        throw new Error(`Unknown simulation type: ${(data as { type?: string }).type}`);
    }
  } catch (error) {
    send('error', null, error instanceof Error ? error.message : 'Unknown error in simulation');
  }
};

export {};
