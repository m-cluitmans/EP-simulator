import React from 'react';
import { MsCellParams, MS_CELL_PRESETS } from '../../models/MitchellSchaefferModel';
import { Slider, Tip } from './Controls';

type ParamKey = keyof MsCellParams;

/** Tooltips for the five model parameters (cellParameterTooltips or arrhythmiaParameterTooltips). */
export type ParamTips = Record<ParamKey, Tip>;

/** Name of the preset whose five parameters match exactly, or null ("Custom"). */
export function matchingPreset(p: MsCellParams): string | null {
  const keys: ParamKey[] = ['tau_in', 'tau_out', 'tau_open', 'tau_close', 'v_gate'];
  for (const [name, preset] of Object.entries(MS_CELL_PRESETS)) {
    if (keys.every((k) => Math.abs(preset[k] - p[k]) < 1e-9)) return name;
  }
  return null;
}

/** Slider settings shared by all tabs (so a preset is always within range). */
export const PARAM_SLIDERS: { key: ParamKey; label: string; min: number; max: number; step: number; unit: string; digits: number }[] = [
  { key: 'tau_in', label: 'Upstroke time constant (τ_in)', min: 0.1, max: 1.0, step: 0.05, unit: 'ms', digits: 2 },
  { key: 'tau_out', label: 'Outward current time constant (τ_out)', min: 1, max: 15, step: 0.5, unit: 'ms', digits: 1 },
  { key: 'tau_open', label: 'Gate recovery time constant (τ_open)', min: 50, max: 200, step: 5, unit: 'ms', digits: 0 },
  { key: 'tau_close', label: 'Gate closing time constant (τ_close)', min: 20, max: 200, step: 5, unit: 'ms', digits: 0 },
  { key: 'v_gate', label: 'Gate switching voltage (v_gate)', min: 0.05, max: 0.3, step: 0.01, unit: '(normalized, 0–1)', digits: 2 },
];

interface CellModelControlsProps {
  idPrefix: string;
  params: MsCellParams;
  tips: ParamTips;
  onChange: (update: Partial<MsCellParams>) => void;
  /** Buttons (Cell tab) or a dropdown (Tissue, Arrhythmia). */
  presetStyle?: 'buttons' | 'select';
  disabled?: boolean;
  /** Parameters set elsewhere (e.g. tau_close by a repolarization gradient): slider off, with this note. */
  locked?: Partial<Record<ParamKey, string>>;
}

/** Preset choice plus the five Mitchell-Schaeffer parameter sliders. */
const CellModelControls: React.FC<CellModelControlsProps> = ({
  idPrefix, params, tips, onChange, presetStyle = 'select', disabled, locked
}) => {
  const current = matchingPreset(params);
  const applyPreset = (name: string) => {
    const preset = MS_CELL_PRESETS[name];
    if (preset) onChange({ ...preset });
  };

  return (
    <div className="space-y-4">
      {presetStyle === 'buttons' ? (
        <div className="grid grid-cols-1 gap-2">
          {Object.keys(MS_CELL_PRESETS).map((name) => (
            <button
              key={name}
              disabled={disabled}
              className={`px-3 py-2 rounded ${current === name ? 'bg-primary text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
              onClick={() => applyPreset(name)}
            >
              {name}
            </button>
          ))}
          {current === null && <p className="text-xs text-gray-500">Custom parameters (no preset matches).</p>}
        </div>
      ) : (
        <div>
          <label htmlFor={`${idPrefix}-preset`} className="block font-medium text-gray-700 mb-1">Cell preset</label>
          <select
            id={`${idPrefix}-preset`}
            value={current ?? 'custom'}
            disabled={disabled}
            onChange={(e) => applyPreset(e.target.value)}
            className="w-full p-2 border border-gray-300 rounded-md"
          >
            {Object.keys(MS_CELL_PRESETS).map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
            {current === null && <option value="custom" disabled>Custom</option>}
          </select>
        </div>
      )}

      {PARAM_SLIDERS.map((s) => (
        <Slider
          key={s.key}
          id={`${idPrefix}-${s.key}`}
          label={s.label}
          value={params[s.key]}
          min={s.min}
          max={s.max}
          step={s.step}
          unit={s.unit}
          digits={s.digits}
          tip={tips[s.key]}
          disabled={disabled || !!locked?.[s.key]}
          hint={locked?.[s.key]}
          onChange={(v) => onChange({ [s.key]: v } as Partial<MsCellParams>)}
        />
      ))}
    </div>
  );
};

export default CellModelControls;
