import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { updateS1S2Protocol, ArrhythmiaType, ARRHYTHMIA_S1_START, S1S2Protocol } from '../../store/slices/arrhythmiaSlice';
import { Rect } from '../../models/ArrhythmiaModel';
import { NumberField, Slider, TipLabel } from '../Shared/Controls';
import { arrhythmiaParameterTooltips } from '../../data/arrhythmiaEducation';
import { stimulusParameterTooltips } from '../../data/cellEducation';

interface S1S2ControlsProps {
  className?: string;
  disabled?: boolean;
}

/** Rectangle editor (top-left row/column, width, height) in grid cells. */
const RectFields: React.FC<{ id: string; rect: Rect; rows: number; cols: number; onChange: (r: Rect) => void; disabled?: boolean }> = ({
  id, rect, rows, cols, onChange, disabled
}) => (
  <div className="grid grid-cols-2 gap-3">
    <NumberField id={`${id}-row`} label="Top row" value={rect.row} min={0} max={rows - 1} disabled={disabled} onChange={(v) => onChange({ ...rect, row: v })} />
    <NumberField id={`${id}-col`} label="Left column" value={rect.col} min={0} max={cols - 1} disabled={disabled} onChange={(v) => onChange({ ...rect, col: v })} />
    <NumberField id={`${id}-width`} label="Width (columns)" value={rect.width} min={1} max={cols} disabled={disabled} onChange={(v) => onChange({ ...rect, width: v })} />
    <NumberField id={`${id}-height`} label="Height (rows)" value={rect.height} min={1} max={rows} disabled={disabled} onChange={(v) => onChange({ ...rect, height: v })} />
  </div>
);

/** S1 and S2 stimulus settings and the (single) coupling interval of the Arrhythmia tab. */
const S1S2Controls: React.FC<S1S2ControlsProps> = ({ className = '', disabled }) => {
  const dispatch = useDispatch();
  const s1s2Protocol = useSelector((state: RootState) => state.arrhythmia.s1s2Protocol);
  const arrhythmiaType = useSelector((state: RootState) => state.arrhythmia.selectedArrhythmiaType);
  const { rows, cols } = useSelector((state: RootState) => state.arrhythmia.tissueParams);
  const update = (u: Partial<S1S2Protocol>) => dispatch(updateS1S2Protocol(u));

  // S2 only for the Reentry and Fibrosis types
  const showS2Controls = arrhythmiaType !== ArrhythmiaType.NORMAL;

  return (
    <div className={`bg-white rounded-lg shadow-lg p-4 ${className}`}>
      <h3 className="text-lg font-semibold mb-4">S1-S2 protocol</h3>

      <div className="space-y-4">
        <h4 className="font-medium text-gray-800">S1 (first stimulus, at {ARRHYTHMIA_S1_START} ms)</h4>
        <Slider
          id="arr-s1-amplitude"
          label="S1 amplitude"
          value={s1s2Protocol.s1Amplitude}
          min={0.1}
          max={2}
          step={0.05}
          digits={2}
          unit="(normalized voltage per ms)"
          tip={stimulusParameterTooltips.amplitude}
          disabled={disabled}
          onChange={(v) => update({ s1Amplitude: v })}
        />
        <Slider
          id="arr-s1-duration"
          label="S1 duration"
          value={s1s2Protocol.s1Duration}
          min={0.5}
          max={10}
          step={0.5}
          digits={1}
          unit="ms"
          tip={stimulusParameterTooltips.duration}
          disabled={disabled}
          onChange={(v) => update({ s1Duration: v })}
        />
        <div>
          <TipLabel tip={arrhythmiaParameterTooltips.s1Location} className="block text-sm font-medium text-gray-700 mb-1">
            S1 area (grid cells)
          </TipLabel>
          <RectFields id="arr-s1" rect={s1s2Protocol.s1Location} rows={rows} cols={cols} disabled={disabled} onChange={(r) => update({ s1Location: r })} />
        </div>

        {showS2Controls ? (
          <div className="space-y-4 border-t pt-4">
            <h4 className="font-medium text-gray-800">S2 (premature stimulus)</h4>
            <div>
              <TipLabel tip={arrhythmiaParameterTooltips.s1s2Interval} htmlFor="arr-coupling" className="block font-medium text-gray-700 mb-1">
                S1-S2 coupling interval: {s1s2Protocol.couplingInterval} ms
              </TipLabel>
              <div className="flex items-center">
                <input
                  id="arr-coupling"
                  type="range"
                  className="flex-grow mr-2"
                  value={s1s2Protocol.couplingInterval}
                  min={100}
                  max={800}
                  step={5}
                  disabled={disabled}
                  onChange={(e) => update({ couplingInterval: parseFloat(e.target.value) })}
                />
                <input
                  type="number"
                  aria-label="Coupling interval (ms)"
                  className="w-20 px-2 py-1 border rounded-md"
                  value={s1s2Protocol.couplingInterval}
                  min={100}
                  max={800}
                  step={5}
                  disabled={disabled}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!isNaN(v)) update({ couplingInterval: Math.max(100, Math.min(800, v)) });
                  }}
                />
              </div>
              <p className="text-xs text-gray-500 mt-1">
                S2 starts at {(ARRHYTHMIA_S1_START + s1s2Protocol.couplingInterval).toFixed(0)} ms. With the default
                Reentry settings, reentry starts at about 370–440 ms (default 400 ms). At 300–365 ms S2 falls in
                refractory tissue and does not capture; from about 445 ms the S2 wave spreads in all directions.
              </p>
            </div>
            <Slider
              id="arr-s2-amplitude"
              label="S2 amplitude"
              value={s1s2Protocol.s2Amplitude}
              min={0}
              max={2}
              step={0.05}
              digits={2}
              unit="(normalized voltage per ms)"
              tip={stimulusParameterTooltips.amplitude}
              disabled={disabled}
              onChange={(v) => update({ s2Amplitude: v })}
              hint={s1s2Protocol.s2Amplitude === 0 ? 'Amplitude 0: no S2 is given.' : undefined}
            />
            <Slider
              id="arr-s2-duration"
              label="S2 duration"
              value={s1s2Protocol.s2Duration}
              min={0.5}
              max={10}
              step={0.5}
              digits={1}
              unit="ms"
              disabled={disabled}
              onChange={(v) => update({ s2Duration: v })}
            />
            <div>
              <TipLabel tip={arrhythmiaParameterTooltips.s2Location} className="block text-sm font-medium text-gray-700 mb-1">
                S2 area (grid cells)
              </TipLabel>
              <p className="text-xs text-gray-600 mb-2">Or choose <em>Draw S2</em> above the map and drag a rectangle (a click moves it).</p>
              <RectFields id="arr-s2" rect={s1s2Protocol.s2Location} rows={rows} cols={cols} disabled={disabled} onChange={(r) => update({ s2Location: r })} />
            </div>
          </div>
        ) : (
          <div className="p-3 bg-gray-50 rounded-md text-gray-600 text-sm">
            <p>Normal propagation uses S1 only.</p>
            <p className="mt-1">Choose Reentry or Fibrosis Effects to add a premature S2 stimulus.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default S1S2Controls;
