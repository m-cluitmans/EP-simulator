import React from 'react';
import { SimulationStatus } from '../../hooks/useSimulation';
import SimulationProgress from './SimulationProgress';

interface RunBarProps {
  onRun: () => void;
  status: SimulationStatus;
  progress: number;
  estimatedTimeRemaining: number | null;
  error?: string | null;
  onCancel?: () => void;
}

/** Run button with the progress bar beside it, placed on top of the visualization. */
const RunBar: React.FC<RunBarProps> = ({ onRun, status, progress, estimatedTimeRemaining, error, onCancel }) => {
  const running = status === SimulationStatus.RUNNING;
  return (
    <div className="flex flex-wrap items-center gap-3 mb-4">
      <button
        onClick={onRun}
        disabled={running}
        className="bg-primary text-white font-medium px-6 py-2 rounded hover:bg-blue-700 transition-colors disabled:bg-gray-400"
      >
        {running ? 'Simulating...' : 'Run Simulation'}
      </button>
      <div className="flex-1 min-w-[220px]">
        <SimulationProgress
          status={status}
          progress={progress}
          estimatedTimeRemaining={estimatedTimeRemaining}
          error={error}
          onCancel={onCancel}
        />
      </div>
    </div>
  );
};

export default RunBar;
