import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MsCellParams } from '../../models/MitchellSchaefferModel';
import {
  curvePoints,
  dynamicPoint,
  prepareS1S2,
  referenceApdOf,
  restitutionCsv,
  RestitutionPoint,
  RestitutionProtocol,
  RestitutionResult,
  s1s2Point,
  summarize,
  sweepIntervals,
} from '../../models/restitution';
import { Slider, Tip, TipLabel } from '../Shared/Controls';

interface RestitutionPanelProps {
  /** The Cell tab's current model parameters. */
  params: MsCellParams;
  /** The Cell tab's S1 and S2 pulse settings. */
  s1: { amplitude: number; duration: number; start: number };
  s2: { amplitude: number; duration: number };
}

const tip = (title: string, content: string): Tip => ({ title, content });

const tips = {
  protocol: tip(
    'Restitution protocol',
    'S1-S2: pace a train of S1 pulses, then one premature S2 at a range of coupling intervals. Dynamic: pace a train at each cycle length and measure the last beats (steady state).'
  ),
  bcl: tip('Basic cycle length (BCL, ms)', 'The time between two S1 pulses of the train.'),
  beats: tip('Number of S1 pulses', 'How many S1 pulses before the measurement. More pulses bring the cell closer to steady state.'),
  di: tip(
    'Diastolic interval (DI, ms)',
    'From the end of the previous action potential (v down through 0.1) to the upstroke of this one (v up through 0.5).'
  ),
  slope: tip(
    'Restitution slope',
    'Slope of APD against DI between neighbouring points. Where it is steeper than 1, a small change in DI gives a larger change in the next APD, so beat-to-beat differences can grow (alternans).'
  ),
  withResponses: tip(
    'Stimulus responses in the curve',
    'Near the refractory period an S2 gives a graded, short response. The app counts it as a stimulus response, not an action potential, when its APD is under half the first APD. Including those points changes the steepest slope a lot: the rule you choose is part of the result.'
  ),
  erp: tip(
    'Effective refractory period (ERP, ms)',
    'The shortest coupling interval at which the S2 still captured (a full action potential, not a stimulus response), at this BCL.'
  ),
};

const colours = { captured: '#1f6fd1', previous: '#d8452f', 'stimulus response': '#9aa0a8', axis: '#4b5563', grid: '#e5e7eb' };

