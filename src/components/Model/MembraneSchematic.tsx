import React from 'react';
import { Focus, MC } from './modelStyle';

/**
 * The cell membrane as the model sees it: one inward channel with the gate h, one
 * outward channel without a gate, and a stimulus current. Elements dim when another
 * element of the model is highlighted.
 */
const MembraneSchematic: React.FC<{ focus: Focus }> = ({ focus }) => {
  const op = (k: Exclude<Focus, null>) => (focus && focus !== k ? 0.2 : 1);
  const lipids: React.ReactNode[] = [];
  for (let x = 14; x < 560; x += 15) {
    if ((x >= 104 && x <= 206) || (x >= 330 && x <= 432)) continue;
    for (const [y, d] of [[158, 1], [214, -1]] as const) {
      lipids.push(
        <g key={`${x}-${y}`}>
          <line x1={x - 3} x2={x - 3} y1={y + 6 * d} y2={y + 20 * d} stroke={MC.muted} strokeWidth={1.5} />
          <line x1={x + 3} x2={x + 3} y1={y + 6 * d} y2={y + 20 * d} stroke={MC.muted} strokeWidth={1.5} />
          <circle cx={x} cy={y} r={6.5} fill={MC.muted} fillOpacity={0.5} />
        </g>
      );
    }
  }
  const arrow = (id: string, color: string) => (
    <marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill={color} />
    </marker>
  );
  return (
    <svg
      viewBox="0 0 560 356"
      className="w-full h-auto"
      role="img"
      aria-label="Membrane with a gated inward channel J_in, an ungated outward channel J_out and a stimulus current; v is the membrane voltage and h the gate of the inward channel"
    >
      <defs>
        {arrow('mm-in', MC.jin)}
        {arrow('mm-out', MC.jout)}
        {arrow('mm-st', MC.stim)}
      </defs>
      <text x={14} y={30} fill={MC.muted} fontSize={15}>outside</text>
      <text x={14} y={344} fill={MC.muted} fontSize={15}>inside the cell</text>
      {lipids}
      <g opacity={op('jin')} style={{ transition: 'opacity .15s' }}>
        <rect x={112} y={136} width={34} height={100} rx={10} fill={MC.jinSoft} stroke={MC.jin} strokeWidth={2} />
        <rect x={166} y={136} width={34} height={100} rx={10} fill={MC.jinSoft} stroke={MC.jin} strokeWidth={2} />
        <line x1={156} x2={156} y1={62} y2={300} stroke={MC.jin} strokeWidth={5} markerEnd="url(#mm-in)" />
        <text x={36} y={70} fill={MC.jin} fontSize={22} fontWeight={700}>J<tspan dy={6} fontSize={14}>in</tspan></text>
        <text x={36} y={96} fill={MC.jin} fontSize={14}>inward</text>
        <text x={36} y={114} fill={MC.jin} fontSize={14}>depolarizing</text>
      </g>
      <g opacity={op('gate')} style={{ transition: 'opacity .15s' }}>
        <g transform="rotate(28 196 244)">
          <rect x={140} y={240} width={58} height={9} rx={4} fill={MC.gate} />
        </g>
        <circle cx={196} cy={244} r={5} fill={MC.gate} />
        <text x={212} y={272} fill={MC.gate} fontSize={17} fontWeight={700}>gate h</text>
        <text x={212} y={292} fill={MC.gate} fontSize={14}>1 open · 0 closed</text>
      </g>
      <g opacity={op('jout')} style={{ transition: 'opacity .15s' }}>
        <rect x={338} y={136} width={34} height={100} rx={10} fill={MC.joutSoft} stroke={MC.jout} strokeWidth={2} />
        <rect x={392} y={136} width={34} height={100} rx={10} fill={MC.joutSoft} stroke={MC.jout} strokeWidth={2} />
        <line x1={382} x2={382} y1={300} y2={62} stroke={MC.jout} strokeWidth={5} markerEnd="url(#mm-out)" />
        <text x={440} y={70} fill={MC.jout} fontSize={22} fontWeight={700}>J<tspan dy={6} fontSize={14}>out</tspan></text>
        <text x={440} y={96} fill={MC.jout} fontSize={14}>outward</text>
        <text x={440} y={114} fill={MC.jout} fontSize={14}>repolarizing</text>
        <text x={440} y={278} fill={MC.jout} fontSize={14}>no gate</text>
      </g>
      <g opacity={op('stim')} style={{ transition: 'opacity .15s' }}>
        <line x1={520} x2={520} y1={40} y2={290} stroke={MC.stim} strokeWidth={3} strokeDasharray="2 5" markerEnd="url(#mm-st)" />
        <text x={548} y={30} textAnchor="end" fill={MC.stim} fontSize={20} fontWeight={700}>J<tspan dy={6} fontSize={13}>stim</tspan></text>
      </g>
      <text x={260} y={320} textAnchor="middle" fill={MC.v} fontSize={15} fontWeight={700} opacity={op('v')}>
        v: membrane voltage, 0 rest … 1 excited
      </text>
    </svg>
  );
};

export default MembraneSchematic;
