import React from 'react';
import { SimulationStatus } from '../../hooks/useSimulation';

interface SimulationProgressProps {
  status: SimulationStatus;
  progress: number;
  estimatedTimeRemaining: number | null;
  error?: string | null;
  onCancel?: () => void;
}

const formatTime = (seconds: number): string => {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${Math.round(seconds % 60)} s`;
};

/** Progress bar with status, time remaining, error message and a Cancel button. */
const SimulationProgress: React.FC<SimulationProgressProps> = ({
  status,
  progress,
  estimatedTimeRemaining,
  error,
  onCancel
}) => {
  if (status === SimulationStatus.IDLE && !error) return null;

  let message = '';
  let barColor = 'bg-gray-300';
  switch (status) {
    case SimulationStatus.RUNNING:
      message = progress <= 2
        ? 'Starting simulation...'
        : estimatedTimeRemaining !== null && estimatedTimeRemaining > 0
          ? `Simulating... about ${formatTime(estimatedTimeRemaining)} left`
          : 'Simulating...';
      barColor = 'bg-blue-500';
      break;
    case SimulationStatus.COMPLETED:
      message = 'Simulation completed';
      barColor = 'bg-green-500';
      break;
    case SimulationStatus.ERROR:
      message = 'Simulation failed';
      barColor = 'bg-red-500';
      break;
    default:
      break;
  }

  return (
    <div className="w-full p-3 bg-white rounded-lg shadow-sm border border-gray-100">
      <div className="flex justify-between items-center mb-2">
        <span className="text-sm font-medium text-gray-700">{message}</span>
        <div className="flex items-center space-x-2">
          {status === SimulationStatus.RUNNING && (
            <span className="text-sm text-gray-700">{Math.round(progress)}%</span>
          )}
          {status === SimulationStatus.RUNNING && onCancel && (
            <button
              onClick={onCancel}
              className="px-3 py-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs rounded"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2.5">
        <div
          className={`h-2.5 rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${status === SimulationStatus.COMPLETED ? 100 : progress}%` }}
        />
      </div>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
    </div>
  );
};

export default SimulationProgress;
