import React from 'react';
import { Focus, Frac, MC, Tau } from './modelStyle';

interface Props {
  focus: Focus;
  setFocus: (f: Focus) => void;
}

/**
 * The two equations, colour-coded by term. Hovering (or focusing) a term highlights
 * the same element in the membrane schematic and in the plot below.
 */
const ModelEquations: React.FC<Props> = ({ focus, setFocus }) => {
  const term = (key: Exclude<Focus, null>, color: string, body: React.ReactNode, label: React.ReactNode) => (
    <button
      type="button"
      className="inline-flex flex-col items-center rounded px-1.5 pt-1 pb-0.5 transition-opacity"
      style={{ color, borderTop: `4px solid ${color}`, opacity: focus && focus !== key ? 0.3 : 1, background: focus === key ? '#00000008' : 'transparent' }}
      onMouseEnter={() => setFocus(key)}
      onMouseLeave={() => setFocus(null)}
      onFocus={() => setFocus(key)}
      onBlur={() => setFocus(null)}
      aria-label={typeof label === 'string' ? label : undefined}
    >
      <span>{body}</span>
      <span className="font-sans text-xs font-bold mt-0.5">{label}</span>
    </button>
  );
  const g = <i style={{ color: MC.gate }}>h</i>;
  return (
    <div className="bg-gray-50 rounded-lg p-4" style={{ fontFamily: '"Cambria Math", "STIX Two Math", Cambria, Georgia, serif' }}>
      <div className="flex flex-wrap items-center gap-2 text-2xl mb-4">
        <span className="inline-flex items-center gap-1">
          <Frac num={<span>d<i>v</i></span>} den={<span>d<i>t</i></span>} /> =
        </span>
        {term(
          'jin',
          MC.jin,
          <Frac num={<span>{g}·<i>v</i>²(1 − <i>v</i>)</span>} den={<Tau s="in" />} />,
          <span>J<sub>in</sub>: inward, gated by <i>h</i></span>
        )}
        <span>+</span>
        {term('jout', MC.jout, <span>−<Frac num={<i>v</i>} den={<Tau s="out" />} /></span>, <span>J<sub>out</sub>: outward, no gate</span>)}
        <span>+</span>
        {term('stim', MC.stim, <span><i>J</i><sub>stim</sub></span>, 'stimulus: S1, S2')}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-2xl">
        <span className="inline-flex items-center gap-1">
          <Frac num={<span>d{g}</span>} den={<span>d<i>t</i></span>} /> =
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded px-1 transition-opacity"
          style={{ color: MC.gate, opacity: focus && focus !== 'gate' ? 0.3 : 1 }}
          onMouseEnter={() => setFocus('gate')}
          onMouseLeave={() => setFocus(null)}
          onFocus={() => setFocus('gate')}
          onBlur={() => setFocus(null)}
        >
          <span className="text-6xl font-thin leading-none">{'{'}</span>
          <span className="grid items-center gap-x-4 gap-y-1 text-left" style={{ gridTemplateColumns: 'auto auto' }}>
            <Frac num={<span>1 − <i>h</i></span>} den={<Tau s="open" />} />
            <span className="font-sans text-sm text-gray-600">
              if <i>v</i> &lt; <i>v</i><sub>gate</sub>: the gate recovers (opens)
            </span>
            <Frac num={<span>−<i>h</i></span>} den={<Tau s="close" />} />
            <span className="font-sans text-sm text-gray-600">
              if <i>v</i> ≥ <i>v</i><sub>gate</sub>: the gate closes
            </span>
          </span>
        </button>
      </div>
    </div>
  );
};

export default ModelEquations;
