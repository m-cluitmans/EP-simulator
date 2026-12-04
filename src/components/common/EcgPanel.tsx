import React from 'react';
import { Electrode, PseudoEcg, ELECTRODE_HEIGHT, ecgMax } from '../../models/pseudoEcg';
import { Slider, TipLabel, Tip } from '../Shared/Controls';

interface EcgPanelProps {
  idPrefix: string;
  ecg: PseudoEcg;
  electrode: Electrode;
  frameIndex: number;
  onSeek: (frame: number) => void;
  onHeight: (height: number) => void;
  tip?: Tip;
  /** Measurements under the trace (tab specific). */
  children?: React.ReactNode;
}

const W = 600;
const H = 150;
const PAD = { left: 8, right: 8, top: 8, bottom: 22 };

function tickStep(end: number): number {
  for (const s of [50, 100, 200, 250, 500, 1000]) if (end / s <= 10) return s;
  return 1000;
}

/** Pseudo-ECG trace with a line at the current frame (Advanced mode). Click the trace to jump to that time. */
const EcgPanel: React.FC<EcgPanelProps> = ({ idPrefix, ecg, electrode, frameIndex, onSeek, onHeight, tip, children }) => {
  const n = ecg.time.length;
  const end = n > 0 ? ecg.time[n - 1] : 1;
  const m = ecgMax(ecg) || 1;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (plotW * t) / (end || 1);
  const y = (v: number) => PAD.top + plotH / 2 - (plotH / 2) * (v / m) * 0.95;
  const points = Array.from(ecg.phi, (v, k) => `${x(ecg.time[k]).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const frame = Math.max(0, Math.min(frameIndex, n - 1));
  const step = tickStep(end);
  const ticks: number[] = [];
  for (let t = 0; t <= end + 1e-9; t += step) ticks.push(t);

  const seek = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = (((e.clientX - box.left) / box.width) * W - PAD.left) / plotW * end;
    let best = 0;
    for (let k = 1; k < n; k++) if (Math.abs(ecg.time[k] - t) < Math.abs(ecg.time[best] - t)) best = k;
    onSeek(best);
  };

  return (
    <div className="mt-4" data-testid="pseudo-ecg">
      <TipLabel tip={tip} className="font-semibold text-gray-800">
        Pseudo-ECG (one electrode, arbitrary units)
      </TipLabel>
      <p className="text-xs text-gray-600 mb-1">
        Electrode above row {electrode.row}, column {electrode.col}, {electrode.height} cells up (move it with
        <em> Place electrode</em> above the map). Upward: an activation front moving towards the electrode.
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto bg-white border border-gray-200 rounded cursor-crosshair"
        role="img"
        aria-label="Pseudo-ECG trace"
        onClick={seek}
      >
        <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="#9ca3af" strokeDasharray="4 3" strokeWidth={1} />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} stroke="#6b7280" />
            <text x={x(t)} y={H - 6} fontSize={10} textAnchor="middle" fill="#4b5563">{t}</text>
          </g>
        ))}
        <polyline points={points} fill="none" stroke="#111827" strokeWidth={1.5} />
        {n > 0 && <line x1={x(ecg.time[frame])} x2={x(ecg.time[frame])} y1={PAD.top} y2={H - PAD.bottom} stroke="#dc2626" strokeWidth={1.5} />}
      </svg>
      <div className="text-xs text-gray-500 text-right">time (ms)</div>
      <div className="mt-2 max-w-sm">
        <Slider
          id={`${idPrefix}-electrode-height`}
          label="Electrode height above the sheet"
          value={electrode.height}
          min={ELECTRODE_HEIGHT.min}
          max={ELECTRODE_HEIGHT.max}
          step={1}
          unit="cells"
          onChange={onHeight}
          hint="Close to the sheet the trace is dominated by the cells below the electrode; further away it sums more of the tissue."
        />
      </div>
      {children && <div className="mt-2 text-sm text-gray-700 space-y-1">{children}</div>}
    </div>
  );
};

export default EcgPanel;
