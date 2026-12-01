import React, { useEffect, useMemo, useRef } from 'react';
import * as d3 from 'd3';
import { TissueSimulationResults, cellTrace, getCellBeats, isNonConducting } from '../../models/TissueModel';
import { ACTIVATION_THRESHOLD, REPOLARIZATION_THRESHOLD } from '../../models/measurements';
import { TipLabel, Tip } from '../Shared/Controls';
import PreviousRunNotice, { previousRunClass } from './PreviousRunNotice';

type Cell = { row: number; col: number };

const MAIN_COLOR = 'steelblue';
const HOVER_COLOR = '#ea580c';

interface CellTracePanelProps {
  results: TissueSimulationResults;
  row: number;
  col: number;
  /** Second cell (under the mouse) drawn on top of the trace. */
  overlay?: Cell | null;
  /** Tooltip for the per-beat table heading. */
  tip?: Tip;
  width?: number;
  height?: number;
}

/**
 * Voltage trace of one grid cell, with each beat's activation time and APD.
 * Activation = v rising through 0.5; APD = activation to v falling through 0.1 (per beat).
 */
const CellTracePanel: React.FC<CellTracePanelProps> = ({ results, row, col, overlay, tip, width = 560, height = 220 }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const blocked = isNonConducting(results, row, col);
  const trace = useMemo(() => cellTrace(results, row, col), [results, row, col]);
  const oRow = overlay ? overlay.row : -1;
  const oCol = overlay ? overlay.col : -1;
  const overlayTrace = useMemo(
    () => (oRow >= 0 && !(oRow === row && oCol === col) && !isNonConducting(results, oRow, oCol) ? cellTrace(results, oRow, oCol) : null),
    [results, row, col, oRow, oCol]
  );
  const beats = useMemo(() => getCellBeats(results, row, col), [results, row, col]);

  useEffect(() => {
    if (!svgRef.current) return;
    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    if (blocked) return;

    const margin = { top: 10, right: 15, bottom: 40, left: 50 };
    const w = width - margin.left - margin.right;
    const h = height - margin.top - margin.bottom;
    const tMax = trace.time[trace.time.length - 1] || 1;
    const x = d3.scaleLinear().domain([0, tMax]).range([0, w]);
    const y = d3.scaleLinear().domain([0, 1.05]).range([h, 0]);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    // APD spans per beat (stimulus responses in grey)
    beats.forEach((b) => {
      const end = b.apd === null ? tMax : b.activation + b.apd;
      g.append('rect')
        .attr('x', x(b.activation))
        .attr('y', 0)
        .attr('width', Math.max(1, x(end) - x(b.activation)))
        .attr('height', h)
        .attr('fill', b.stimulusResponse ? 'rgba(107, 114, 128, 0.12)' : 'rgba(219, 39, 119, 0.10)');
    });

    // Measurement levels
    [ACTIVATION_THRESHOLD, REPOLARIZATION_THRESHOLD].forEach((level) => {
      g.append('line')
        .attr('x1', 0).attr('x2', w)
        .attr('y1', y(level)).attr('y2', y(level))
        .attr('stroke', '#9ca3af')
        .attr('stroke-dasharray', '3,3');
      g.append('text')
        .attr('x', w - 2).attr('y', y(level) - 3)
        .attr('text-anchor', 'end')
        .style('font-size', '10px')
        .attr('fill', '#6b7280')
        .text(`v = ${level}`);
    });

    const line = d3.line<number>().x((_, i) => x(trace.time[i])).y((d) => y(d));
    g.append('path').datum(trace.v).attr('fill', 'none').attr('stroke', MAIN_COLOR).attr('stroke-width', 2).attr('d', line);
    if (overlayTrace) {
      const oLine = d3.line<number>().x((_, i) => x(overlayTrace.time[i])).y((d) => y(d));
      g.append('path').datum(overlayTrace.v).attr('fill', 'none').attr('stroke', HOVER_COLOR).attr('stroke-width', 1.5).attr('opacity', 0.9).attr('d', oLine);
    }

    g.append('g').attr('transform', `translate(0,${h})`).call(d3.axisBottom(x).ticks(8));
    g.append('g').call(d3.axisLeft(y).ticks(5));
    g.append('text').attr('x', w / 2).attr('y', h + 34).attr('text-anchor', 'middle').style('font-size', '12px').text('Time (ms)');
    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -h / 2).attr('y', -38)
      .attr('text-anchor', 'middle')
      .style('font-size', '12px')
      .text('v (normalized, 0–1)');
  }, [trace, overlayTrace, beats, blocked, width, height]);

  if (blocked) {
    return (
      <p className="text-sm text-gray-600">
        Cell ({row}, {col}) is non-conducting (obstacle or fibrosis). It is not simulated and never activates.
      </p>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-4 text-xs text-gray-700 mb-1">
        <span><span style={{ color: MAIN_COLOR }}>━</span> cell ({row}, {col})</span>
        {overlayTrace && overlay && (
          <span><span style={{ color: HOVER_COLOR }}>━</span> cell ({overlay.row}, {overlay.col}) under the mouse</span>
        )}
      </div>
      <svg ref={svgRef} width={width} height={height} style={{ maxWidth: '100%' }} />
      <TipLabel tip={tip} className="block text-sm font-medium text-gray-700 mt-2 mb-1">
        Beats of cell ({row}, {col})
      </TipLabel>
      {beats.length === 0 ? (
        <p className="text-sm text-gray-600">This cell did not activate (v never rose through 0.5).</p>
      ) : (
        <table className="text-sm border-collapse">
          <thead>
            <tr className="text-left text-gray-600">
              <th className="pr-4">Beat</th>
              <th className="pr-4">Activation (ms)</th>
              <th className="pr-4">Time since previous activation (ms)</th>
              <th className="pr-4">APD (ms)</th>
            </tr>
          </thead>
          <tbody>
            {beats.map((b, i) => (
              <tr key={i} className={b.stimulusResponse ? 'text-gray-500' : ''}>
                <td className="pr-4">
                  {b.stimulusResponse ? 'stimulus response (not a beat)' : beats.slice(0, i + 1).filter((x) => !x.stimulusResponse).length}
                </td>
                <td className="pr-4">{b.activation.toFixed(1)}</td>
                <td className="pr-4">{i > 0 ? (b.activation - beats[i - 1].activation).toFixed(1) : '–'}</td>
                <td className="pr-4">{b.apd === null ? 'not repolarized by the end' : b.apd.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {beats.some((b) => b.stimulusResponse) && (
        <p className="text-xs text-gray-600 mt-2">
          A stimulus response is v pushed over 0.5 by the stimulus current while the cell was still refractory. It starts
          during the stimulus and lasts less than half the cell's first APD, so it is not counted as a beat.
        </p>
      )}
    </div>
  );
};

export default CellTracePanel;

interface CellApCardProps {
  results: TissueSimulationResults;
  /** Clicked cell (kept) and the cell under the mouse. */
  selected: Cell | null;
  hover: Cell | null;
  running: boolean;
  tip?: Tip;
}

/**
 * Card directly under a tissue map: the clicked cell's action potential and beats, with the
 * cell under the mouse drawn on top. Without a clicked cell, the hovered cell is shown.
 */
export const CellApCard: React.FC<CellApCardProps> = ({ results, selected, hover, running, tip }) => {
  const main = selected ?? hover;
  return (
    <div className="bg-white p-4 rounded-lg shadow mb-6">
      <h3 className="text-lg font-semibold mb-2">Action potential of a cell</h3>
      <PreviousRunNotice running={running} />
      <div className={previousRunClass(running)}>
        {main ? (
          <>
            {!selected && <p className="text-xs text-gray-500 mb-1">Cell under the mouse. Click a cell to keep it here and compare with others.</p>}
            <CellTracePanel results={results} row={main.row} col={main.col} overlay={selected ? hover : null} tip={tip} />
          </>
        ) : (
          <p className="text-sm text-gray-600">Hover over the tissue to see a cell's action potential; click a cell to keep it.</p>
        )}
      </div>
    </div>
  );
};
