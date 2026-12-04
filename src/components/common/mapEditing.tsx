import React from 'react';
import { GridCell } from './GridCanvas';

/**
 * Mouse tools for the tissue maps (Tissue and Arrhythmia tabs).
 * - inspect: hover shows a cell's action potential, a click keeps it (the default)
 * - drawS2: drag a rectangle (or square) for S2; a click moves S2 to that cell
 * - placeCircle: drag from the centre outwards for the obstacle or scar; a click moves it
 * - drawIv0..2: drag a rectangle for the area of an intervention; a click moves it
 * - placeElectrode: click or drag to put the pseudo-ECG electrode above a cell (Advanced mode)
 */

/** Map tool option for the pseudo-ECG electrode. */
export const ELECTRODE_OPTION = {
  tool: 'placeElectrode' as const,
  label: 'Place electrode',
  hint: 'Click or drag to put the pseudo-ECG electrode above a cell.'
};
/** How the electrode is drawn on the map. */
export const ELECTRODE_COLOR = '#0d9488';
export type MapTool = 'inspect' | 'drawS2' | 'placeCircle' | 'placeElectrode' | InterventionTool;
/** Draw the area of intervention 1, 2 or 3 (Arrhythmia tab, Advanced mode). */
export type InterventionTool = 'drawIv0' | 'drawIv1' | 'drawIv2';
export const interventionTool = (index: number): InterventionTool => `drawIv${index}` as InterventionTool;
/** The intervention slot a tool draws, or null. */
export const interventionOfTool = (tool: MapTool): number | null => (tool.startsWith('drawIv') ? Number(tool.slice(6)) : null);

export interface MapToolOption {
  tool: MapTool;
  label: string;
  /** Text under the map while this tool is active and no cell is hovered. */
  hint: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isClick = (a: GridCell, b: GridCell) => a.row === b.row && a.col === b.col;

/** Square S2 (centre + side, as the Tissue engine places it) from a drag. */
export function squareFromDrag(
  start: GridCell, current: GridCell, size: number, maxSize: number, rows: number, cols: number
): { row: number; col: number; size: number } {
  if (isClick(start, current)) return { row: start.row, col: start.col, size };
  const span = Math.max(Math.abs(current.row - start.row), Math.abs(current.col - start.col)) + 1;
  const side = clamp(span, 2, maxSize);
  const top = current.row >= start.row ? start.row : start.row - side + 1;
  const left = current.col >= start.col ? start.col : start.col - side + 1;
  const half = Math.floor(side / 2);
  return { row: clamp(top + half, 0, rows - 1), col: clamp(left + half, 0, cols - 1), size: side };
}

/** Rectangle (top-left + size, as the Arrhythmia engine places it) from a drag; a click centres it on the cell. */
export function rectFromDrag(
  start: GridCell, current: GridCell, prev: { width: number; height: number }, rows: number, cols: number
): { row: number; col: number; width: number; height: number } {
  if (isClick(start, current)) {
    const { width, height } = prev;
    return {
      row: clamp(start.row - Math.floor(height / 2), 0, Math.max(0, rows - height)),
      col: clamp(start.col - Math.floor(width / 2), 0, Math.max(0, cols - width)),
      width,
      height
    };
  }
  const r0 = Math.min(start.row, current.row);
  const c0 = Math.min(start.col, current.col);
  return {
    row: r0,
    col: c0,
    width: Math.max(2, Math.abs(current.col - start.col) + 1),
    height: Math.max(2, Math.abs(current.row - start.row) + 1)
  };
}

/** Disc from a drag: centre where the drag starts, radius to the pointer; a click moves the centre. */
export function discFromDrag(
  start: GridCell, current: GridCell, radius: number, minRadius: number, maxRadius: number
): { row: number; col: number; radius: number } {
  if (isClick(start, current)) return { row: start.row, col: start.col, radius };
  const r = Math.round(Math.hypot(current.row - start.row, current.col - start.col));
  return { row: start.row, col: start.col, radius: clamp(r, minRadius, maxRadius) };
}

/** The tool in use: the chosen one if it is available, otherwise inspect. */
export function activeTool(chosen: MapTool, options: MapToolOption[]): MapTool {
  return options.some((o) => o.tool === chosen) ? chosen : 'inspect';
}

export const INSPECT_OPTION: MapToolOption = {
  tool: 'inspect',
  label: "Show a cell's action potential",
  hint: 'Hover over a cell to see its action potential; click to keep it.'
};

/** Buttons that choose what the mouse does on the map (shown when there is more than one tool). */
export const MapToolBar: React.FC<{ options: MapToolOption[]; tool: MapTool; onChange: (t: MapTool) => void }> = ({
  options, tool, onChange
}) => {
  if (options.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
      <span className="text-gray-700">Mouse on the map:</span>
      {options.map((o) => (
        <button
          key={o.tool}
          className={`px-3 py-1 rounded ${tool === o.tool ? (o.tool === 'inspect' ? 'bg-primary text-white' : 'bg-orange-600 text-white') : 'bg-gray-200 hover:bg-gray-300'}`}
          onClick={() => onChange(o.tool)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
};
