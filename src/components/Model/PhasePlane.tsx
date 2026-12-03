import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CellSimulationRequest,
  MS_CELL_PRESETS,
  MsCellParams,
  classifyCellBeats,
  runCellRequest
} from '../../models/MitchellSchaefferModel';
import { apdEstimate, fixedPoints, foldGate, vNullcline } from '../../models/msAnalysis';
import { PARAM_SLIDERS } from '../Shared/CellModelControls';
import { MC } from './modelStyle';

const T_END = 400;
const SAMPLE = 50; // draw every 50 steps of 0.01 ms = every 0.5 ms
const PX0 = 70, PX1 = 450, PY0 = 380, PY1 = 60, TX0 = 530, TX1 = 870;
const X = (v: number) => PX0 + (PX1 - PX0) * v;
const Y = (h: number) => PY0 + (PY1 - PY0) * h;
const TX = (t: number) => TX0 + ((TX1 - TX0) * t) / T_END;
const VY = (v: number) => 200 - 140 * v;
const HY = (h: number) => 380 - 140 * h;
const PARAM_COLOR: Record<keyof MsCellParams, string> = {
  tau_in: MC.jin,
  tau_out: MC.jout,
  tau_open: MC.gate,
  tau_close: MC.gate,
  v_gate: MC.gate
};

/**
 * The (v, h) phase plane with the v-nullcline, the gate switch at v_gate and the
 * trajectory of the cell, next to v(t) and h(t). Every change reruns the cell with
 * the Cell tab's own code; Play follows the state along the trajectory.
 */
