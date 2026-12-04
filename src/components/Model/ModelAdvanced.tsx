import React from 'react';
import { Card, Frac, MC } from './modelStyle';

const math = { fontFamily: '"Cambria Math", "STIX Two Math", Cambria, Georgia, serif' };

const Eq: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="my-2 text-lg leading-loose" style={math}>{children}</div>
);

const C: React.FC<{ c: string; children: React.ReactNode }> = ({ c, children }) => <span style={{ color: c }}>{children}</span>;
const h = <i style={{ color: MC.gate }}>h</i>;

/** The gate h as a two-state channel: closed (inactivated) ⇄ available, rates switched by v. */
const TwoStateDiagram: React.FC = () => (
  <svg viewBox="0 0 420 190" className="w-full max-w-[420px] h-auto" role="img"
    aria-label="Two-state diagram: available and inactivated, with rate 1 over tau open below v gate and 1 over tau close above it">
    <defs>
      <marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill={MC.gate} />
      </marker>
    </defs>
    <rect x="20" y="60" width="130" height="64" rx="12" fill={MC.gateSoft} stroke={MC.gate} strokeWidth="2" />
    <text x="85" y="88" textAnchor="middle" fontSize="15" fontWeight="700" fill={MC.gate}>available</text>
    <text x="85" y="109" textAnchor="middle" fontSize="13" fill={MC.v}>fraction h</text>
    <rect x="270" y="60" width="130" height="64" rx="12" fill="#f3f2ee" stroke={MC.muted} strokeWidth="2" />
    <text x="335" y="88" textAnchor="middle" fontSize="15" fontWeight="700" fill={MC.muted}>inactivated</text>
    <text x="335" y="109" textAnchor="middle" fontSize="13" fill={MC.v}>fraction 1 − h</text>
    <path d="M155,74 C200,40 225,40 265,74" fill="none" stroke={MC.gate} strokeWidth="2" markerEnd="url(#ah)" />
    <path d="M265,112 C225,146 200,146 155,112" fill="none" stroke={MC.gate} strokeWidth="2" markerEnd="url(#ah)" />
    <text x="210" y="30" textAnchor="middle" fontSize="14" fill={MC.v}>1/τ<tspan dy="4" fontSize="10">close</tspan><tspan dy="-4"> if v ≥ v</tspan><tspan dy="4" fontSize="10">gate</tspan></text>
    <text x="210" y="172" textAnchor="middle" fontSize="14" fill={MC.v}>1/τ<tspan dy="4" fontSize="10">open</tspan><tspan dy="-4"> if v &lt; v</tspan><tspan dy="4" fontSize="10">gate</tspan></text>
  </svg>
);

/**
 * Advanced-mode sections of the Model tab (MSB1007): the gate as the simplest Markov
 * model, Mitchell-Schaeffer against Hodgkin-Huxley, what each measurement tells you
 * about the parameters, and how the app's quantities translate to openCARP.
 */
