/**
 * Create the simulation Web Worker, or return null when workers are not available.
 * Kept in its own module (it uses import.meta, which Jest cannot parse) so tests can mock it.
 */
export function createSimulationWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('../workers/simulationWorker.ts', import.meta.url), { type: 'module' });
  } catch (err) {
    return null;
  }
}
