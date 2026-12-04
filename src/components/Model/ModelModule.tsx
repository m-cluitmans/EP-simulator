import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../store';
import ModelAdvanced from './ModelAdvanced';
import ModelEquations from './ModelEquations';
import MembraneSchematic from './MembraneSchematic';
import TermByTermPlot from './TermByTermPlot';
import PhasePlane from './PhasePlane';
import { Card, Focus, Frac, MC, Tau } from './modelStyle';

const math = { fontFamily: '"Cambria Math", "STIX Two Math", Cambria, Georgia, serif' };

/** A display equation on its own line. */
const Eq: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="my-2 text-lg leading-loose" style={math}>{children}</div>
);

const C: React.FC<{ c: string; children: React.ReactNode }> = ({ c, children }) => <span style={{ color: c }}>{children}</span>;
const h = <i style={{ color: MC.gate }}>h</i>;
const v = <i>v</i>;

/** The five-point stencil: the current a cell receives from its four neighbours. */
const Stencil: React.FC = () => {
  const cells: React.ReactNode[] = [];
  const s = 54;
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 5; c++) {
      const center = r === 2 && c === 2;
      const nb = (Math.abs(r - 2) + Math.abs(c - 2)) === 1;
      cells.push(
        <rect key={`${r}-${c}`} x={20 + c * s} y={20 + r * s} width={s - 4} height={s - 4} rx={6}
          fill={center ? MC.jinSoft : nb ? MC.joutSoft : '#f3f2ee'} stroke={center ? MC.jin : nb ? MC.jout : MC.grid} strokeWidth={center ? 2.5 : 1.5} />
      );
    }
  const cx = 20 + 2 * s + (s - 4) / 2;
  return (
    <svg viewBox="0 0 330 330" className="w-full max-w-[300px] h-auto" role="img" aria-label="Five-point stencil: a cell exchanges current with its four neighbours">
      {cells}
      <text x={cx} y={cx + 6} textAnchor="middle" fontSize={16} fontWeight={700}>v<tspan dy={4} fontSize={11}>i,j</tspan></text>
      {[[0, -1, 'N'], [0, 1, 'S'], [-1, 0, 'W'], [1, 0, 'E']].map(([dx, dy, l]) => (
        <text key={l as string} x={cx + (dx as number) * s} y={cx + (dy as number) * s + 6} textAnchor="middle" fontSize={15} fill={MC.jout}>v<tspan dy={4} fontSize={11}>{l}</tspan></text>
      ))}
    </svg>
  );
};

/**
 * The Model tab: the Mitchell-Schaeffer equations colour-coded by term, the membrane
 * they describe, one action potential term by term, an interactive phase plane, what
 * follows from the equations, the parameters, and the step from cell to tissue.
 */
