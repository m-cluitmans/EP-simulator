import React, { useMemo, useState } from 'react';
import { DEFAULT_MS_PARAMS, runCellRequest } from '../../models/MitchellSchaefferModel';
import { apdEstimate, foldGate } from '../../models/msAnalysis';
import { calculateBeats } from '../../models/MitchellSchaefferModel';
import { Focus, MC } from './modelStyle';

const T_END = 400;
const X0 = 90;
const X1 = 860;
const sx = (t: number) => X0 + ((X1 - X0) * t) / T_END;
const vy = (v: number) => 200 - 140 * v;
const CY0 = 380;
const CMAX = 0.22;
const cy = (j: number) => CY0 - (130 * Math.min(j, CMAX)) / CMAX;

type PhaseKey = 1 | 2 | 3 | 4;

/**
 * One Normal Cell action potential: v and h on top, J_in and |J_out| below, with the
 * four phases of the model shaded. Hovering a phase card highlights that phase.
 */
const TermByTermPlot: React.FC<{ focus: Focus }> = ({ focus }) => {
  const [phase, setPhase] = useState<PhaseKey | null>(null);
  const d = useMemo(() => {
    const p = DEFAULT_MS_PARAMS;
    const r = runCellRequest({ params: p, timeSpan: T_END, stimulusFn: { amplitude: 1, duration: 1, start: 5 } });
    const n = r.time.length;
    const pts: { t: number; v: number; h: number; jin: number; jout: number }[] = [];
    for (let i = 0; i < n; i += 25) {
      const v = r.v[i];
      const h = r.h[i];
      pts.push({ t: r.time[i], v, h, jin: (h * v * v * (1 - v)) / p.tau_in, jout: v / p.tau_out });
    }
    const fold = foldGate(p);
    const beat = calculateBeats(r)[0];
    const tUp = beat.activation;
    const iFold = r.h.findIndex((h, i) => r.time[i] > tUp && h <= fold);
    const iGate = r.v.findIndex((v, i) => r.time[i] > tUp && v < p.v_gate);
    return {
      pts,
      fold,
      vGate: p.v_gate,
      apd: beat.apd ?? 0,
      tFold: r.time[iFold],
      tGate: r.time[iGate],
      est: apdEstimate(p) ?? 0,
      jinPeak: Math.max(...pts.map((q) => q.jin))
    };
  }, []);

  const phases: { k: PhaseKey; t0: number; t1: number; fill: string; title: string; text: React.ReactNode }[] = [
    { k: 1, t0: 5, t1: 8, fill: MC.jinSoft, title: 'Upstroke', text: <>The stimulus pushes <i>v</i> past threshold; J<sub>in</sub> grows with <i>v</i>² and wins easily.</> },
    { k: 2, t0: 8, t1: d.tFold, fill: MC.plateauSoft, title: 'Plateau', text: <>J<sub>in</sub> ≈ |J<sub>out</sub>|, while <i>h</i> closes as e<sup>−t/τ<sub>close</sub></sup>.</> },
    { k: 3, t0: d.tFold, t1: d.tGate, fill: MC.joutSoft, title: 'Repolarization', text: <><i>h</i> drops below 4τ<sub>in</sub>/τ<sub>out</sub> = {d.fold.toFixed(2)}: J<sub>in</sub> can no longer match J<sub>out</sub>.</> },
    { k: 4, t0: d.tGate, t1: T_END, fill: MC.gateSoft, title: 'Recovery', text: <><i>v</i> &lt; <i>v</i><sub>gate</sub>: <i>h</i> reopens with τ<sub>open</sub>. Until it has, the cell is refractory.</> }
  ];
  const line = (sel: (q: (typeof d.pts)[number]) => [number, number]) => d.pts.map((q) => sel(q).map((x) => x.toFixed(1)).join(',')).join(' ');
  const w = (k: Exclude<Focus, null>) => (focus === k ? 4 : 2.5);
  const o = (k: Exclude<Focus, null>) => (focus && focus !== k ? 0.25 : 1);

  return (
    <div>
      <svg viewBox="0 0 900 420" className="w-full h-auto" role="img"
        aria-label={`One Normal Cell action potential: v and h on top, J_in and J_out below, in four phases; h reaches the fold at ${d.tFold.toFixed(0)} ms and the APD is ${d.apd.toFixed(0)} ms`}>
        {phases.map((ph) => (
          <g key={ph.k} opacity={phase && phase !== ph.k ? 0.25 : 1}>
            <rect x={sx(ph.t0)} y={48} width={Math.max(3, sx(ph.t1) - sx(ph.t0))} height={CY0 - 48} fill={ph.fill} opacity={0.8} />
            <text x={ph.k === 1 ? sx(ph.t0) - 2 : (sx(ph.t0) + sx(ph.t1)) / 2} y={40} textAnchor="middle" fontSize={17} fontWeight={700}>
              {['①', '②', '③', '④'][ph.k - 1]}
            </text>
          </g>
        ))}
        <line x1={X0} x2={X1} y1={200} y2={200} stroke={MC.v} />
        <line x1={X0} x2={X1} y1={CY0} y2={CY0} stroke={MC.v} />
        {[0, 100, 200, 300, 400].map((t) => (
          <g key={t}>
            <line x1={sx(t)} x2={sx(t)} y1={CY0} y2={CY0 + 6} stroke={MC.v} />
            <text x={sx(t)} y={CY0 + 22} textAnchor="middle" fontSize={13} fill={MC.muted}>{t}{t === 400 ? ' ms' : ''}</text>
          </g>
        ))}
        <text x={X0 - 8} y={vy(1) + 5} textAnchor="end" fontSize={13} fill={MC.muted}>1</text>
        <text x={X0 - 8} y={vy(0) + 5} textAnchor="end" fontSize={13} fill={MC.muted}>0</text>
        <text x={X0 - 8} y={cy(0.2) + 5} textAnchor="end" fontSize={13} fill={MC.muted}>0.2</text>
        <text x={X0 - 8} y={CY0 + 5} textAnchor="end" fontSize={13} fill={MC.muted}>0</text>
        <text x={X0 - 8} y={252} textAnchor="end" fontSize={12} fill={MC.muted}>per ms</text>
        <line x1={X0} x2={X1} y1={vy(d.fold)} y2={vy(d.fold)} stroke={MC.gate} strokeDasharray="4 5" />
        <text x={X1} y={vy(d.fold) - 6} textAnchor="end" fontSize={13} fontWeight={700} fill={MC.gate}>h = 4τ_in/τ_out = {d.fold.toFixed(2)}</text>
        <line x1={X0} x2={X1} y1={vy(d.vGate)} y2={vy(d.vGate)} stroke={MC.muted} strokeDasharray="2 4" />
        <text x={X1} y={vy(d.vGate) + 15} textAnchor="end" fontSize={12} fill={MC.muted}>v_gate = {d.vGate}</text>
        <polyline points={line((q) => [sx(q.t), vy(q.v)])} fill="none" stroke={MC.v} strokeWidth={w('v')} opacity={o('v')} />
        <polyline points={line((q) => [sx(q.t), vy(q.h)])} fill="none" stroke={MC.gate} strokeWidth={w('gate')} opacity={o('gate')} />
        <polyline points={line((q) => [sx(q.t), cy(q.jout)])} fill="none" stroke={MC.jout} strokeWidth={w('jout')} opacity={o('jout')} />
        <polyline points={line((q) => [sx(q.t), cy(q.jin)])} fill="none" stroke={MC.jin} strokeWidth={w('jin')} strokeDasharray="7 3" opacity={o('jin')} />
        <text x={sx(8) + 6} y={262} fontSize={13} fill={MC.jin}>J_in peaks at {d.jinPeak.toFixed(2)} ↑</text>
        <text x={sx(60)} y={vy(0.92) - 8} textAnchor="middle" fontSize={16} fontWeight={700}>v</text>
        <text x={sx(60)} y={vy(0.5) - 8} textAnchor="middle" fontSize={16} fontWeight={700} fill={MC.gate}>h</text>
        <text x={sx(300)} y={vy(0.45)} textAnchor="middle" fontSize={13} fill={MC.gate}>h recovers with τ_open</text>
        <text x={sx(70)} y={cy(0.15) - 12} textAnchor="middle" fontSize={13}>J_in ≈ |J_out|: the plateau</text>
        <text x={sx(212)} y={cy(0.06)} fontSize={13} fontWeight={700} fill={MC.jin}>J_in (dashed)</text>
        <text x={sx(212)} y={cy(0.06) + 18} fontSize={13} fontWeight={700} fill={MC.jout}>|J_out| = v/τ_out</text>
      </svg>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-2">
        {phases.map((ph) => (
          <div
            key={ph.k}
            className="rounded p-2 text-sm cursor-default border"
            style={{ background: ph.fill, borderColor: phase === ph.k ? MC.v : 'transparent' }}
            onMouseEnter={() => setPhase(ph.k)}
            onMouseLeave={() => setPhase(null)}
          >
            <b>{['①', '②', '③', '④'][ph.k - 1]} {ph.title}</b> <span className="text-gray-500">({ph.t0.toFixed(0)}–{ph.t1.toFixed(0)} ms)</span>
            <div className="mt-1">{ph.text}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-gray-700 mt-3">
        Simulated with the app's own code (Normal Cell, S1 at 5 ms). The plateau survives only while <i>h</i> &gt; 4τ<sub>in</sub>/τ<sub>out</sub>.{' '}
        <i>h</i> gets there at {d.tFold.toFixed(0)} ms, about τ<sub>close</sub>·ln(τ<sub>out</sub>/4τ<sub>in</sub>) = {d.est.toFixed(0)} ms after the upstroke.
        Then <i>v</i> falls slowly at first, so the measured APD (from <i>v</i> up through 0.5 to down through 0.1) is {d.apd.toFixed(0)} ms.
        Recovery only starts once <i>v</i> is below <i>v</i><sub>gate</sub>: that delay is why the refractory period is longer than the APD.
      </p>
    </div>
  );
};

export default TermByTermPlot;
