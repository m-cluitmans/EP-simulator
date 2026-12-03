import React from 'react';

/** One colour per element of the model, used in the equations, the schematic and every plot. */
export const MC = {
  jin: '#d8452f',
  jout: '#1f6fd1',
  gate: '#1d7a46',
  stim: '#6b3fb5',
  v: '#1b1d22',
  jinSoft: '#fbe3de',
  joutSoft: '#e3eefb',
  gateSoft: '#e2f3e9',
  plateauSoft: '#efede7',
  muted: '#7a7f88',
  grid: '#d6d3ca'
};

/** An element of the model that the page can highlight everywhere at once. */
export type Focus = 'jin' | 'jout' | 'stim' | 'gate' | 'v' | null;

/** A stacked fraction for the equations. */
export const Frac: React.FC<{ num: React.ReactNode; den: React.ReactNode }> = ({ num, den }) => (
  <span className="inline-flex flex-col items-center align-middle leading-tight mx-0.5">
    <span className="px-1 border-b-2 border-current">{num}</span>
    <span className="px-1">{den}</span>
  </span>
);

/** τ with a subscript. */
export const Tau: React.FC<{ s: string }> = ({ s }) => (
  <span>
    τ<sub>{s}</sub>
  </span>
);

/** A white card with a title, like the other tabs. */
export const Card: React.FC<{ title: string; children: React.ReactNode; id?: string }> = ({ title, children, id }) => (
  <section id={id} className="bg-white rounded-lg shadow-lg p-5">
    <h3 className="text-xl font-semibold mb-3">{title}</h3>
    {children}
  </section>
);
