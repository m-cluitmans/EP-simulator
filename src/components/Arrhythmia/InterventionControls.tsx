import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import {
  INTERVENTION_KINDS, SHOCK_DURATION, InterventionSettings, setIntervention
} from '../../store/slices/arrhythmiaSlice';
import { InterventionKind, Intervention, Rect } from '../../models/ArrhythmiaModel';
import { Slider, TipLabel } from '../Shared/Controls';
import { RectFields } from './S1S2Controls';
import { arrhythmiaParameterTooltips } from '../../data/arrhythmiaEducation';

/** Short symbol per kind, for the time slider markers and map outlines. */
export const INTERVENTION_SYMBOL: Record<InterventionKind, string> = { shock: '⚡', tau_close: 'τc', tau_in: 'τi' };
/** Colour of intervention areas and markers. */
export const INTERVENTION_COLOR = '#7c3aed';

const KIND_ORDER: InterventionKind[] = ['shock', 'tau_close', 'tau_in'];

function areaText(region: Rect | null): string {
  if (!region) return 'all cells';
  return `rows ${region.row}–${region.row + region.height - 1}, columns ${region.col}–${region.col + region.width - 1}`;
}

/** One line per intervention, e.g. "Shock 1 for 2 ms on all cells at 700 ms". */
export function describeIntervention(iv: Intervention): string {
  const where = areaText(iv.region);
  if (iv.kind === 'shock') return `Shock ${iv.value} for ${iv.duration} ms on ${where} at ${iv.time} ms`;
  const name = iv.kind === 'tau_close' ? 'τ_close' : 'τ_in';
  return `${name} → ${iv.value} ms in ${where} from ${iv.time} ms`;
}

interface Props {
  className?: string;
  /** Map tool currently drawing an intervention area (its slot index), or null. */
  drawing: number | null;
  onDraw: (index: number) => void;
}

/** Up to three interventions during an Arrhythmia run (Advanced mode). */
const InterventionControls: React.FC<Props> = ({ className = '', drawing, onDraw }) => {
  const dispatch = useDispatch();
  const interventions = useSelector((state: RootState) => state.arrhythmia.interventions);
  const duration = useSelector((state: RootState) => state.arrhythmia.simulationDuration);
  const { rows, cols } = useSelector((state: RootState) => state.arrhythmia.tissueParams);
  const update = (index: number, u: Partial<InterventionSettings>) => dispatch(setIntervention({ index, update: u }));
  const free = interventions.findIndex((iv) => !iv.enabled);

  return (
    <div className={`bg-white rounded-lg shadow-lg p-4 ${className}`} aria-label="Interventions">
      <TipLabel tip={arrhythmiaParameterTooltips.interventions} className="text-lg font-semibold">
        Interventions
      </TipLabel>
      <p className="text-xs text-gray-600 mt-1 mb-3">
        Change the tissue during the run, for example once reentry has started. Changing τ_close (longer
        refractoriness) and τ_in (less sodium current: slower upstroke and conduction) are analogies for class III and
        class I drugs, not drug models; the shock is a current pulse, not a defibrillator model.
      </p>

      <div className="space-y-4">
        {interventions.map((iv, i) => iv.enabled && (
          <div key={i} className="border border-violet-200 rounded p-3 space-y-3" data-testid={`intervention-${i}`}>
            <div className="flex items-center justify-between">
              <span className="font-medium text-violet-800">{INTERVENTION_SYMBOL[iv.kind]} Intervention {i + 1}</span>
              <button className="text-sm text-gray-600 hover:text-red-600" onClick={() => update(i, { enabled: false })}>
                Remove
              </button>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={`Kind of intervention ${i + 1}`}>
              {KIND_ORDER.map((k) => (
                <button
                  key={k}
                  className={`px-2 py-1 rounded text-sm ${iv.kind === k ? 'bg-violet-600 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'}`}
                  onClick={() => update(i, { kind: k })}
                >
                  {INTERVENTION_KINDS[k].label}
                </button>
              ))}
            </div>
            <Slider
              id={`iv${i}-time`}
              label={iv.kind === 'shock' ? 'Time of the shock' : 'From'}
              value={Math.min(iv.time, duration)}
              min={0}
              max={duration}
              step={10}
              unit="ms"
              onChange={(v) => update(i, { time: v })}
            />
            <Slider
              id={`iv${i}-value`}
              label={iv.kind === 'shock' ? 'Shock amplitude' : iv.kind === 'tau_close' ? 'New τ_close' : 'New τ_in'}
              value={iv.value}
              min={INTERVENTION_KINDS[iv.kind].min}
              max={INTERVENTION_KINDS[iv.kind].max}
              step={INTERVENTION_KINDS[iv.kind].step}
              digits={iv.kind === 'tau_close' ? 0 : 2}
              unit={INTERVENTION_KINDS[iv.kind].unit || '(normalized voltage per ms)'}
              onChange={(v) => update(i, { value: v })}
            />
            {iv.kind === 'shock' && (
              <Slider
                id={`iv${i}-duration`}
                label="Shock duration"
                value={iv.duration}
                min={SHOCK_DURATION.min}
                max={SHOCK_DURATION.max}
                step={0.5}
                digits={1}
                unit="ms"
                onChange={(v) => update(i, { duration: v })}
              />
            )}
            <div className="flex items-center">
              <input
                id={`iv${i}-everywhere`}
                type="checkbox"
                className="h-4 w-4 mr-2"
                checked={iv.everywhere}
                onChange={(e) => update(i, { everywhere: e.target.checked })}
              />
              <label htmlFor={`iv${i}-everywhere`} className="text-sm text-gray-700">
                {iv.kind === 'shock' ? 'Shock all cells (uncheck for a partial shock)' : 'In all cells (uncheck for one area)'}
              </label>
            </div>
            {!iv.everywhere && (
              <div className="space-y-2">
                <button
                  className={`px-3 py-1 rounded text-sm ${drawing === i ? 'bg-orange-600 text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
                  onClick={() => onDraw(i)}
                >
                  {drawing === i ? 'Drag on the map to draw the area' : 'Draw the area on the map'}
                </button>
                <RectFields id={`iv${i}-area`} rect={iv.region} rows={rows} cols={cols} onChange={(r) => update(i, { region: r })} />
              </div>
            )}
          </div>
        ))}
        {free >= 0 ? (
          <button
            className="px-3 py-1.5 rounded text-sm bg-violet-100 hover:bg-violet-200 text-violet-800"
            onClick={() => update(free, { enabled: true })}
          >
            + Add an intervention
          </button>
        ) : (
          <p className="text-xs text-gray-500">At most {interventions.length} interventions per run.</p>
        )}
      </div>
    </div>
  );
};

export default InterventionControls;
