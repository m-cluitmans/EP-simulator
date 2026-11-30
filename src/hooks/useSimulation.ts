import { useState, useCallback, useEffect, useRef } from 'react';
import { CellSimulationRequest, MsResults, runCellRequest } from '../models/MitchellSchaefferModel';
import { TissueSimulationRequest, TissueSimulationResults, runTissueRequest } from '../models/TissueModel';
import { ArrhythmiaSimulationParams, ArrhythmiaResults, simulateArrhythmia } from '../models/ArrhythmiaModel';
import { createSimulationWorker } from './createSimulationWorker';

/**
 * Status of the simulation
 */
export enum SimulationStatus {
  IDLE = 'idle',
  RUNNING = 'running',
  COMPLETED = 'completed',
  ERROR = 'error'
}

/**
 * Simulation types (also the worker message type)
 */
export enum SimulationType {
  CELL = 'cell-simulation',
  TISSUE = 'tissue-simulation',
  ARRHYTHMIA = 'arrhythmia-simulation'
}

/** Generic type for simulation parameters */
export type SimulationParams = Record<string, unknown>;

/** Generic type for simulation results */
export type SimulationResults = unknown;

interface SimulationWorkerMessage {
  type: 'start' | 'progress' | 'result' | 'error';
  payload?: unknown;
  error?: string;
}

/** A run counts as stalled when the worker has been silent this long (ms). */
const STALL_TIMEOUT = 15000;

/**
 * Run a simulation in a Web Worker, with progress, cancel and a main-thread fallback.
 *
 * @param fallbackFunction runs the same request on the main thread when workers are unavailable
 * @param simulationType which simulation the worker should run
 */