const ModelModule: React.FC = () => {
  const [focus, setFocus] = useState<Focus>(null);
  const advanced = useSelector((state: RootState) => state.ui.advanced);
  return (
    <div className="p-4 space-y-6">
      <div>
        <h2 className="text-2xl font-bold mb-2">The model: Mitchell–Schaeffer</h2>
        <p className="text-gray-700 max-w-4xl">
          Every simulation in this app runs the same two equations (Mitchell and Schaeffer, 2003): one for the
          membrane voltage <i>v</i> and one for a gate <i>h</i>. They have two currents instead of the dozens in a real cell,
          but they produce a threshold, a plateau, repolarization and a refractory period, and in tissue a travelling wave.
          This page shows where each of those comes from. Hover over a term of the equations to see it in the other pictures.
        </p>
      </div>

      <Card title="Two variables, two currents">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
          <div>
            <ModelEquations focus={focus} setFocus={setFocus} />
            <ul className="mt-3 text-sm space-y-1 list-disc pl-5 text-gray-700">
              <li><b style={{ color: MC.jin }}>{h}·v²(1 − v)/τ<sub>in</sub></b>: the inward current. v² makes it negligible near rest, so a small push dies out and a larger one runs away: a threshold. (1 − v) stops the rise at 1.</li>
              <li><b style={{ color: MC.jout }}>−v/τ<sub>out</sub></b>: the outward current, always pulling v back to rest, harder the higher v is. It has no gate and never changes its form.</li>
              <li><b style={{ color: MC.gate }}>{h}</b>: how much of the inward current is available (1 = all, 0 = none). It is not a voltage-dependent gate as in Hodgkin–Huxley: it only switches between closing and recovering at v<sub>gate</sub>.</li>
              <li><b style={{ color: MC.stim }}>J<sub>stim</sub></b>: the S1 or S2 pulse, a current added to dv/dt (amplitude 1 per ms, 1 ms long by default).</li>
              <li>No ions and no mV: v runs from 0 (rest) to 1 (fully excited), time is in ms.</li>
            </ul>
          </div>
          <MembraneSchematic focus={focus} />
        </div>
      </Card>

      <Card title="One action potential, term by term">
        <TermByTermPlot focus={focus} />
      </Card>

      <Card title="The phase plane">
        <p className="text-sm text-gray-700 mb-2 max-w-5xl">
          Each point is a state (<i>v</i>, <i>h</i>) of the cell. On the <b style={{ color: MC.jin }}>red curve</b> (the v-nullcline)
          J<sub>in</sub> and J<sub>out</sub> cancel. Inside it (shaded) J<sub>in</sub> wins and <i>v</i> rises; outside it <i>v</i> falls.
          Left of the green dashed line (<i>v</i> &lt; <i>v</i><sub>gate</sub>) <i>h</i> recovers, right of it <i>h</i> closes.
          Press Play to follow the cell, change a parameter, or add an S2.
        </p>
        <PhasePlane />
      </Card>

      <Card title="What follows from the equations">
        <p className="text-sm text-gray-700 mb-3 max-w-4xl">
          Because <i>h</i> changes much more slowly than <i>v</i> (τ<sub>close</sub>, τ<sub>open</sub> ≫ τ<sub>in</sub>, τ<sub>out</sub>),
          you can treat <i>h</i> as fixed and ask where <i>v</i> goes. These are approximations; the app's measurements come from the full simulation.
        </p>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-4 text-sm">
          <div>
            <h4 className="font-semibold">1. Fixed points of v at a given h</h4>
            <Eq>
              <C c={MC.jin}><Frac num={<span>{h}<i>v</i>²(1 − <i>v</i>)</span>} den={<Tau s="in" />} /></C> = <C c={MC.jout}><Frac num={v} den={<Tau s="out" />} /></C>
              <span className="mx-2">⇒</span> <i>v</i> = 0 or <i>v</i>(1 − <i>v</i>) = <Frac num={<Tau s="in" />} den={<span>{h}<Tau s="out" /></span>} />
            </Eq>
            <p>Rest (<i>v</i> = 0) always exists. The two other roots are the <b>threshold</b> (lower) and the <b>plateau</b> (upper): the red curve in the phase plane.</p>
          </div>
          <div>
            <h4 className="font-semibold">2. The threshold</h4>
            <Eq>
              <i>v</i><sub>th</sub> = ½(1 − √(1 − 4τ<sub>in</sub>/(<i>h</i> τ<sub>out</sub>))) ≈ τ<sub>in</sub>/τ<sub>out</sub> at <i>h</i> = 1
            </Eq>
            <p>A stimulus must push <i>v</i> past <i>v</i><sub>th</sub>. A 1 ms pulse of amplitude A raises <i>v</i> by about A, so the smallest S1 that fires is close to <i>v</i><sub>th</sub>. Compare with the Cell tab's <i>Minimum S1 amplitude that fires</i>.</p>
          </div>
          <div>
            <h4 className="font-semibold">3. The fold: why the cell repolarizes</h4>
            <Eq>
              <i>v</i>(1 − <i>v</i>) ≤ ¼ <span className="mx-2">⇒</span> a plateau exists only while {h} ≥ <i>h</i><sub>fold</sub> = 4τ<sub>in</sub>/τ<sub>out</sub>
            </Eq>
            <p>On the plateau <i>h</i> closes. When it passes <i>h</i><sub>fold</sub> the plateau and the threshold merge and disappear, and <i>v</i> must fall to rest. Repolarization is not triggered by the outward current growing; the inward current runs out.</p>
          </div>
          <div>
            <h4 className="font-semibold">4. The APD</h4>
            <Eq>
              {h}(t) = e<sup>−t/τ<sub>close</sub></sup> reaches <i>h</i><sub>fold</sub> at <i>t</i> = τ<sub>close</sub> ln(τ<sub>out</sub>/(4τ<sub>in</sub>))
            </Eq>
            <p>This is the APD estimate of the paper. It grows in proportion to τ<sub>close</sub> and only with the logarithm of τ<sub>out</sub>/τ<sub>in</sub>. The measured APD is somewhat longer, because <i>v</i> falls slowly just after the fold.</p>
          </div>
          <div>
            <h4 className="font-semibold">5. Recovery and the refractory period</h4>
            <Eq>
              below <i>v</i><sub>gate</sub>: {h}(t) = 1 − (1 − <i>h</i><sub>0</sub>) e<sup>−t/τ<sub>open</sub></sup>
            </Eq>
            <p>A new action potential needs <i>h</i> above <i>h</i><sub>fold</sub> again, and a full-length one needs <i>h</i> close to 1. So excitability returns gradually, set by τ<sub>open</sub>, and only after <i>v</i> has dropped below <i>v</i><sub>gate</sub>.</p>
          </div>
          <div>
            <h4 className="font-semibold">6. A premature beat is shorter</h4>
            <Eq>
              APD(S2) ≈ τ<sub>close</sub> ln(<i>h</i><sub>S2</sub>/<i>h</i><sub>fold</sub>)
            </Eq>
            <p>An S2 starts the plateau with <i>h</i> = <i>h</i><sub>S2</sub> &lt; 1 instead of 1, so it reaches the fold sooner: the earlier the S2, the shorter its action potential (APD restitution). Try it with the S2 in the phase plane.</p>
          </div>
        </div>
      </Card>

      <Card title="The parameters">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left border-b">
                <th className="py-1 pr-4">Parameter</th><th className="py-1 pr-4">Default</th><th className="py-1 pr-4">In the equations</th><th className="py-1">Closest real counterpart</th>
              </tr>
            </thead>
            <tbody className="align-top">
              <tr className="border-b"><td className="py-1 pr-4 font-bold" style={{ color: MC.jin }}>τ<sub>in</sub></td><td className="pr-4">0.3 ms</td><td className="pr-4">Size of the inward current: sets the threshold (≈ τ<sub>in</sub>/τ<sub>out</sub>), the upstroke and, through the fold, the APD.</td><td>Fast Na⁺ current (I<sub>Na</sub>)</td></tr>
              <tr className="border-b"><td className="py-1 pr-4 font-bold" style={{ color: MC.jout }}>τ<sub>out</sub></td><td className="pr-4">6 ms</td><td className="pr-4">Size of the outward current: the other half of the threshold and the fold.</td><td>K⁺ currents (I<sub>Kr</sub>, I<sub>Ks</sub>, I<sub>K1</sub>), lumped and ungated</td></tr>
              <tr className="border-b"><td className="py-1 pr-4 font-bold" style={{ color: MC.gate }}>τ<sub>close</sub></td><td className="pr-4">80 ms</td><td className="pr-4">How fast <i>h</i> closes during the action potential.</td><td>How long the plateau currents (Ca²⁺, late Na⁺) hold out</td></tr>
              <tr className="border-b"><td className="py-1 pr-4 font-bold" style={{ color: MC.gate }}>τ<sub>open</sub></td><td className="pr-4">120 ms</td><td className="pr-4">How fast <i>h</i> recovers after the action potential.</td><td>Recovery from inactivation of the Na⁺ channels</td></tr>
              <tr><td className="py-1 pr-4 font-bold" style={{ color: MC.gate }}>v<sub>gate</sub></td><td className="pr-4">0.13</td><td className="pr-4">The voltage at which <i>h</i> switches from closing to recovering. Not the threshold.</td><td>None: real gates change gradually with voltage</td></tr>
            </tbody>
          </table>
        </div>
        <p className="text-sm text-gray-600 mt-2">The paper uses τ<sub>close</sub> = 150 ms; the app uses 80 ms so that a re-entry fits on the 100 × 100 grid.</p>
      </Card>

      <Card title="From cell to tissue">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
          <div className="md:col-span-2 text-sm">
            <Eq>
              <Frac num={<span>∂<i>v</i></span>} den={<span>∂<i>t</i></span>} /> = <span className="font-bold">D∇²<i>v</i></span> + <C c={MC.jin}>J<sub>in</sub></C> + <C c={MC.jout}>J<sub>out</sub></C> + <C c={MC.stim}>J<sub>stim</sub></C>
            </Eq>
            <Eq>
              D∇²<i>v</i> ≈ D (<i>v</i><sub>N</sub> + <i>v</i><sub>S</sub> + <i>v</i><sub>E</sub> + <i>v</i><sub>W</sub> − 4<i>v</i><sub>i,j</sub>)
            </Eq>
            <p className="mt-2">
              In the Tissue and Arrhythmia tabs every grid cell runs the same two equations, plus one term: the current it exchanges
              with its four neighbours through gap junctions, D times the voltage differences. An excited neighbour pushes a resting
              cell past its threshold, which then excites its own neighbours: a travelling wave. D stands for the coupling. At the
              edges of the tissue and around scar or fibrosis no current flows.
            </p>
          </div>
          <Stencil />
        </div>
      </Card>

      <Card title="What the model leaves out">
        <ul className="text-sm list-disc pl-5 space-y-1 text-gray-700">
          <li>Separate ions and channels: no Na⁺, Ca²⁺ or K⁺ currents, no concentrations, no mV. Links to drugs and channelopathies are analogies.</li>
          <li>Early and delayed afterdepolarizations: the model cannot make its own triggers. Here a trigger is always a stimulus you give.</li>
          <li>Calcium handling and contraction.</li>
          <li>Anatomy and fibre direction: the tissue is a flat, isotropic sheet.</li>
        </ul>
        <p className="text-sm text-gray-600 mt-2">
          Reference: Mitchell CC, Schaeffer DG. A two-current model for the dynamics of cardiac membrane. Bulletin of Mathematical Biology 2003;65:767–793.
        </p>
      </Card>

      {advanced && <ModelAdvanced />}
    </div>
  );
};

export default ModelModule;
