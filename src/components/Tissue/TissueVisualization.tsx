import React, { useMemo } from 'react';
import { TissueSimulationResults } from '../../models/TissueModel';
import { VisualizationMode } from '../../store/slices/tissueSlice';
import { voltageColorStops, activationTimeColorStops, apdColorStops } from '../../utils/colorScales';
import GridCanvas, { GridCell, GridCircle, GridOutline, cssGradient, gridPixels, rgbScale, NO_VALUE_RGB, NON_CONDUCTING_RGB } from '../common/GridCanvas';

interface TissueVisualizationProps {
  results: TissueSimulationResults;
  visualizationMode: VisualizationMode;
  frameIndex: number;
  selectedCell: { row: number; col: number } | null;
  onCellClick: (row: number, col: number) => void;
  outlines?: GridOutline[];
  /** Drag mode (drawing S2) instead of clicking a cell. */
  onDrag?: (start: GridCell, current: GridCell, done: boolean) => void;
  idleHint?: string;
  circles?: GridCircle[];
  onHoverCell?: (cell: GridCell | null) => void;
}

const rgb = (c: [number, number, number]) => `rgb(${c.join(',')})`;

function range(values: number[][]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  values.forEach((row) => row.forEach((v) => {
    if (v >= 0) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }));
  return min <= max ? { min, max } : null;
}

/** Voltage (per frame), first activation time or first-beat APD of every cell. */
const TissueVisualization: React.FC<TissueVisualizationProps> = ({
  results, visualizationMode, frameIndex, selectedCell, onCellClick, outlines, onDrag, idleHint, circles, onHoverCell
}) => {
  const { rows, cols } = results;
  const n = rows * cols;
  const frame = Math.max(0, Math.min(frameIndex, results.frameTimes.length - 1));

  const atRange = useMemo(() => range(results.activationTimes), [results]);
  const apdRange = useMemo(() => range(results.apd), [results]);

  const { pixels, legend } = useMemo(() => {
    const flat = (m: number[][]) => (i: number) => m[Math.floor(i / cols)][i % cols];
    if (visualizationMode === VisualizationMode.ACTIVATION_TIMES) {
      const r = atRange ?? { min: 0, max: 1 };
      return {
        pixels: gridPixels(n, flat(results.activationTimes), rgbScale(r.min, r.max, activationTimeColorStops), (v) => v >= 0, results.nonConducting),
        legend: { title: 'First activation time (ms)', stops: activationTimeColorStops, min: r.min.toFixed(0), max: r.max.toFixed(0), noValue: 'not activated' }
      };
    }
    if (visualizationMode === VisualizationMode.ACTION_POTENTIAL_DURATION) {
      const r = apdRange ?? { min: 0, max: 1 };
      return {
        pixels: gridPixels(n, flat(results.apd), rgbScale(r.min, r.max, apdColorStops), (v) => v >= 0, results.nonConducting),
        legend: { title: 'APD of the first beat (ms)', stops: apdColorStops, min: r.min.toFixed(0), max: r.max.toFixed(0), noValue: 'no complete beat' }
      };
    }
    const offset = frame * n;
    return {
      pixels: gridPixels(n, (i) => results.frames[offset + i], rgbScale(0, 1, voltageColorStops), () => true, results.nonConducting),
      legend: { title: 'Voltage v (normalized)', stops: voltageColorStops, min: '0 (rest)', max: '1 (excited)', noValue: null as string | null }
    };
  }, [visualizationMode, results, frame, n, cols, atRange, apdRange]);

  const describeCell = (row: number, col: number) => {
    const i = row * cols + col;
    const where = `Row ${row}, column ${col}`;
    if (results.nonConducting[i]) return `${where}: non-conducting`;
    if (visualizationMode === VisualizationMode.ACTIVATION_TIMES) {
      const t = results.activationTimes[row][col];
      return `${where}: ${t >= 0 ? `activated at ${t.toFixed(1)} ms` : 'not activated'}`;
    }
    if (visualizationMode === VisualizationMode.ACTION_POTENTIAL_DURATION) {
      const a = results.apd[row][col];
      return `${where}: ${a >= 0 ? `APD ${a.toFixed(1)} ms` : 'no complete beat'}`;
    }
    return `${where}: v = ${results.frames[frame * n + i].toFixed(2)}`;
  };

  return (
    <div className="flex flex-col items-center">
      <GridCanvas
        rows={rows}
        cols={cols}
        size={500}
        pixels={pixels}
        outlines={outlines}
        selectedCell={selectedCell}
        onCellClick={onCellClick}
        describeCell={describeCell}
        onDrag={onDrag}
        idleHint={idleHint}
        circles={circles}
        onHoverCell={onHoverCell}
      />
      <div className="mt-2 text-xs text-gray-700 w-full max-w-md">
        <div className="font-medium mb-1">{legend.title}</div>
        <div className="h-3 rounded" style={{ background: cssGradient(legend.stops) }} />
        <div className="flex justify-between">
          <span>{legend.min}</span>
          <span>{legend.max}</span>
        </div>
        <div className="flex flex-wrap gap-4 mt-1">
          <span className="flex items-center">
            <span className="inline-block w-3 h-3 mr-1" style={{ background: rgb(NON_CONDUCTING_RGB) }} />
            non-conducting
          </span>
          {legend.noValue && (
            <span className="flex items-center">
              <span className="inline-block w-3 h-3 mr-1 border border-gray-300" style={{ background: rgb(NO_VALUE_RGB) }} />
              {legend.noValue}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default TissueVisualization;