export function useSimulation<P extends object, R>(
  fallbackFunction: (params: P, onProgress?: (percent: number) => void) => R,
  simulationType: SimulationType
) {
  const [status, setStatus] = useState<SimulationStatus>(SimulationStatus.IDLE);
  const [progress, setProgress] = useState<number>(0);
  const [results, setResults] = useState<R | null>(null);
  /** The request that produced `results` (set together with them). */
  const [resultsRequest, setResultsRequest] = useState<P | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estimatedTimeRemaining, setEstimatedTimeRemaining] = useState<number | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const startTimeRef = useRef<number>(0);
  const statusRef = useRef<SimulationStatus>(SimulationStatus.IDLE);
  const watchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const runIdRef = useRef(0);
  const debugInfoRef = useRef({ lastMessageTime: 0, messageCount: 0, lastMessageType: 'none' });
  /** True while the stall warning is shown (cleared by any later message). */
  const stalledRef = useRef(false);

  const updateStatus = useCallback((s: SimulationStatus) => {
    statusRef.current = s;
    setStatus(s);
  }, []);

  const stopWatchdog = useCallback(() => {
    if (watchdogRef.current !== null) {
      clearInterval(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const terminateWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopWatchdog();
      terminateWorker();
    };
  }, [stopWatchdog, terminateWorker]);

  /** Remove the stall warning once the worker is heard from again. */
  const clearStall = useCallback(() => {
    if (stalledRef.current) {
      stalledRef.current = false;
      setError(null);
    }
  }, []);

  const reportProgress = useCallback((percent: number) => {
    clearStall();
    setProgress(percent);
    if (percent > 0) {
      const elapsed = (Date.now() - startTimeRef.current) / 1000;
      const total = (elapsed / percent) * 100;
      setEstimatedTimeRemaining(Math.max(0, total - elapsed));
    }
  }, [clearStall]);

  const finishWithResults = useCallback((r: R, request: P) => {
    stopWatchdog();
    clearStall();
    setResults(r);
    setResultsRequest(request);
    setProgress(100);
    setEstimatedTimeRemaining(0);
    updateStatus(SimulationStatus.COMPLETED);
  }, [stopWatchdog, clearStall, updateStatus]);

  const failWith = useCallback((message: string) => {
    stopWatchdog();
    stalledRef.current = false;
    terminateWorker();
    setError(message);
    setEstimatedTimeRemaining(null);
    updateStatus(SimulationStatus.ERROR);
  }, [stopWatchdog, terminateWorker, updateStatus]);

  /** Run on the main thread (blocks the UI while it runs). */
  const runInMainThread = useCallback((params: P, runId: number) => {
    // Let React paint the "running" state first
    setTimeout(() => {
      if (runIdRef.current !== runId) return;
      try {
        const r = fallbackFunction(params);
        if (runIdRef.current === runId) finishWithResults(r, params);
      } catch (err) {
        if (runIdRef.current === runId) failWith(err instanceof Error ? err.message : 'Unknown error');
      }
    }, 0);
  }, [fallbackFunction, finishWithResults, failWith]);

  /**
   * Start a simulation. A running simulation is cancelled first.
   */
  const runSimulation = useCallback((params: P) => {
    stopWatchdog();
    terminateWorker();
    const runId = ++runIdRef.current;

    setProgress(0);
    setError(null);
    stalledRef.current = false;
    setEstimatedTimeRemaining(null);
    setResults(null);
    setResultsRequest(null);
    debugInfoRef.current = { lastMessageTime: Date.now(), messageCount: 0, lastMessageType: 'none' };
    startTimeRef.current = Date.now();
    updateStatus(SimulationStatus.RUNNING);

    const worker = createSimulationWorker();

    if (!worker) {
      runInMainThread(params, runId);
      return;
    }

    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<SimulationWorkerMessage>) => {
      if (runIdRef.current !== runId) return;
      const { type, payload, error: workerError } = event.data;
      debugInfoRef.current = {
        lastMessageTime: Date.now(),
        messageCount: debugInfoRef.current.messageCount + 1,
        lastMessageType: type
      };
      switch (type) {
        case 'start':
          clearStall();
          break;
        case 'progress':
          if (typeof payload === 'number') reportProgress(payload);
          break;
        case 'result':
          terminateWorker();
          if (payload) finishWithResults(payload as R, params);
          else failWith('Received empty result from simulation');
          break;
        case 'error':
          failWith(workerError || 'Unknown error in simulation worker');
          break;
        default:
          break;
      }
    };
    worker.onerror = (event) => {
      if (runIdRef.current !== runId) return;
      failWith(`Worker error: ${event.message}`);
    };

    // Watchdog: flag a run whose worker went silent (reads refs, so never sees stale state)
    watchdogRef.current = setInterval(() => {
      if (runIdRef.current !== runId || statusRef.current !== SimulationStatus.RUNNING) {
        stopWatchdog();
        return;
      }
      if (!stalledRef.current && Date.now() - debugInfoRef.current.lastMessageTime > STALL_TIMEOUT) {
        stalledRef.current = true;
        setError('Simulation appears to be stalled. Cancel and try again, or refresh the page.');
      }
    }, 3000);

    worker.postMessage({ type: simulationType, ...params });
  }, [runInMainThread, reportProgress, finishWithResults, failWith, clearStall, stopWatchdog, terminateWorker, updateStatus, simulationType]);

  /**
   * Cancel the current simulation (terminates the worker).
   */
  const cancelSimulation = useCallback(() => {
    runIdRef.current++;
    stopWatchdog();
    terminateWorker();
    clearStall();
    setProgress(0);
    setEstimatedTimeRemaining(null);
    updateStatus(SimulationStatus.IDLE);
  }, [stopWatchdog, terminateWorker, clearStall, updateStatus]);

  /** Forget the last results. */
  const clearResults = useCallback(() => {
    setResults(null);
    setResultsRequest(null);
  }, []);

  const getDebugInfo = useCallback(() => {
    return {
      ...debugInfoRef.current,
      status: statusRef.current,
      progress,
      hasWorker: !!workerRef.current,
      hasResults: !!results,
      simulationType,
      timeSinceStart: startTimeRef.current ? (Date.now() - startTimeRef.current) / 1000 : 0
    };
  }, [progress, results, simulationType]);

  return {
    status,
    progress,
    results,
    resultsRequest,
    error,
    estimatedTimeRemaining,
    runSimulation,
    cancelSimulation,
    clearResults,
    getDebugInfo
  };
}

/** Cell tab: run a CellSimulationRequest in the worker. */
export function useCellSimulation() {
  return useSimulation<CellSimulationRequest, MsResults>(runCellRequest, SimulationType.CELL);
}

/** Tissue tab: run a TissueSimulationRequest in the worker. */
export function useTissueSimulation() {
  return useSimulation<TissueSimulationRequest, TissueSimulationResults>(runTissueRequest, SimulationType.TISSUE);
}

/** Arrhythmia tab: run ArrhythmiaSimulationParams in the worker. */
export function useArrhythmiaSimulation() {
  return useSimulation<ArrhythmiaSimulationParams, ArrhythmiaResults>(simulateArrhythmia, SimulationType.ARRHYTHMIA);
}
