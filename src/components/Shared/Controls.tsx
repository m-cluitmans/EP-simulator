import React from 'react';
import EnhancedTooltip from './EnhancedTooltip';

/** Tooltip text as stored in src/data (title, content, optional physiological meaning). */
export interface Tip {
  title: string;
  content: string;
  physiological?: string;
}

export const TipContent: React.FC<{ tip: Tip }> = ({ tip }) => (
  <div>
    <div className="font-bold mb-1">{tip.title}</div>
    <div className="mb-2">{tip.content}</div>
    {tip.physiological && (
      <div className="text-xs text-gray-500">Physiological meaning: {tip.physiological}</div>
    )}
  </div>
);

/** A label with an optional hover tooltip (dotted underline when a tooltip exists). */
export const TipLabel: React.FC<{ tip?: Tip; htmlFor?: string; className?: string; children: React.ReactNode }> = ({
  tip,
  htmlFor,
  className = 'block font-medium text-gray-700 mb-1',
  children
}) => {
  if (!tip) {
    return <label htmlFor={htmlFor} className={className}>{children}</label>;
  }
  return (
    <EnhancedTooltip width="320px" content={<TipContent tip={tip} />}>
      <label htmlFor={htmlFor} className={`${className} cursor-help underline decoration-dotted decoration-gray-400`}>
        {children}
      </label>
    </EnhancedTooltip>
  );
};

interface SliderProps {
  id: string;
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  unit?: string;
  digits?: number;
  tip?: Tip;
  disabled?: boolean;
  hint?: React.ReactNode;
}

/** Range slider with label, current value, unit and min/max marks. */
export const Slider: React.FC<SliderProps> = ({
  id, label, value, min, max, step, onChange, unit, digits = 0, tip, disabled, hint
}) => (
  <div>
    <TipLabel tip={tip} htmlFor={id}>
      {label}: {value.toFixed(digits)}{unit ? ` ${unit}` : ''}
    </TipLabel>
    <div className="flex items-center">
      <span className="text-xs text-gray-500 mr-2">{min}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (!isNaN(v)) onChange(v);
        }}
        className="w-full"
      />
      <span className="text-xs text-gray-500 ml-2">{max}</span>
    </div>
    {hint && <div className="text-xs text-gray-500 mt-1">{hint}</div>}
  </div>
);

interface NumberFieldProps {
  id: string;
  label: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

/** Small number input; values outside [min, max] are clamped. */
export const NumberField: React.FC<NumberFieldProps> = ({ id, label, value, min, max, step = 1, onChange, disabled }) => (
  <div>
    <label htmlFor={id} className="block text-xs text-gray-600 mb-1">{label}</label>
    <input
      id={id}
      type="number"
      className="w-full px-2 py-1 border rounded-md"
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onChange={(e) => {
        const v = parseFloat(e.target.value);
        if (!isNaN(v)) onChange(Math.max(min, Math.min(max, v)));
      }}
    />
  </div>
);
