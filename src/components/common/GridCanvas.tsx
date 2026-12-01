import React, { useEffect, useRef, useState } from 'react';
import { RGBColor } from '../../utils/colorScales';

/** Colour of cells without a value (never activated, or no completed beat). */
export const NO_VALUE_RGB: [number, number, number] = [225, 225, 225];
/** Colour of non-conducting cells (obstacle, fibrosis, scar). */
export const NON_CONDUCTING_RGB: [number, number, number] = [70, 70, 70];

/** Numeric colour scale: value in [min, max] -> [r, g, b], spread evenly over the stops. */
export function rgbScale(min: number, max: number, stops: RGBColor[]): (value: number) => [number, number, number] {
  const span = max - min || 1;
  return (value: number) => {
    const t = Math.max(0, Math.min(1, (value - min) / span)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t));
    const f = t - i;
    const a = stops[i];
    const b = stops[i + 1];
    return [a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f];
  };
}

/** CSS gradient for a legend bar. */
export function cssGradient(stops: RGBColor[]): string {
  return `linear-gradient(to right, ${stops.map((s) => `rgb(${s.r},${s.g},${s.b})`).join(', ')})`;
}

/**
 * RGBA pixels (one per cell) for a grid.
 * @param valueAt value of cell index i (row * cols + col)
 * @param hasValue false for cells without a value (shown light grey)
 * @param nonConducting 1 for non-conducting cells (shown dark grey)
 */
export function gridPixels(
  n: number,
  valueAt: (i: number) => number,
  scale: (v: number) => [number, number, number],
  hasValue: (v: number) => boolean = () => true,
  nonConducting?: Uint8Array | null
): Uint8ClampedArray {
  const px = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    let c: [number, number, number];
    if (nonConducting && nonConducting[i]) c = NON_CONDUCTING_RGB;
    else {
      const v = valueAt(i);
      c = hasValue(v) ? scale(v) : NO_VALUE_RGB;
    }
    px[4 * i] = c[0];
    px[4 * i + 1] = c[1];
    px[4 * i + 2] = c[2];
    px[4 * i + 3] = 255;
  }
  return px;
}

export interface GridOutline {
  row: number;    // top row
  col: number;    // left column
  width: number;  // columns
  height: number; // rows
  color: string;
  label?: string;
  /** Dashed (default) or solid line. */
  dashed?: boolean;
}

export type GridCell = { row: number; col: number };

/** Circle outline (obstacle or scar), centre and radius in cells. */
export interface GridCircle {
  row: number;
  col: number;
  radius: number;
  color: string;
  label?: string;
  dashed?: boolean;
}

export interface GridMarker {
  row: number;
  col: number;
  color: string;
  shape: 'circle' | 'cross';
}

interface GridCanvasProps {
  rows: number;
  cols: number;
  /** Size of the drawn grid in CSS pixels (longest side). */
  size?: number;
  pixels: Uint8ClampedArray;
  outlines?: GridOutline[];
  markers?: GridMarker[];
  selectedCell?: { row: number; col: number } | null;
  onCellClick?: (row: number, col: number) => void;
  /** Text shown under the grid for the hovered cell. */
  describeCell?: (row: number, col: number) => string;
  /**
   * Drag mode: press, drag and release report the start cell and the current cell
   * (done = true on release) instead of a click. A click is a drag that never left its cell.
   */
  onDrag?: (start: GridCell, current: GridCell, done: boolean) => void;
  /** Text under the grid when no cell is hovered. */
  idleHint?: string;
  circles?: GridCircle[];
  /** Called when the hovered cell changes (null when the pointer leaves the grid). */
  onHoverCell?: (cell: GridCell | null) => void;
}

