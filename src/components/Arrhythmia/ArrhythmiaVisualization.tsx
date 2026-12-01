import React, { useMemo } from 'react';
import { ArrhythmiaResults, Rect } from '../../models/ArrhythmiaModel';
import { voltageColorStops } from '../../utils/colorScales';
import GridCanvas, { GridCell, GridCircle, GridMarker, GridOutline, cssGradient, gridPixels, rgbScale, NON_CONDUCTING_RGB } from '../common/GridCanvas';

interface ArrhythmiaVisualizationProps {
  results: ArrhythmiaResults;
  frameIndex: number;
  /** Stimulus areas of the run shown (S2 null when no S2 was given). */
  s1Location: Rect;
  s2Location: Rect | null;
  showMarkers: boolean;
  selectedCell: { row: number; col: number } | null;
  onCellClick: (row: number, col: number) => void;
  /** Extra outlines (S2 or scar of the next run) and the mouse tools. */
  extraOutlines?: GridOutline[];
  circles?: GridCircle[];
  onDrag?: (start: GridCell, current: GridCell, done: boolean) => void;
  idleHint?: string;
  onHoverCell?: (cell: GridCell | null) => void;
}

const voltageScale = rgbScale(0, 1, voltageColorStops);

/** Voltage map of the Arrhythmia tab with stimulus areas, fibrosis and reentry/block markers. */
const ArrhythmiaVisualization: React.FC<ArrhythmiaVisualizationProps> = ({
  results, frameIndex, s1Location, s2Location, showMarkers, selectedCell, onCellClick,
  extraOutlines, circles, onDrag, idleHint, onHoverCell
}) => {
  const { rows, cols } = results;
  const n = rows * cols;
  const frame = Math.max(0, Math.min(frameIndex, results.frameTimes.length - 1));

  const pixels = useMemo(
    () => gridPixels(n, (i) => results.frames[frame * n + i], voltageScale, () => true, results.nonConducting),
    [results, frame, n]
  );

  const outlines = useMemo<GridOutline[]>(() => {
    const list: GridOutline[] = [{ ...s1Location, color: '#1d4ed8', label: 'S1' }];
    if (s2Location) list.push({ ...s2Location, color: '#047857', label: 'S2' });
    return extraOutlines ? [...list, ...extraOutlines] : list;
  }, [s1Location, s2Location, extraOutlines]);

  const markers = useMemo<GridMarker[]>(() => {
    if (!showMarkers) return [];
    return [
      ...results.reentryLocations.map((p) => ({ ...p, color: '#c026d3', shape: 'circle' as const })),
      ...results.blockLocations.map((p) => ({ ...p, color: '#111827', shape: 'cross' as const }))
    ];
  }, [results, showMarkers]);

  const describeCell = (row: number, col: number) => {
    const i = row * cols + col;
    if (results.nonConducting[i]) return `Row ${row}, column ${col}: fibrotic (non-conducting)`;
    return `Row ${row}, column ${col}: v = ${results.frames[frame * n + i].toFixed(2)}`;
  };

  return (
    <div className="flex flex-col items-center">
      <div className="text-sm text-gray-700 mb-1 self-start">Time: {results.frameTimes[frame].toFixed(0)} ms</div>
      <GridCanvas
        rows={rows}
        cols={cols}
        size={500}
        pixels={pixels}
        outlines={outlines}
        markers={markers}
        selectedCell={selectedCell}
        onCellClick={onCellClick}
        describeCell={describeCell}
        circles={circles}
        onDrag={onDrag}
        idleHint={idleHint}
        onHoverCell={onHoverCell}
      />
      <div className="mt-2 text-xs text-gray-700 w-full max-w-md">
        <div className="h-3 rounded" style={{ background: cssGradient(voltageColorStops) }} />
        <div className="flex justify-between">
          <span>v = 0 (rest)</span>
          <span>Voltage v (normalized)</span>
          <span>v = 1 (excited)</span>
        </div>
        <div className="flex flex-wrap gap-4 mt-1">
          <span className="flex items-center">
            <span className="inline-block w-3 h-3 mr-1" style={{ background: `rgb(${NON_CONDUCTING_RGB.join(',')})` }} />
            fibrotic / non-conducting
          </span>
          <span className="text-blue-700">- - S1 area</span>
          {s2Location && <span className="text-emerald-700">- - S2 area</span>}
          {showMarkers && results.reentryLocations.length > 0 && <span style={{ color: '#c026d3' }}>○ where reentry first appeared</span>}
          {showMarkers && results.blockLocations.length > 0 && <span>✕ side where the S2 wave blocked</span>}
        </div>
      </div>
    </div>
  );
};

export default ArrhythmiaVisualization;
