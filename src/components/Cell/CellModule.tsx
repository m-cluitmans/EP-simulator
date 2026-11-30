import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  MsCellParams,
  calculateBeats,
  calculateMaxUpstrokeVelocity,
  findMinimumStimulus
} from '../../models/MitchellSchaefferModel';
import { RootState } from '../../store';
import {
  updateParameters,
  updateCellStimulus,
  setResults,
  toggleComparison,
  clearComparison,
  setComparisonResults,
  buildCellRequest
} from '../../store/slices/cellSlice';
import ActionPotentialPlot from './ActionPotentialPlot';
import { useCellSimulation, SimulationStatus } from '../../hooks/useSimulation';
import SimulationProgress from '../common/SimulationProgress';
import EducationalPanel from '../Shared/EducationalPanel';
import SelfAssessmentQuiz from '../Shared/SelfAssessmentQuiz';
import CellModelControls from '../Shared/CellModelControls';
import { Slider, TipLabel } from '../Shared/Controls';
import {
  cellParameterTooltips,
  cellMeasurementTooltips,
  actionPotentialEducation,
  cellModuleQuizQuestions,
  stimulusParameterTooltips,
  s2StimulusTooltips
} from '../../data/cellEducation';

const CellModule: React.FC = () => {
  const dispatch = useDispatch();
  const cellState = useSelector((state: RootState) => state.cell);
  const { params, stimulus, results, comparisonResults, showComparison } = cellState;

  const [highlightPhases, setHighlightPhases] = useState(true);
  // Model parameters of the run shown, for the stimulus threshold
  const [runParams, setRunParams] = useState<MsCellParams | null>(null);

  const {
    status,
    progress,
    error,
    estimatedTimeRemaining,
    results: simulationResults,
    runSimulation,
    cancelSimulation
  } = useCellSimulation();

  useEffect(() => {
    if (status === SimulationStatus.COMPLETED && simulationResults) {
      dispatch(setResults(simulationResults));
    }
  }, [status, simulationResults, dispatch]);

  const metrics = useMemo(() => {
    if (!results) return null;
    return {
      beats: calculateBeats(results),
      maxUpstrokeVelocity: calculateMaxUpstrokeVelocity(results)
    };
  }, [results]);

  // Smallest 1 ms stimulus that fires an action potential with the parameters of the last run
  const threshold = useMemo(() => (runParams ? findMinimumStimulus(runParams, 1.0) : null), [runParams]);

  const runCurrentSimulation = () => {
    const { dt, ...cellParams } = params;
    setRunParams(cellParams);
    runSimulation(buildCellRequest(cellState));
  };

  const setStim = (update: Partial<typeof stimulus>) => dispatch(updateCellStimulus(update));

  const handleTimeSpan = (timeSpan: number) => {
    // Keep S2 inside the simulated time
    const update: Partial<typeof stimulus> = { timeSpan };
    if (stimulus.s2StartTime > timeSpan - 10) update.s2StartTime = Math.max(20, timeSpan - 10);
    setStim(update);
  };

  const handleStoreComparison = () => {
    if (!results) return;
    dispatch(setComparisonResults(results));
    if (!showComparison) dispatch(toggleComparison());
  };

  const firstBeat = metrics && metrics.beats.length > 0 ? metrics.beats[0] : null;

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4">Single Cell Model</h2>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Control Panel */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Cell presets and model parameters</h3>
            <CellModelControls
              idPrefix="cell"
              params={params}
              tips={cellParameterTooltips}
              presetStyle="buttons"
              onChange={(update) => dispatch(updateParameters(update))}
            />
          </div>

          {/* Stimulus Controls */}
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Stimulus</h3>

            <div className="space-y-4">
              <Slider
                id="stim-amplitude"
                label="S1 amplitude"
                value={stimulus.amplitude}
                min={0.01}
                max={2}
                step={0.01}
                digits={2}
                unit="(normalized voltage per ms)"
                tip={stimulusParameterTooltips.amplitude}
                onChange={(v) => setStim({ amplitude: v })}
              />
              <Slider
                id="stim-duration"
                label="S1 duration"
                value={stimulus.duration}
                min={0.5}
                max={5}
                step={0.1}
                digits={1}
                unit="ms"
                tip={stimulusParameterTooltips.duration}
                onChange={(v) => setStim({ duration: v })}
              />
              <Slider
                id="stim-start"
                label="S1 start time"
                value={stimulus.startTime}
                min={0}
                max={50}
                step={1}
                unit="ms"
                tip={stimulusParameterTooltips.startTime}
                onChange={(v) => setStim({ startTime: v })}
              />
              <Slider
                id="time-span"
                label="Simulation length"
                value={stimulus.timeSpan}
                min={100}
                max={1000}
                step={50}
                unit="ms"
                onChange={handleTimeSpan}
              />

              {/* S2 stimulus (optional) */}
              <div className="border-t pt-4 mt-4">
                <div className="flex items-center mb-3">
                  <input
                    id="s2-enabled"
                    type="checkbox"
                    checked={stimulus.s2Enabled}
                    onChange={(e) => setStim({ s2Enabled: e.target.checked })}
                    className="h-4 w-4 text-primary rounded mr-2"
                  />
                  <TipLabel tip={s2StimulusTooltips.s2Enabled} htmlFor="s2-enabled" className="font-medium text-gray-700">
                    Add an S2 stimulus (premature)
                  </TipLabel>
                </div>

                {stimulus.s2Enabled && (
                  <div className="space-y-4 pl-2 border-l-2 border-primary/30">
                    <Slider
                      id="s2-amplitude"
                      label="S2 amplitude"
                      value={stimulus.s2Amplitude}
                      min={0.01}
                      max={2}
                      step={0.01}
                      digits={2}
                      unit="(normalized voltage per ms)"
                      tip={s2StimulusTooltips.s2Amplitude}
                      onChange={(v) => setStim({ s2Amplitude: v })}
                    />
                    <Slider
                      id="s2-duration"
                      label="S2 duration"
                      value={stimulus.s2Duration}
                      min={0.5}
                      max={5}
                      step={0.1}
                      digits={1}
                      unit="ms"
                      tip={s2StimulusTooltips.s2Duration}
                      onChange={(v) => setStim({ s2Duration: v })}
                    />
                    <Slider
                      id="s2-start"
                      label="S2 start time"
                      value={stimulus.s2StartTime}
                      min={20}
                      max={stimulus.timeSpan - 10}
                      step={5}
                      unit="ms"
                      tip={s2StimulusTooltips.s2StartTime}
                      onChange={(v) => setStim({ s2StartTime: v })}
                      hint={`Coupling interval (S2 start − S1 start): ${(stimulus.s2StartTime - stimulus.startTime).toFixed(0)} ms`}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4">
              <button
                onClick={runCurrentSimulation}
                disabled={status === SimulationStatus.RUNNING}
                className="w-full bg-primary text-white px-4 py-2 rounded hover:bg-blue-700 transition-colors disabled:bg-gray-400"
              >
                {status === SimulationStatus.RUNNING ? 'Simulating...' : 'Run Simulation'}
              </button>
            </div>
            <div className="mt-3">
              <SimulationProgress
                status={status}
                progress={progress}
                estimatedTimeRemaining={estimatedTimeRemaining}
                error={error}
                onCancel={cancelSimulation}
              />
            </div>
          </div>

          {/* Comparison Controls */}
          <div className="bg-white rounded-lg shadow-lg p-4">
            <h3 className="text-lg font-semibold mb-4">Comparison</h3>

            <div className="space-y-3">
              <button
                onClick={handleStoreComparison}
                disabled={!results}
                className="w-full bg-green-500 text-white px-4 py-2 rounded hover:bg-green-600 disabled:bg-gray-300 transition-colors"
              >
                Save current trace for comparison
              </button>

              <button
                onClick={() => dispatch(toggleComparison())}
                disabled={!comparisonResults}
                className="w-full bg-orange-500 text-white px-4 py-2 rounded hover:bg-orange-600 disabled:bg-gray-300 transition-colors"
              >
                {showComparison ? 'Hide comparison' : 'Show comparison'}
              </button>

              <button
                onClick={() => dispatch(clearComparison())}
                disabled={!comparisonResults}
                className="w-full bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600 disabled:bg-gray-300 transition-colors"
              >
                Clear saved comparison
              </button>

              <div className="flex items-center mt-2">
                <input
                  id="highlight-phases"
                  type="checkbox"
                  checked={highlightPhases}
                  onChange={() => setHighlightPhases(!highlightPhases)}
                  className="h-4 w-4 text-primary"
                />
                <label htmlFor="highlight-phases" className="ml-2 text-sm text-gray-700">
                  Highlight action potential phases (first beat)
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Action Potential Visualization */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Mitchell-Schaeffer action potential</h3>

            {results ? (
              <ActionPotentialPlot
                data={results}
                width={600}
                height={400}
                comparisonData={comparisonResults}
                showComparison={showComparison}
                highlightPhases={highlightPhases}
              />
            ) : (
              <div className="flex items-center justify-center h-64 bg-gray-100 rounded">
                <p className="text-gray-500">Run a simulation to see the action potential</p>
              </div>
            )}
          </div>

          {/* Metrics */}
          {results && metrics && (
            <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
              <h3 className="text-lg font-semibold mb-4">Action potential measurements</h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={cellMeasurementTooltips.apd} className="text-sm text-gray-500">
                    APD (first beat)
                  </TipLabel>
                  <div className="text-xl font-semibold">
                    {firstBeat === null ? 'no action potential' : firstBeat.apd === null ? 'not repolarized' : `${firstBeat.apd.toFixed(1)} ms`}
                  </div>
                </div>

                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={cellMeasurementTooltips.upstroke} className="text-sm text-gray-500">
                    Max upstroke velocity
                  </TipLabel>
                  <div className="text-xl font-semibold">{metrics.maxUpstrokeVelocity.toFixed(3)} per ms</div>
                </div>

                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={stimulusParameterTooltips.amplitude} className="text-sm text-gray-500">
                    Minimum S1 amplitude that fires (1 ms pulse)
                  </TipLabel>
                  <div className="text-xl font-semibold">{threshold !== null ? threshold.toFixed(3) : '–'}</div>
                </div>
              </div>

              {metrics.beats.length > 1 && (
                <table className="text-sm mt-4">
                  <thead>
                    <tr className="text-left text-gray-600">
                      <th className="pr-6">Beat</th>
                      <th className="pr-6">Activation (ms)</th>
                      <th className="pr-6">APD (ms)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.beats.map((b, i) => (
                      <tr key={i}>
                        <td className="pr-6">{i + 1}</td>
                        <td className="pr-6">{b.activation.toFixed(1)}</td>
                        <td className="pr-6">{b.apd === null ? 'not repolarized by the end' : b.apd.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {stimulus.s2Enabled && metrics.beats.length === 1 && (
                <p className="text-sm text-gray-600 mt-3">
                  S2 did not start a second action potential (the cell was still refractory, or S2 was too weak).
                </p>
              )}
            </div>
          )}

          {/* Educational Content */}
          <div className="bg-blue-50 border-l-4 border-primary rounded-lg p-4">
            <h3 className="text-lg font-semibold text-primary mb-2">About the Mitchell-Schaeffer model</h3>

            <p className="mb-2">
              The Mitchell-Schaeffer model is a simple (phenomenological) model of a cardiac action potential with
              two variables: the voltage v (normalized, 0–1) and a gate h that controls the inward current.
            </p>

            <ul className="list-disc ml-6 mb-2">
              <li>No spontaneous activity: a cell only fires when it is stimulated</li>
              <li>Each parameter controls a clear feature of the action potential</li>
              <li>Fast enough to simulate tissue and reentry in the browser</li>
            </ul>

            <p>
              <strong>Tip:</strong> change τ_close to change the action potential duration, and τ_in to change the
              upstroke speed and how strong a stimulus must be to fire the cell.
            </p>
          </div>

          <div className="mt-8">
            <EducationalPanel
              title="Cardiac Action Potential"
              basicContent={<div dangerouslySetInnerHTML={{ __html: actionPotentialEducation.basic.content }} />}
              intermediateContent={<div dangerouslySetInnerHTML={{ __html: actionPotentialEducation.intermediate.content }} />}
              advancedContent={<div dangerouslySetInnerHTML={{ __html: actionPotentialEducation.advanced.content }} />}
              clinicalRelevance={<div dangerouslySetInnerHTML={{ __html: actionPotentialEducation.clinical.content }} />}
              className="mb-6"
            />

            <SelfAssessmentQuiz
              title="Test Your Knowledge: Action Potentials"
              questions={cellModuleQuizQuestions}
              className="mt-6"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default CellModule;