/** Draws a rows x cols grid of coloured cells, with outlines, markers and click/hover. */
const GridCanvas: React.FC<GridCanvasProps> = ({
  rows, cols, size = 500, pixels, outlines = [], markers = [], selectedCell, onCellClick, describeCell, onDrag, idleHint,
  circles = [], onHoverCell
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<GridCell | null>(null);
  const dragStart = useRef<GridCell | null>(null);
  const hoverRef = useRef<GridCell | null>(null);

  const updateHover = (c: GridCell | null) => {
    const prev = hoverRef.current;
    if (prev === c || (prev && c && prev.row === c.row && prev.col === c.col)) return;
    hoverRef.current = c;
    setHover(c);
    if (onHoverCell) onHoverCell(c);
  };

  const cellPx = Math.max(1, Math.floor(size / Math.max(rows, cols)));
  const width = cols * cellPx;
  const height = rows * cellPx;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || pixels.length !== rows * cols * 4) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Paint the cells at one pixel each, then scale up without smoothing
    const off = document.createElement('canvas');
    off.width = cols;
    off.height = rows;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;
    offCtx.putImageData(new ImageData(new Uint8ClampedArray(pixels), cols, rows), 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(off, 0, 0, width, height);

    ctx.lineWidth = 2;
    outlines.forEach((o) => {
      ctx.strokeStyle = o.color;
      ctx.setLineDash(o.dashed === false ? [] : [5, 3]);
      ctx.strokeRect(o.col * cellPx, o.row * cellPx, o.width * cellPx, o.height * cellPx);
      ctx.setLineDash([]);
      if (o.label) {
        ctx.font = 'bold 12px Arial';
        ctx.fillStyle = o.color;
        ctx.fillText(o.label, o.col * cellPx + 3, o.row * cellPx + 13);
      }
    });

    circles.forEach((c) => {
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(c.dashed ? [5, 3] : []);
      ctx.beginPath();
      ctx.arc((c.col + 0.5) * cellPx, (c.row + 0.5) * cellPx, Math.max(1, (c.radius + 0.5) * cellPx), 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
      if (c.label) {
        ctx.font = 'bold 12px Arial';
        ctx.fillStyle = c.color;
        ctx.fillText(c.label, (c.col - c.radius) * cellPx, Math.max(12, (c.row - c.radius) * cellPx - 4));
      }
    });

    markers.forEach((m) => {
      const x = (m.col + 0.5) * cellPx;
      const y = (m.row + 0.5) * cellPx;
      const r = Math.max(4, cellPx * 1.5);
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (m.shape === 'circle') {
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      } else {
        ctx.moveTo(x - r, y - r);
        ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r);
        ctx.lineTo(x - r, y + r);
      }
      ctx.stroke();
    });

    if (selectedCell) {
      ctx.strokeStyle = 'rgba(255, 215, 0, 1)';
      ctx.lineWidth = 2;
      ctx.strokeRect(selectedCell.col * cellPx - 2, selectedCell.row * cellPx - 2, cellPx + 4, cellPx + 4);
    }
  }, [pixels, rows, cols, cellPx, width, height, outlines, markers, selectedCell, circles]);

  /** Cell under the pointer; with clamp, the nearest cell when the pointer is outside the grid. */
  const cellAt = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>, clamp = false): GridCell | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    let col = Math.floor(((e.clientX - rect.left) / rect.width) * cols);
    let row = Math.floor(((e.clientY - rect.top) / rect.height) * rows);
    if (clamp) {
      col = Math.max(0, Math.min(cols - 1, col));
      row = Math.max(0, Math.min(rows - 1, row));
    }
    if (row < 0 || row >= rows || col < 0 || col >= cols) return null;
    return { row, col };
  };

  const dragHandlers = onDrag
    ? {
        onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => {
          const c = cellAt(e);
          if (!c) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragStart.current = c;
          onDrag(c, c, false);
        },
        onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => {
          updateHover(cellAt(e));
          const start = dragStart.current;
          if (start) {
            const c = cellAt(e, true);
            if (c) onDrag(start, c, false);
          }
        },
        onPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => {
          const start = dragStart.current;
          dragStart.current = null;
          if (start) onDrag(start, cellAt(e, true) ?? start, true);
        },
        onPointerCancel: () => { dragStart.current = null; }
      }
    : {
        onMouseMove: (e: React.MouseEvent<HTMLCanvasElement>) => updateHover(cellAt(e)),
        onClick: (e: React.MouseEvent<HTMLCanvasElement>) => {
          const c = cellAt(e);
          if (c && onCellClick) onCellClick(c.row, c.col);
        }
      };

  return (
    <div>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ width, maxWidth: '100%', height: 'auto', touchAction: onDrag ? 'none' : undefined }}
        className="border border-gray-300 cursor-crosshair block"
        onMouseLeave={() => updateHover(null)}
        {...dragHandlers}
      />
      <div className="text-xs text-gray-600 mt-1 h-4">
        {hover && describeCell
          ? describeCell(hover.row, hover.col)
          : idleHint ?? (onCellClick ? 'Click a cell to see its action potential.' : '')}
      </div>
    </div>
  );
};

export default GridCanvas;