/** APD against DI, with the slope-1 point marked. */
const RestitutionPlot: React.FC<{ result: RestitutionResult; withResponses: boolean }> = ({ result, withResponses }) => {
  const W = 560;
  const H = 320;
  const m = { l: 52, r: 16, t: 14, b: 44 };
  const plotted = curvePoints(result.protocol, result.points, withResponses);
  const slope = withResponses ? result.slopeAll : result.slope;
  if (plotted.length === 0) {
    return <p className="text-sm text-gray-600">No action potentials with a measurable DI in this sweep: widen the range.</p>;
  }
  const maxDi = Math.max(50, ...plotted.map((p) => p.di)) * 1.05;
  const minDi = Math.min(0, ...plotted.map((p) => p.di));
  const maxApd = Math.max(...plotted.map((p) => p.apd), result.referenceApd ?? 0) * 1.08;
  const x = (di: number) => m.l + ((di - minDi) / (maxDi - minDi)) * (W - m.l - m.r);
  const y = (apd: number) => H - m.b - (apd / maxApd) * (H - m.t - m.b);
  const ticks = (max: number) => {
    const step = max > 600 ? 200 : max > 300 ? 100 : 50;
    return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  };
  const onCurve = (k: string) => k === 'captured' || (withResponses && k === 'stimulus response');
  const line = plotted
    .filter((p) => onCurve(p.kind))
    .sort((a, b) => a.di - b.di)
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.di).toFixed(1)},${y(p.apd).toFixed(1)}`)
    .join(' ');
  const s1 = slope.diAtSlopeOne;
  let s1Apd: number | null = null;
  if (s1 !== null) {
    const sorted = plotted.filter((p) => onCurve(p.kind)).sort((a, b) => a.di - b.di);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].di >= s1) {
        const a = sorted[i - 1];
        const b = sorted[i];
        s1Apd = a.apd + ((b.apd - a.apd) * (s1 - a.di)) / (b.di - a.di || 1);
        break;
      }
    }
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-w-[640px]" role="img" aria-label="APD restitution curve: APD against diastolic interval">
      {ticks(maxDi).filter((t) => t >= minDi).map((t) => (
        <g key={`x${t}`}>
          <line x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} stroke={colours.grid} />
          <text x={x(t)} y={H - m.b + 16} textAnchor="middle" fontSize={11} fill={colours.axis}>{t}</text>
        </g>
      ))}
      {ticks(maxApd).map((t) => (
        <g key={`y${t}`}>
          <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke={colours.grid} />
          <text x={m.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={colours.axis}>{t}</text>
        </g>
      ))}
      <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} stroke={colours.axis} />
      <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} stroke={colours.axis} />
      <text x={(m.l + W - m.r) / 2} y={H - 8} textAnchor="middle" fontSize={12} fill={colours.axis}>DI (ms)</text>
      <text x={14} y={(m.t + H - m.b) / 2} textAnchor="middle" fontSize={12} fill={colours.axis} transform={`rotate(-90 14 ${(m.t + H - m.b) / 2})`}>APD (ms)</text>
      {line && <path d={line} fill="none" stroke={colours.captured} strokeWidth={1.5} opacity={0.6} />}
      {s1 !== null && s1Apd !== null && (
        <g>
          <line x1={x(s1 - 60)} y1={y(s1Apd - 60)} x2={x(s1 + 60)} y2={y(s1Apd + 60)} stroke="#111" strokeDasharray="5 4" />
          <circle cx={x(s1)} cy={y(s1Apd)} r={5} fill="none" stroke="#111" strokeWidth={1.5} />
          <text x={x(s1) + 8} y={y(s1Apd) + 16} fontSize={11}>slope 1</text>
        </g>
      )}
      {plotted.map((p, i) => (
        <circle key={i} cx={x(p.di)} cy={y(p.apd)} r={3.5}
          fill={colours[p.kind]} />
      ))}
    </svg>
  );
};

function describePoint(p: RestitutionPoint, dyn: boolean): string {
  if (dyn) {
    if (p.pattern === '2:1') return '2:1 block (every other pulse captures)';
    if (p.pattern === 'irregular') return 'irregular';
    if (p.pattern === 'alternans') return 'alternans';
    return '1:1';
  }
  return p.response;
}

const fmt = (x: number | null | undefined) => (x === null || x === undefined ? '–' : x.toFixed(1));

/**
 * Advanced mode, Cell tab: build an APD restitution curve. Runs the sweep point by point
 * so the page stays responsive, and can be cancelled.
 */
const RestitutionPanel: React.FC<RestitutionPanelProps> = ({ params, s1, s2 }) => {
  const [kind, setKind] = useState<'s1s2' | 'dynamic'>('s1s2');
  const [bcl, setBcl] = useState(400);
  const [beats, setBeats] = useState(10);
  const [ciFrom, setCiFrom] = useState(100);
  const [ciTo, setCiTo] = useState(450);
  const [ciStep, setCiStep] = useState(10);
  const [bclFrom, setBclFrom] = useState(600);
  const [bclTo, setBclTo] = useState(120);
  const [bclStep, setBclStep] = useState(10);
  const [dynBeats, setDynBeats] = useState(20);
  const [result, setResult] = useState<RestitutionResult | null>(null);
  const [resultParams, setResultParams] = useState<MsCellParams | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [withResponses, setWithResponses] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => () => { cancelRef.current = true; }, []);

  const protocol: RestitutionProtocol = useMemo(
    () =>
      kind === 's1s2'
        ? { kind, s1, bcl, beats, s2, ciFrom, ciTo, ciStep }
        : { kind, s1, beats: dynBeats, bclFrom, bclTo, bclStep },
    [kind, s1, s2, bcl, beats, ciFrom, ciTo, ciStep, dynBeats, bclFrom, bclTo, bclStep]
  );
  const nPoints = sweepIntervals(protocol).length;

  const run = async () => {
    cancelRef.current = false;
    const p = { ...params };
    const pr = protocol;
    const intervals = sweepIntervals(pr);
    const points: RestitutionPoint[] = [];
    setProgress(0);
    const pause = () => new Promise((r) => setTimeout(r, 0));
    await pause();
    let referenceApd: number | null;
    let lastS1Apd: number | null = null;
    if (pr.kind === 's1s2') {
      const prep = prepareS1S2(p, pr);
      referenceApd = prep.referenceApd;
      lastS1Apd = prep.lastS1Apd;
      for (let i = 0; i < intervals.length; i++) {
        if (cancelRef.current) { setProgress(null); return; }
        points.push(s1s2Point(prep, intervals[i]));
        setProgress((i + 1) / intervals.length);
        await pause();
      }
    } else {
      referenceApd = referenceApdOf(p, pr.s1);
      for (let i = 0; i < intervals.length; i++) {
        if (cancelRef.current) { setProgress(null); return; }
        points.push(dynamicPoint(p, pr, intervals[i], referenceApd));
        setProgress((i + 1) / intervals.length);
        await pause();
      }
    }
    setResult(summarize(pr, points, referenceApd, lastS1Apd));
    setResultParams(p);
    setProgress(null);
  };

  const download = () => {
    if (!result || !resultParams) return;
    const blob = new Blob([restitutionCsv(result, resultParams)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `restitution-${result.protocol.kind}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const running = progress !== null;
  const dyn = result?.protocol.kind === 'dynamic';
  const shownSlope = result ? (withResponses && result.protocol.kind === 's1s2' ? result.slopeAll : result.slope) : null;
  const stale = result !== null && resultParams !== null && JSON.stringify(resultParams) !== JSON.stringify(params);

  return (
    <div className="bg-white rounded-lg shadow-lg p-4 mb-6 border-t-4 border-primary/60" aria-label="Restitution tool">
      <h3 className="text-lg font-semibold mb-1">Restitution <span className="text-xs font-normal text-primary align-middle ml-1">Advanced</span></h3>
      <p className="text-sm text-gray-600 mb-3">
        How does the APD depend on the time the cell had to recover (the diastolic interval, DI)? Uses the model
        parameters and the S1 and S2 pulse settings on the left.
      </p>

      <div className="flex gap-4 mb-3 text-sm">
        <TipLabel tip={tips.protocol} className="font-medium text-gray-700">Protocol</TipLabel>
        <label className="flex items-center gap-1">
          <input type="radio" name="rest-kind" checked={kind === 's1s2'} onChange={() => setKind('s1s2')} /> S1–S2
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" name="rest-kind" checked={kind === 'dynamic'} onChange={() => setKind('dynamic')} /> Dynamic
        </label>
      </div>

      {kind === 's1s2' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
          <Slider id="rest-bcl" label="S1 cycle length (BCL)" value={bcl} min={150} max={1000} step={10} unit="ms" tip={tips.bcl} onChange={setBcl} />
          <Slider id="rest-beats" label="S1 pulses before S2" value={beats} min={1} max={30} step={1} unit="" tip={tips.beats} onChange={setBeats} />
          <Slider id="rest-ci-from" label="S2 coupling interval from" value={ciFrom} min={50} max={1000} step={5} unit="ms" onChange={setCiFrom} />
          <Slider id="rest-ci-to" label="to" value={ciTo} min={50} max={1000} step={5} unit="ms" onChange={setCiTo} />
          <Slider id="rest-ci-step" label="in steps of" value={ciStep} min={1} max={50} step={1} unit="ms" onChange={setCiStep}
            hint="Coupling interval: S2 start minus the start of the last S1." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
          <Slider id="rest-bcl-from" label="BCL from" value={bclFrom} min={60} max={1000} step={5} unit="ms" onChange={setBclFrom} />
          <Slider id="rest-bcl-to" label="to" value={bclTo} min={60} max={1000} step={5} unit="ms" onChange={setBclTo} />
          <Slider id="rest-bcl-step" label="in steps of" value={bclStep} min={1} max={50} step={1} unit="ms" onChange={setBclStep} />
          <Slider id="rest-dyn-beats" label="S1 pulses per BCL" value={dynBeats} min={4} max={60} step={1} unit="" tip={tips.beats} onChange={setDynBeats} />
        </div>
      )}

      <div className="flex items-center gap-3 mt-4">
        <button
          type="button"
          onClick={run}
          disabled={running || nPoints === 0}
          className="bg-primary text-white px-4 py-2 rounded hover:bg-blue-700 disabled:bg-gray-300"
        >
          Run sweep ({nPoints} {nPoints === 1 ? 'point' : 'points'})
        </button>
        {running && (
          <>
            <div className="flex-1 h-2 bg-gray-200 rounded" role="progressbar" aria-valuenow={Math.round((progress ?? 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-2 bg-primary rounded" style={{ width: `${(progress ?? 0) * 100}%` }} />
            </div>
            <button type="button" className="text-sm underline" onClick={() => { cancelRef.current = true; }}>Cancel</button>
          </>
        )}
        {result && !running && (
          <button type="button" onClick={download} className="ml-auto border border-primary text-primary px-3 py-2 rounded hover:bg-blue-50 text-sm">
            Download CSV
          </button>
        )}
      </div>

      {result && (
        <div className={`mt-4 ${running ? 'opacity-50' : ''}`}>
          {stale && <p className="text-xs text-amber-700 mb-2">The model parameters changed since this sweep. Run it again to update.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3 text-sm">
            <div className="bg-gray-50 p-2 rounded">
              <TipLabel tip={tips.slope} className="text-gray-500">Steepest slope</TipLabel>
              <div className="text-lg font-semibold">
                {shownSlope!.max === null ? '–' : `${shownSlope!.max.toFixed(2)} at DI ${shownSlope!.maxAtDi?.toFixed(0)} ms`}
              </div>
            </div>
            <div className="bg-gray-50 p-2 rounded">
              <TipLabel tip={tips.slope} className="text-gray-500">Slope falls through 1 at</TipLabel>
              <div className="text-lg font-semibold">
                {shownSlope!.max === null ? '–' : shownSlope!.diAtSlopeOne === null ? (shownSlope!.max < 1 ? 'stays below 1' : 'not in range') : `DI ${shownSlope!.diAtSlopeOne.toFixed(0)} ms`}
              </div>
            </div>
            {result.protocol.kind === 's1s2' ? (
              <div className="bg-gray-50 p-2 rounded">
                <TipLabel tip={tips.erp} className="text-gray-500">ERP at this BCL</TipLabel>
                <div className="text-lg font-semibold">{result.erp === null ? 'no S2 captured' : `${result.erp} ms`}</div>
              </div>
            ) : (
              <div className="bg-gray-50 p-2 rounded">
                <span className="text-gray-500">Patterns</span>
                <div className="text-sm">
                  {(['alternans', '2:1'] as const).map((pat) => {
                    const at = result.points.filter((p) => p.pattern === pat).map((p) => p.interval);
                    return <div key={pat}>{pat}: {at.length === 0 ? 'none' : `BCL ${Math.min(...at)}–${Math.max(...at)} ms`}</div>;
                  })}
                </div>
              </div>
            )}
          </div>

          {result.protocol.kind === 's1s2' && shownSlope && (
            <label className="flex items-center gap-2 text-sm mb-2">
              <input type="checkbox" checked={withResponses} onChange={(e) => setWithResponses(e.target.checked)} />
              <TipLabel tip={tips.withResponses}>Include the stimulus responses in the curve and the slope</TipLabel>
            </label>
          )}
          <RestitutionPlot result={result} withResponses={withResponses && result.protocol.kind === 's1s2'} />
          <p className="text-xs text-gray-600 mt-1">
            {dyn
              ? 'Blue: the last beat at each BCL. Red: the beat before it, where the APD alternates. BCLs with 2:1 block or an irregular pattern are only in the table.'
              : `Blue: S2 captured.${withResponses ? ` Grey: stimulus response (APD under half of the first APD, ${fmt(result.referenceApd)} ms).` : ''} Coupling intervals with no response${withResponses ? '' : ' or only a stimulus response'} are only in the table.`}
            {result.protocol.kind === 's1s2' && result.lastS1Apd !== null && ` APD of the last S1 beat: ${fmt(result.lastS1Apd)} ms.`}
          </p>

          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-primary">Table ({result.points.length} points)</summary>
            <div className="max-h-64 overflow-y-auto mt-2">
              <table className="text-sm">
                <thead>
                  <tr className="text-left text-gray-600">
                    <th className="pr-5">{dyn ? 'BCL (ms)' : 'Coupling interval (ms)'}</th>
                    <th className="pr-5">{dyn ? 'Pattern' : 'S2 response'}</th>
                    <th className="pr-5"><TipLabel tip={tips.di}>DI (ms)</TipLabel></th>
                    <th className="pr-5">APD (ms)</th>
                    {dyn && <th className="pr-5">Beat before: DI / APD</th>}
                  </tr>
                </thead>
                <tbody>
                  {result.points.map((p) => (
                    <tr key={p.interval} className={p.response === 'captured' ? '' : 'text-gray-500'}>
                      <td className="pr-5">{p.interval}</td>
                      <td className="pr-5">{describePoint(p, !!dyn)}</td>
                      <td className="pr-5">{fmt(p.di)}</td>
                      <td className="pr-5">{fmt(p.apd)}</td>
                      {dyn && <td className="pr-5">{p.pattern === 'alternans' ? `${fmt(p.previousDi)} / ${fmt(p.previousApd)}` : ''}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      )}
    </div>
  );
};

export default RestitutionPanel;