const ModelAdvanced: React.FC = () => (
  <>
    <div className="pt-2">
      <h2 className="text-2xl font-bold mb-1">Advanced: the model in context</h2>
      <p className="text-gray-700 max-w-4xl">
        Where this two-variable model sits among the channel models of a full ionic model, what you can learn about its
        parameters from measurements, and how the app's quantities translate to openCARP.
      </p>
    </div>

    <Card title="The gate as a two-state channel">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
        <div className="text-sm text-gray-800 space-y-2">
          <p>
            Read {h} as the fraction of inward-current channels that are <b>available</b>; the rest are <b>inactivated</b>.
            A channel moves between the two states with a rate that depends only on the voltage:
          </p>
          <Eq>
            <Frac num={<span>d{h}</span>} den="dt" /> = α(<i>v</i>)(1 − {h}) − β(<i>v</i>) {h}
          </Eq>
          <p>
            In Mitchell–Schaeffer the rates simply switch at <i>v</i><sub>gate</sub>: α = 1/τ<sub>open</sub>, β = 0 below it, and
            α = 0, β = 1/τ<sub>close</sub> above it. That gives exactly the gate equation of the model. This is a <b>Markov model</b>{' '}
            with two states, and the ODE is its master equation: the change of the occupancy of a state is the flow in minus the flow out.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li><b>Hodgkin–Huxley gates</b> (m, h, n) are the same two-state scheme with rates that change smoothly with voltage, α(V) and β(V), so a gate has a steady state x<sub>∞</sub> = α/(α+β) and a time constant τ<sub>x</sub> = 1/(α+β) at every voltage.</li>
            <li><b>Markov channel models</b> have more states (several closed, open, inactivated) and one ODE per state. Their structure follows the channel's biophysics, and the rates are fitted to patch-clamp data.</li>
            <li>The <b>patient-state Markov models</b> of population studies are a different thing: discrete time steps and states of a patient (healthy, ill, dead), not of a channel. The arithmetic of flows between states is the same.</li>
          </ul>
        </div>
        <TwoStateDiagram />
      </div>
    </Card>

    <Card title="Mitchell–Schaeffer against Hodgkin–Huxley">
      <div className="text-sm text-gray-800 space-y-2 max-w-5xl">
        <p>Every ionic model starts from the membrane equation: the membrane is a capacitor and the ion currents charge or discharge it.</p>
        <Eq>
          C<sub>m</sub> <Frac num="dV" den="dt" /> = −(I<sub>Na</sub> + I<sub>K</sub> + I<sub>Ca</sub> + …) + I<sub>stim</sub>,&nbsp;&nbsp;
          I<sub>X</sub> = g<sub>X</sub> · (gates) · (V − E<sub>X</sub>)
        </Eq>
        <p>Mitchell–Schaeffer divides by C<sub>m</sub>, scales V to 0–1 and keeps two lumped currents:</p>
      </div>
      <div className="overflow-x-auto mt-2">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left border-b">
              <th className="py-1 pr-4">Mitchell–Schaeffer</th><th className="py-1 pr-4">Hodgkin–Huxley / ten Tusscher</th><th className="py-1">What is kept, what is lost</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-b">
              <td className="py-1 pr-4"><C c={MC.jin}><b>J<sub>in</sub> = {h}v²(1 − v)/τ<sub>in</sub></b></C></td>
              <td className="pr-4">I<sub>Na</sub> = g<sub>Na</sub>m³h(V − E<sub>Na</sub>)</td>
              <td>v² plays the role of the fast activation m³ (negligible at rest, large once v rises); (1 − v) of the driving force; {h} of inactivation. Lost: separate activation kinetics, the Na⁺ concentration.</td>
            </tr>
            <tr className="border-b">
              <td className="py-1 pr-4"><C c={MC.jout}><b>J<sub>out</sub> = −v/τ<sub>out</sub></b></C></td>
              <td className="pr-4">I<sub>Kr</sub>, I<sub>Ks</sub>, I<sub>K1</sub>, I<sub>to</sub></td>
              <td>One ungated outward leak instead of several gated K⁺ currents. So no I<sub>Kr</sub>/I<sub>Ks</sub> difference, which is exactly what LQT1 and LQT2 change.</td>
            </tr>
            <tr className="border-b">
              <td className="py-1 pr-4"><C c={MC.gate}><b>τ<sub>close</sub></b></C> (plateau length)</td>
              <td className="pr-4">I<sub>CaL</sub>, late I<sub>Na</sub>, Ca²⁺ handling</td>
              <td>The plateau is the slow loss of the inward current, not a Ca²⁺ current. No Ca²⁺ transient, so no afterdepolarizations.</td>
            </tr>
            <tr>
              <td className="py-1 pr-4">2 variables</td>
              <td className="pr-4">HH 4; ten Tusscher–Panfilov 19</td>
              <td>Fast enough to run a 100 × 100 tissue in the browser; but every link to a channel, drug or mutation is an analogy.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>

    <Card title="What each measurement tells you about the parameters">
      <p className="text-sm text-gray-700 mb-2 max-w-5xl">
        Fitting a model means choosing parameters so that it reproduces measurements. Which parameters a measurement can pin down
        follows from the formulas above. A parameter that no measurement constrains is <b>not identifiable</b>: many values fit equally well.
      </p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left border-b">
              <th className="py-1 pr-4">Measurement</th><th className="py-1 pr-4">Approximately depends on</th><th className="py-1">So it constrains</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-b"><td className="py-1 pr-4">Minimum stimulus (threshold)</td><td className="pr-4" style={math}>τ<sub>in</sub>/τ<sub>out</sub></td><td>only the ratio of τ<sub>in</sub> and τ<sub>out</sub></td></tr>
            <tr className="border-b"><td className="py-1 pr-4">APD from rest</td><td className="pr-4" style={math}>τ<sub>close</sub> · ln(τ<sub>out</sub>/4τ<sub>in</sub>)</td><td>one combination: a longer τ<sub>close</sub> and a smaller τ<sub>out</sub>/τ<sub>in</sub> give the same APD</td></tr>
            <tr className="border-b"><td className="py-1 pr-4">Upstroke speed</td><td className="pr-4" style={math}>1/τ<sub>in</sub></td><td>τ<sub>in</sub> itself, so with the threshold also τ<sub>out</sub></td></tr>
            <tr className="border-b"><td className="py-1 pr-4">APD restitution (APD against DI)</td><td className="pr-4" style={math}>τ<sub>close</sub> ln(<i>h</i><sub>S2</sub>/<i>h</i><sub>fold</sub>), <i>h</i><sub>S2</sub> = 1 − (1 − <i>h</i><sub>0</sub>)e<sup>−DI/τ<sub>open</sub></sup></td><td>τ<sub>open</sub> (the shape of the curve) and τ<sub>close</sub> (its height)</td></tr>
            <tr><td className="py-1 pr-4">Conduction velocity in tissue</td><td className="pr-4" style={math}>√(D/τ<sub>in</sub>) · f(τ<sub>in</sub>/τ<sub>out</sub>)</td><td>D, once the cell parameters are known</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm text-gray-700 mt-2 max-w-5xl">
        Try it: with the APD alone you cannot tell τ<sub>close</sub> from τ<sub>out</sub>/τ<sub>in</sub>; add the threshold and
        the upstroke and the APD gives τ<sub>close</sub>; add a restitution curve (Cell tab, <i>Restitution</i>, Download CSV) and you can fit
        τ<sub>open</sub>. The same question, which data pin down which parameters, decides whether a fit of a detailed ionic model means anything.
      </p>
    </Card>

    <Card title="From this app to openCARP">
      <p className="text-sm text-gray-700 mb-2 max-w-5xl">
        The experiments of this app (pacing, restitution, conduction velocity, wavelength, S1–S2, scars) are the same ones you run in openCARP
        with a full ionic model. The quantities translate as follows.
      </p>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left border-b"><th className="py-1 pr-4">This app</th><th className="py-1 pr-4">openCARP</th><th className="py-1">Watch out</th></tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-b"><td className="py-1 pr-4">time in ms</td><td className="pr-4">ms</td><td>the same</td></tr>
            <tr className="border-b"><td className="py-1 pr-4">v from 0 (rest) to 1</td><td className="pr-4">V<sub>m</sub> in mV (about −86 to +40)</td><td>thresholds such as 0.5 and 0.1 become mV levels or APD90</td></tr>
            <tr className="border-b"><td className="py-1 pr-4">grid cells</td><td className="pr-4">mm (mesh resolution, e.g. 0.2 mm)</td><td>CV in cells/ms becomes m/s; a scar of 10 cells is a few mm</td></tr>
            <tr className="border-b"><td className="py-1 pr-4">D (cells²/ms)</td><td className="pr-4">conductivities σ (S/m) per direction</td><td>monodomain: D = σ/(β C<sub>m</sub>). D and σ set <b>conduction</b>, not repolarization</td></tr>
            <tr className="border-b"><td className="py-1 pr-4"><C c={MC.jin}>τ<sub>in</sub></C></td><td className="pr-4">mainly g<sub>Na</sub></td><td>excitability, upstroke, CV</td></tr>
            <tr className="border-b"><td className="py-1 pr-4"><C c={MC.gate}>τ<sub>close</sub></C></td><td className="pr-4">g<sub>Kr</sub>, g<sub>Ks</sub>, g<sub>CaL</sub>, … (e.g. LQT1: G<sub>Ks</sub> lower)</td><td>a repolarization change is a change of cell currents, never of conductivity</td></tr>
            <tr className="border-b"><td className="py-1 pr-4">APD: v from 0.5 up to 0.1 down</td><td className="pr-4">APD90 (or your own definition)</td><td>say which one you use, and use it everywhere</td></tr>
            <tr className="border-b"><td className="py-1 pr-4">refractory period: earliest S2 that captures</td><td className="pr-4">ERP from an S1–S2 sweep</td><td>wavelength = CV × ERP or CV × APD: they differ, say which</td></tr>
            <tr><td className="py-1 pr-4">a few S1 pulses</td><td className="pr-4">pre-pacing to steady state</td><td>APD changes over the first beats (try the pacing train); measure at steady state</td></tr>
          </tbody>
        </table>
      </div>
      <p className="text-sm text-gray-600 mt-2">
        openCARP also contains a Mitchell–Schaeffer model, so you can run this cell there first and then swap to a full ionic model such as ten Tusscher–Panfilov.
      </p>
    </Card>
  </>
);

export default ModelAdvanced;