const PhasePlane: React.FC = () => {
  const [p, setP] = useState<MsCellParams>({ ...MS_CELL_PRESETS['Normal Cell'] });
  const [preset, setPreset] = useState('Normal Cell');
  const [s2On, setS2On] = useState(false);
  const [s2, setS2] = useState(200);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const raf = useRef<number | null>(null);

  const run = useMemo(() => {
    const request: CellSimulationRequest = {
      params: { ...p, dt: 0.01 },
      timeSpan: T_END,
      stimulusFn: { amplitude: 1, duration: 1, start: 5, s2Enabled: s2On, s2Start: s2, s2Amplitude: 1, s2Duration: 1 }
    };
    const r = runCellRequest(request);
    const pts: { t: number; v: number; h: number }[] = [];
    for (let i = 0; i < r.time.length; i += SAMPLE) pts.push({ t: r.time[i], v: r.v[i], h: r.h[i] });
    return { pts, beats: classifyCellBeats(r, request) };
  }, [p, s2On, s2]);

  const n = run.pts.length;
  const idx = Math.min(cur, n - 1);
  const now = run.pts[idx];
  const fold = foldGate(p);
  const nc = vNullcline(p);
  const ncPath = nc.length ? 'M' + nc.map((q) => `${X(q.v).toFixed(1)},${Y(q.h).toFixed(1)}`).join(' L') : '';
  const rest = fixedPoints(p, 1);
  const est = apdEstimate(p);
  const jin = (now.h * now.v * now.v * (1 - now.v)) / p.tau_in;
  const jout = now.v / p.tau_out;

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let i = cur >= n - 1 ? 0 : cur;
    const step = (tNow: number) => {
      const dtw = (tNow - last) / 1000;
      last = tNow;
      const t = run.pts[i].t;
      const speed = t >= 4 && t < 14 ? 4 : 60; // simulated ms per second; slow through the upstroke
      i = Math.min(n - 1, i + Math.max(1, Math.round((dtw * speed) / 0.5)));
      setCur(i);
      if (i >= n - 1) {
        setPlaying(false);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
    // the animation restarts only when Play is pressed or the run changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, run]);

  const setParam = (k: keyof MsCellParams, value: number) => {
    setP((old) => ({ ...old, [k]: value }));
    setPreset('');
  };
  const choosePreset = (name: string) => {
    setPreset(name);
    if (MS_CELL_PRESETS[name]) setP({ ...MS_CELL_PRESETS[name] });
  };
  const reset = () => {
    setPlaying(false);
    choosePreset('Normal Cell');
    setS2On(false);
    setS2(200);
    setCur(0);
  };

  const beats = run.beats;
  const first = beats[0];
  const s2Beat = s2On ? beats.find((b) => b.activation >= s2 - 0.5) : undefined;
  const poly = (f: (q: { t: number; v: number; h: number }) => [number, number]) =>
    run.pts.map((q) => f(q).map((x) => x.toFixed(1)).join(',')).join(' ');

  return (
    <div>
      <svg viewBox="0 0 900 430" className="w-full h-auto" role="img"
        aria-label="Phase plane of the Mitchell-Schaeffer model with the v-nullcline, the gate switch at v_gate and the trajectory of the cell, next to v and h over time">
        <g style={{ paintOrder: 'stroke' }}>
          <line x1={PX0} x2={PX1} y1={PY0} y2={PY0} stroke={MC.v} />
          <line x1={PX0} x2={PX0} y1={PY0} y2={PY1} stroke={MC.v} />
          {[0, 0.5, 1].map((v) => (
            <g key={'x' + v}>
              <line x1={X(v)} x2={X(v)} y1={PY0} y2={PY0 + 6} stroke={MC.v} />
              <text x={X(v)} y={PY0 + 22} textAnchor="middle" fontSize={13} fill={MC.muted}>{v}</text>
            </g>
          ))}
          {[0, 0.5, 1].map((h) => (
            <g key={'y' + h}>
              <line x1={PX0 - 6} x2={PX0} y1={Y(h)} y2={Y(h)} stroke={MC.v} />
              <text x={PX0 - 10} y={Y(h) + 5} textAnchor="end" fontSize={13} fill={MC.muted}>{h}</text>
            </g>
          ))}
          <text x={(PX0 + PX1) / 2} y={PY0 + 44} textAnchor="middle" fontSize={14} fontWeight={700}>v (voltage)</text>
          <text x={26} y={(PY0 + PY1) / 2} textAnchor="middle" fontSize={14} fontWeight={700} fill={MC.gate} transform={`rotate(-90 26 ${(PY0 + PY1) / 2})`}>h (gate)</text>
          {ncPath && <path d={ncPath + ' Z'} fill={MC.jinSoft} opacity={0.8} />}
          <line x1={X(p.v_gate)} x2={X(p.v_gate)} y1={PY0} y2={PY1} stroke={MC.gate} strokeDasharray="4 5" strokeWidth={1.5} />
          {ncPath && <path d={ncPath} fill="none" stroke={MC.jin} strokeWidth={3} />}
          <polyline points={poly((q) => [X(q.v), Y(q.h)])} fill="none" stroke={MC.v} strokeWidth={2} />
          {fold <= 1 && (
            <>
              <circle cx={X(0.5)} cy={Y(fold)} r={5} fill={MC.jin} />
              <text x={X(0.5)} y={Y(fold) - 16} textAnchor="middle" fontSize={13} fontWeight={700} fill={MC.jin} stroke="white" strokeWidth={4}>
                fold: h = 4τ_in/τ_out = {fold.toFixed(2)}
              </text>
              <text x={X(0.5)} y={Y(fold) - 16} textAnchor="middle" fontSize={13} fontWeight={700} fill={MC.jin}>
                fold: h = 4τ_in/τ_out = {fold.toFixed(2)}
              </text>
            </>
          )}
          {fold <= 0.8 && (
            <text x={250} y={120} textAnchor="middle" fontSize={13} fontWeight={700} fill={MC.jin}>J_in &gt; |J_out|: v rises</text>
          )}
          {rest && (
            <text x={X(Math.max(rest.threshold, p.v_gate)) + 8} y={Y(1) + 18} fontSize={12} fill={MC.jin}>← threshold ≈ {rest.threshold.toFixed(3)} (at h = 1)</text>
          )}
          <text x={X(p.v_gate) + 6} y={PY0 - 8} fontSize={12} fill={MC.gate}>v_gate: h closes →</text>
          {fold > 1 && <text x={PX1 - 4} y={PY1 + 14} textAnchor="end" fontSize={13} fill={MC.muted}>no plateau possible: the cell cannot fire</text>}
          <circle cx={X(now.v)} cy={Y(now.h)} r={7} fill={MC.v} />
          {/* time traces */}
          <line x1={TX0} x2={TX1} y1={200} y2={200} stroke={MC.v} />
          <line x1={TX0} x2={TX1} y1={PY0} y2={PY0} stroke={MC.v} />
          {[0, 200, 400].map((t) => (
            <g key={'t' + t}>
              <line x1={TX(t)} x2={TX(t)} y1={PY0} y2={PY0 + 6} stroke={MC.v} />
              <text x={TX(t)} y={PY0 + 22} textAnchor="middle" fontSize={13} fill={MC.muted}>{t}{t === 400 ? ' ms' : ''}</text>
            </g>
          ))}
          <text x={TX0 - 8} y={65} textAnchor="end" fontSize={15} fontWeight={700}>v</text>
          <text x={TX0 - 8} y={245} textAnchor="end" fontSize={15} fontWeight={700} fill={MC.gate}>h</text>
          {fold <= 1 && <line x1={TX0} x2={TX1} y1={HY(fold)} y2={HY(fold)} stroke={MC.gate} strokeDasharray="4 5" />}
          <polyline points={poly((q) => [TX(q.t), VY(q.v)])} fill="none" stroke={MC.v} strokeWidth={2.2} />
          <polyline points={poly((q) => [TX(q.t), HY(q.h)])} fill="none" stroke={MC.gate} strokeWidth={2.2} />
          <line x1={TX(now.t)} x2={TX(now.t)} y1={52} y2={PY0} stroke={MC.muted} strokeWidth={1.5} />
          <circle cx={TX(now.t)} cy={VY(now.v)} r={5} fill={MC.v} />
          <circle cx={TX(now.t)} cy={HY(now.h)} r={5} fill={MC.gate} />
        </g>
      </svg>

      <div className="flex flex-wrap items-center gap-3 mt-1 text-sm">
        <button type="button" className="px-3 py-1 rounded-full border bg-gray-50 font-semibold" onClick={() => setPlaying(!playing)}>
          {playing ? '❚❚ Pause' : '▶ Play'}
        </button>
        <input
          type="range" min={0} max={n - 1} step={1} value={idx} aria-label="Time"
          className="flex-1 min-w-[200px]"
          onChange={(e) => { setPlaying(false); setCur(+e.target.value); }}
        />
        <span className="tabular-nums text-gray-700 min-w-[340px]">
          t {now.t.toFixed(1)} ms · v {now.v.toFixed(2)} · <span style={{ color: MC.gate }}>h {now.h.toFixed(2)}</span> ·{' '}
          <span style={{ color: MC.jin }}>J<sub>in</sub> {jin.toFixed(3)}</span> · <span style={{ color: MC.jout }}>|J<sub>out</sub>| {jout.toFixed(3)}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-2 mt-3 text-sm">
        <label className="flex items-center gap-2">
          <span className="font-medium">Cell preset</span>
          <select className="border rounded px-1 py-0.5" value={preset} onChange={(e) => choosePreset(e.target.value)}>
            {Object.keys(MS_CELL_PRESETS).map((k) => <option key={k} value={k}>{k}</option>)}
            {preset === '' && <option value="">Custom</option>}
          </select>
        </label>
        {PARAM_SLIDERS.map((s) => (
          <label key={s.key} className="flex items-center gap-2">
            <span className="font-bold w-16" style={{ color: PARAM_COLOR[s.key] }}>
              {s.key === 'v_gate' ? <>v<sub>gate</sub></> : <>τ<sub>{s.key.slice(4)}</sub></>}
            </span>
            <input type="range" className="flex-1" min={s.min} max={s.max} step={s.step} value={p[s.key]}
              onChange={(e) => setParam(s.key, +e.target.value)} aria-label={s.label} />
            <span className="tabular-nums w-10 text-right">{p[s.key].toFixed(s.digits)}</span>
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={s2On} onChange={(e) => setS2On(e.target.checked)} />
          <span className="font-bold" style={{ color: MC.stim }}>S2 at</span>
          <input type="range" className="flex-1" min={100} max={380} step={5} value={s2}
            onChange={(e) => { setS2(+e.target.value); setS2On(true); }} aria-label="S2 start time" />
          <span className="tabular-nums w-14 text-right">{s2} ms</span>
        </label>
        <div>
          <button type="button" className="px-3 py-1 rounded-full border bg-gray-50 font-semibold" onClick={reset}>Reset</button>
        </div>
      </div>

      <p className="text-sm mt-3">
        {first && !first.stimulusResponse ? (
          <>
            <b>AP 1:</b> APD {first.apd !== null ? first.apd.toFixed(0) : '–'} ms
            {est !== null && <span className="text-gray-500"> (estimate τ<sub>close</sub>·ln(τ<sub>out</sub>/4τ<sub>in</sub>) = {est.toFixed(0)} ms)</span>}
          </>
        ) : (
          <b>No action potential: S1 (amplitude 1, 1 ms) does not reach a plateau.</b>
        )}
        {s2On && (
          <>
            {' · '}
            <b>S2:</b>{' '}
            {!s2Beat
              ? 'no response (v stays below 0.5)'
              : <>APD {s2Beat.apd !== null ? s2Beat.apd.toFixed(0) : '–'} ms → {s2Beat.stimulusResponse ? 'stimulus response only' : 'captured'}{' '}
                  <span className="text-gray-500">(the Cell tab's rule: an S2 counts when its APD is at least half the first)</span></>}
          </>
        )}
      </p>
    </div>
  );
};

export default PhasePlane;
