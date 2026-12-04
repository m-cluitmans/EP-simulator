import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  MAX_DIFFUSION,
  MIN_DIFFUSION,
  DEFAULT_STIMULUS_WIDTH,
  markDisc,
  resolveTissueParams
} from '../../models/TissueModel';
import { voltageColorStops } from '../../utils/colorScales';
import { measureWave, erpWavelength } from '../../models/wavelength';
import { RootState } from '../../store';
import {
  updateTissueParameters,
  setTissueResults,
  setCurrentTimeIndex,
  setVisualizationMode,
  setTissueSimulationDuration,
  updateTissueStimulus,
  toggleRepolarizationGradient,
  setRepolarizationGradient,
  toggleConductionObstacle,
  setObstacle,
  setTissueElectrode,
  resetTissueState,
  buildTissueRequest,
  VisualizationMode,
  MAX_TISSUE_S2_SIZE
} from '../../store/slices/tissueSlice';
import { useTissueSimulation, SimulationStatus } from '../../hooks/useSimulation';
import { useFramePlayer } from '../../hooks/useFramePlayer';
import TissueVisualization from './TissueVisualization';
import { CellApCard } from '../common/CellTracePanel';
import EcgPanel from '../common/EcgPanel';
import { pseudoEcg, clampElectrode, ecgExtent } from '../../models/pseudoEcg';
import GridCanvas, { GridCell, GridCircle, GridOutline, gridPixels, rgbScale } from '../common/GridCanvas';
import {
  MapTool, MapToolOption, MapToolBar, INSPECT_OPTION, activeTool, squareFromDrag, discFromDrag,
  ELECTRODE_OPTION, ELECTRODE_COLOR
} from '../common/mapEditing';
import RunBar from '../common/RunBar';
import ShareLinkButton from '../common/ShareLinkButton';
import { tissueShareFromState } from '../../utils/shareLink';
import PreviousRunNotice, { previousRunClass } from '../common/PreviousRunNotice';
import EducationalPanel from '../Shared/EducationalPanel';
import SelfAssessmentQuiz from '../Shared/SelfAssessmentQuiz';
import CellModelControls from '../Shared/CellModelControls';
import { Slider, TipLabel } from '../Shared/Controls';
import {
  tissueParameterTooltips,
  tissueMeasurementTooltips,
  tissueEducation,
  tissueModuleQuizQuestions
} from '../../data/tissueEducation';
import { cellParameterTooltips, stimulusParameterTooltips } from '../../data/cellEducation';

/** Time the S2 wave needs after S2 to cross the default tissue (ms); used for the duration hint. */
const S2_CROSSING_TIME = 350;

/** Obstacle radius range (cells), as on the slider. */
const OBSTACLE_RADIUS = { min: 2, max: 30 };

const PLANNED_COLOR = '#ea580c';

type Square = { row: number; col: number; size: number };
const sameSquare = (a: Square, b: Square) => a.row === b.row && a.col === b.col && a.size === b.size;

/** Outline of a square of side `size` centred on (row, col), as the engine places it. */
const squareOutline = (s: Square, color: string, label: string, dashed: boolean): GridOutline => {
  const half = Math.floor(s.size / 2);
  return { row: s.row - half, col: s.col - half, width: s.size, height: s.size, color, label, dashed };
};

const TissueModule: React.FC = () => {
  const dispatch = useDispatch();
  const tissueState = useSelector((state: RootState) => state.tissue);
  const advanced = useSelector((state: RootState) => state.ui.advanced);
  const {
    params,
    results,
    resultsRequest: shownRequest,
    currentTimeIndex,
    visualizationMode,
    simulationDuration,
    stimulus,
    conductionObstacle,
    obstacle,
    repolarizationGradient: gradient,
    electrode
  } = tissueState;

  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const [fps, setFps] = useState(20);
  const [hoverCell, setHoverCell] = useState<GridCell | null>(null);
  const [chosenTool, setChosenTool] = useState<MapTool>('inspect');

  const {
    status,
    progress,
    error,
    estimatedTimeRemaining,
    results: simulationResults,
    resultsRequest: simulationRequest,
    runSimulation,
    cancelSimulation
  } = useTissueSimulation();
  const running = status === SimulationStatus.RUNNING;

  // Results and their request go to the store together, so outlines and measurements
  // describe the run shown (also after switching tabs), not the current settings
  useEffect(() => {
    if (status === SimulationStatus.COMPLETED && simulationResults && simulationRequest) {
      dispatch(setTissueResults({ results: simulationResults, request: simulationRequest }));
      // Keep the clicked cell, so runs can be compared at the same place
      setSelectedCell((c) => (c && c.row < simulationResults.rows && c.col < simulationResults.cols ? c : null));
    }
  }, [status, simulationResults, simulationRequest, dispatch]);

  const frameCount = results ? results.frameTimes.length : 0;
  useFramePlayer(
    isAnimating && visualizationMode === VisualizationMode.VOLTAGE,
    frameCount,
    fps,
    currentTimeIndex,
    (i) => dispatch(setCurrentTimeIndex(i))
  );

  const runTissueSimulation = () => {
    setIsAnimating(false);
    runSimulation(buildTissueRequest(tissueState));
  };

  // Keep positions inside the grid when its size changes
  const setGridSize = (update: { rows?: number; cols?: number }) => {
    const rows = update.rows ?? params.rows;
    const cols = update.cols ?? params.cols;
    dispatch(updateTissueParameters(update));
    dispatch(updateTissueStimulus({ s2Row: Math.min(stimulus.s2Row, rows - 1), s2Col: Math.min(stimulus.s2Col, cols - 1) }));
    dispatch(setObstacle({ row: Math.min(obstacle.row, rows - 1), col: Math.min(obstacle.col, cols - 1) }));
  };

  const setProtocol = (protocol: 'planar' | 's1s2') => {
    dispatch(updateTissueStimulus({ protocol }));
    // The S2 wave needs time to cross the tissue
    if (protocol === 's1s2' && simulationDuration < stimulus.s2StartTime + S2_CROSSING_TIME) {
      dispatch(setTissueSimulationDuration(Math.ceil((stimulus.s2StartTime + S2_CROSSING_TIME) / 100) * 100));
    }
  };

  const resetAll = () => {
    setIsAnimating(false);
    setSelectedCell(null);
    cancelSimulation();
    dispatch(resetTissueState());
  };

  const s1s2 = stimulus.protocol === 's1s2';
  const { s2Row, s2Col, s2Size } = stimulus;

  // What the mouse does on the map: inspect cells (default), draw S2, place the obstacle
  const toolOptions: MapToolOption[] = [
    INSPECT_OPTION,
    ...(s1s2 ? [{ tool: 'drawS2' as MapTool, label: 'Draw S2', hint: 'Drag to draw the S2 square; a click moves S2 to that cell.' }] : []),
    ...(conductionObstacle
      ? [{ tool: 'placeCircle' as MapTool, label: 'Place obstacle', hint: 'Drag from the centre outwards to place the obstacle; a click moves it.' }]
      : []),
    ...(advanced ? [ELECTRODE_OPTION] : [])
  ];
  const tool = activeTool(chosenTool, toolOptions);
  const toolHint = toolOptions.find((o) => o.tool === tool)?.hint;

  const handleDrag = (start: GridCell, current: GridCell) => {
    if (tool === 'drawS2') {
      const sq = squareFromDrag(start, current, s2Size, MAX_TISSUE_S2_SIZE, params.rows, params.cols);
      dispatch(updateTissueStimulus({ s2Row: sq.row, s2Col: sq.col, s2Size: sq.size }));
    } else if (tool === 'placeCircle') {
      dispatch(setObstacle(discFromDrag(start, current, obstacle.radius, OBSTACLE_RADIUS.min, OBSTACLE_RADIUS.max)));
    } else if (tool === 'placeElectrode') {
      dispatch(setTissueElectrode({ row: current.row, col: current.col }));
    }
  };
  const onDrag = tool === 'inspect' ? undefined : handleDrag;

  const outlines = useMemo<GridOutline[]>(() => {
    if (!shownRequest || !results) return [];
    const list: GridOutline[] = [];
    if (shownRequest.stimulusType !== 'none') {
      const width = shownRequest.stimulusParams?.width ?? DEFAULT_STIMULUS_WIDTH;
      list.push({ row: 0, col: 0, width, height: results.rows, color: '#1d4ed8', label: 'S1' });
    }
    const sp = shownRequest.stimulusParams;
    let shownS2: Square | null = null;
    if (shownRequest.stimulusType === 's1s2' && sp && sp.s2Row !== undefined && sp.s2Col !== undefined && sp.s2Size !== undefined) {
      shownS2 = { row: sp.s2Row, col: sp.s2Col, size: sp.s2Size };
      list.push(squareOutline(shownS2, '#047857', 'S2', true));
    }
    // The S2 of the next run, when it differs from the run shown
    const planned = { row: s2Row, col: s2Col, size: s2Size };
    if (s1s2 && (!shownS2 || !sameSquare(shownS2, planned))) list.push(squareOutline(planned, PLANNED_COLOR, 'S2 next run', false));
    return list;
  }, [shownRequest, results, s1s2, s2Row, s2Col, s2Size]);

  // The obstacle of the next run, when it differs from the run shown
  const circles = useMemo<GridCircle[]>(() => {
    if (!conductionObstacle || !shownRequest) return [];
    const c = shownRequest.obstacleCenter;
    const same = shownRequest.hasObstacle && c && c.row === obstacle.row && c.col === obstacle.col && shownRequest.obstacleRadius === obstacle.radius;
    return same ? [] : [{ ...obstacle, color: PLANNED_COLOR, label: 'obstacle next run' }];
  }, [conductionObstacle, obstacle, shownRequest]);

  // Advanced: the pseudo-ECG electrode on the map, and its trace for the run shown
  const electrodeCircles = useMemo<GridCircle[]>(() => {
    if (!advanced) return [];
    const e = clampElectrode(electrode, results ? results.rows : params.rows, results ? results.cols : params.cols);
    return [{ row: e.row, col: e.col, radius: 1.5, color: ELECTRODE_COLOR, dashed: false }];
  }, [advanced, electrode, results, params.rows, params.cols]);
  const allCircles = useMemo(() => [...circles, ...electrodeCircles], [circles, electrodeCircles]);
  const ecg = useMemo(() => {
    if (!advanced || !results) return null;
    const e = clampElectrode(electrode, results.rows, results.cols);
    const trace = pseudoEcg(results, e);
    return { e, trace, extent: ecgExtent(trace) };
  }, [advanced, results, electrode]);

  // Before the first run: an empty tissue with the obstacle, S1 and S2 of the current settings,
  // so they can be placed straight away
  const preview = useMemo(() => {
    const { rows, cols } = params;
    const mask = new Uint8Array(rows * cols);
    if (conductionObstacle) markDisc(mask, rows, cols, obstacle.row, obstacle.col, obstacle.radius);
    const pixels = gridPixels(rows * cols, () => 0, rgbScale(0, 1, voltageColorStops), () => true, mask);
    const list: GridOutline[] = [{ row: 0, col: 0, width: DEFAULT_STIMULUS_WIDTH, height: rows, color: '#1d4ed8', label: 'S1' }];
    if (s1s2) list.push(squareOutline({ row: s2Row, col: s2Col, size: s2Size }, PLANNED_COLOR, 'S2', false));
    return { rows, cols, pixels, outlines: list };
  }, [params, conductionObstacle, obstacle, s1s2, s2Row, s2Col, s2Size]);

  const metrics = useMemo(() => {
    if (!results) return null;
    let maxAt = -1;
    let activated = 0;
    let conducting = 0;
    for (let r = 0; r < results.rows; r++) {
      for (let c = 0; c < results.cols; c++) {
        if (results.nonConducting[r * results.cols + c]) continue;
        conducting++;
        const t = results.activationTimes[r][c];
        if (t >= 0) {
          activated++;
          if (t > maxAt) maxAt = t;
        }
      }
    }
    // CV, mean first-beat APD and wavelength: the same helper as the Arrhythmia tab
    const wave = measureWave(results);
    return { maxAt, activated, conducting, ...wave };
  }, [results]);

  // Advanced: wavelength with the ERP of a single cell with the parameters of the run shown
  const erpWave = useMemo(() => {
    if (!advanced || !metrics || !shownRequest) return null;
    const cell = resolveTissueParams(shownRequest.params);
    const g = shownRequest.hasRepolarizationGradient && shownRequest.tauCloseValues ? shownRequest.tauCloseValues : null;
    return erpWavelength(metrics.cv, cell, g);
  }, [advanced, metrics, shownRequest]);

  const durationTooShort = s1s2 && simulationDuration < stimulus.s2StartTime + S2_CROSSING_TIME;

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4">Tissue Propagation</h2>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Controls Panel */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Tissue</h3>
            <div className="space-y-4">
              <Slider
                id="diffusion-coefficient"
                label="Diffusion coefficient D"
                value={params.diffusionCoefficient}
                min={MIN_DIFFUSION}
                max={MAX_DIFFUSION}
                step={0.01}
                digits={2}
                unit="cells²/ms"
                tip={tissueParameterTooltips.diffusionCoefficient}
                onChange={(v) => dispatch(updateTissueParameters({ diffusionCoefficient: v }))}
              />
              <Slider
                id="tissue-rows"
                label="Rows"
                value={params.rows}
                min={20}
                max={100}
                step={1}
                unit="cells"
                disabled={running}
                onChange={(v) => setGridSize({ rows: v })}
              />
              <Slider
                id="tissue-cols"
                label="Columns"
                value={params.cols}
                min={20}
                max={100}
                step={1}
                unit="cells"
                disabled={running}
                onChange={(v) => setGridSize({ cols: v })}
              />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Cell model</h3>
            <CellModelControls
              idPrefix="tissue"
              params={params}
              tips={cellParameterTooltips}
              onChange={(update) => dispatch(updateTissueParameters(update))}
              locked={gradient.enabled ? { tau_close: 'Set by the repolarization gradient (left to right) while it is on.' } : undefined}
            />
          </div>

          {/* Stimulation */}
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Stimulation protocol</h3>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                className={`px-3 py-2 rounded ${!s1s2 ? 'bg-primary text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
                onClick={() => setProtocol('planar')}
              >
                Planar wave (S1 only)
              </button>
              <button
                className={`px-3 py-2 rounded ${s1s2 ? 'bg-primary text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
                onClick={() => setProtocol('s1s2')}
              >
                S1-S2 protocol
              </button>
            </div>

            <div className="space-y-4">
              <TipLabel tip={tissueParameterTooltips.stimulusLocation} className="block font-medium text-gray-700">
                S1: band of {DEFAULT_STIMULUS_WIDTH} columns along the left edge
              </TipLabel>
              <Slider
                id="s1-amplitude"
                label="S1 amplitude"
                value={stimulus.s1Amplitude}
                min={0.1}
                max={2}
                step={0.05}
                digits={2}
                unit="(normalized voltage per ms)"
                tip={tissueParameterTooltips.stimulusStrength}
                onChange={(v) => dispatch(updateTissueStimulus({ s1Amplitude: v }))}
              />
              <Slider
                id="s1-duration"
                label="S1 duration"
                value={stimulus.s1Duration}
                min={0.5}
                max={10}
                step={0.5}
                digits={1}
                unit="ms"
                tip={stimulusParameterTooltips.duration}
                onChange={(v) => dispatch(updateTissueStimulus({ s1Duration: v }))}
              />
              <Slider
                id="s1-start"
                label="S1 start time"
                value={stimulus.s1StartTime}
                min={0}
                max={100}
                step={1}
                unit="ms"
                tip={stimulusParameterTooltips.startTime}
                onChange={(v) => dispatch(updateTissueStimulus({ s1StartTime: v }))}
              />

              {s1s2 && (
                <div className="space-y-4 border-t pt-4">
                  <h4 className="font-medium text-gray-700">S2: square stimulus</h4>
                  <p className="text-xs text-gray-600">
                    Choose <em>Draw S2</em> above the map and drag a square (a click moves it), or use the sliders below.
                  </p>
                  <Slider
                    id="s2-start"
                    label="S2 start time"
                    value={stimulus.s2StartTime}
                    min={50}
                    max={2000}
                    step={5}
                    unit="ms"
                    onChange={(v) => dispatch(updateTissueStimulus({ s2StartTime: v }))}
                    hint={`Coupling interval (S2 start − S1 start): ${(stimulus.s2StartTime - stimulus.s1StartTime).toFixed(0)} ms.`}
                  />
                  <Slider
                    id="s2-amplitude"
                    label="S2 amplitude"
                    value={stimulus.s2Amplitude}
                    min={0.1}
                    max={2}
                    step={0.05}
                    digits={2}
                    unit="(normalized voltage per ms)"
                    tip={tissueParameterTooltips.stimulusStrength}
                    onChange={(v) => dispatch(updateTissueStimulus({ s2Amplitude: v }))}
                  />
                  <Slider
                    id="s2-duration"
                    label="S2 duration"
                    value={stimulus.s2Duration}
                    min={0.5}
                    max={10}
                    step={0.5}
                    digits={1}
                    unit="ms"
                    onChange={(v) => dispatch(updateTissueStimulus({ s2Duration: v }))}
                  />
                  <Slider
                    id="s2-row"
                    label="S2 centre row"
                    value={stimulus.s2Row}
                    min={0}
                    max={params.rows - 1}
                    step={1}
                    tip={tissueParameterTooltips.s2Location}
                    onChange={(v) => dispatch(updateTissueStimulus({ s2Row: v }))}
                  />
                  <Slider
                    id="s2-col"
                    label="S2 centre column"
                    value={stimulus.s2Col}
                    min={0}
                    max={params.cols - 1}
                    step={1}
                    tip={tissueParameterTooltips.s2Location}
                    onChange={(v) => dispatch(updateTissueStimulus({ s2Col: v }))}
                  />
                  <Slider
                    id="s2-size"
                    label="S2 size (side of the square)"
                    value={stimulus.s2Size}
                    min={2}
                    max={MAX_TISSUE_S2_SIZE}
                    step={1}
                    unit="cells"
                    onChange={(v) => dispatch(updateTissueStimulus({ s2Size: v }))}
                  />
                </div>
              )}

              <div className="border-t pt-4">
                <Slider
                  id="simulation-duration"
                  label="Simulation duration"
                  value={simulationDuration}
                  min={100}
                  max={3000}
                  step={100}
                  unit="ms"
                  tip={tissueParameterTooltips.simulationDuration}
                  onChange={(v) => dispatch(setTissueSimulationDuration(v))}
                  hint={durationTooShort
                    ? `The S2 wave needs about ${S2_CROSSING_TIME} ms to cross the tissue: use at least ${stimulus.s2StartTime + S2_CROSSING_TIME} ms.`
                    : undefined}
                />
              </div>
            </div>
          </div>

          {/* Obstacle and gradient */}
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Tissue features</h3>
            <div className="space-y-4">
              <div>
                <div className="flex items-center mb-2">
                  <input
                    id="conduction-obstacle"
                    type="checkbox"
                    checked={conductionObstacle}
                    onChange={() => dispatch(toggleConductionObstacle())}
                    className="h-4 w-4 text-primary mr-2"
                  />
                  <label htmlFor="conduction-obstacle" className="text-sm font-medium text-gray-700">
                    Circular non-conducting obstacle
                  </label>
                </div>
                {conductionObstacle && (
                  <div className="ml-6 space-y-3">
                    <p className="text-xs text-gray-600">Choose <em>Place obstacle</em> above the map and drag from the centre outwards, or use the sliders.</p>
                    <Slider
                      id="obstacle-row"
                      label="Obstacle centre row"
                      value={obstacle.row}
                      min={0}
                      max={params.rows - 1}
                      step={1}
                      tip={tissueParameterTooltips.obstacleCenter}
                      onChange={(v) => dispatch(setObstacle({ row: v }))}
                    />
                    <Slider
                      id="obstacle-col"
                      label="Obstacle centre column"
                      value={obstacle.col}
                      min={0}
                      max={params.cols - 1}
                      step={1}
                      tip={tissueParameterTooltips.obstacleCenter}
                      onChange={(v) => dispatch(setObstacle({ col: v }))}
                    />
                    <Slider
                      id="obstacle-radius"
                      label="Obstacle radius"
                      value={obstacle.radius}
                      min={2}
                      max={30}
                      step={1}
                      unit="cells"
                      tip={tissueParameterTooltips.obstacleRadius}
                      onChange={(v) => dispatch(setObstacle({ radius: v }))}
                    />
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center mb-2">
                  <input
                    id="repolarization-gradient"
                    type="checkbox"
                    checked={gradient.enabled}
                    onChange={() => dispatch(toggleRepolarizationGradient())}
                    className="h-4 w-4 text-primary mr-2"
                  />
                  <TipLabel tip={tissueParameterTooltips.repolarizationGradient} htmlFor="repolarization-gradient" className="text-sm font-medium text-gray-700">
                    Repolarization gradient (τ_close from left to right)
                  </TipLabel>
                </div>
                {gradient.enabled && (
                  <div className="ml-6 space-y-3">
                    <p className="text-xs text-gray-600">Replaces the τ_close of the cell model (that slider is off while the gradient is on).</p>
                    <Slider
                      id="gradient-left"
                      label="τ_close at the left edge"
                      value={gradient.left}
                      min={20}
                      max={200}
                      step={5}
                      unit="ms"
                      onChange={(v) => dispatch(setRepolarizationGradient({ left: v }))}
                    />
                    <Slider
                      id="gradient-right"
                      label="τ_close at the right edge"
                      value={gradient.right}
                      min={20}
                      max={200}
                      step={5}
                      unit="ms"
                      onChange={(v) => dispatch(setRepolarizationGradient({ right: v }))}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Simulation Controls */}
          <div className="bg-white rounded-lg shadow-lg p-4">
            <h3 className="text-lg font-semibold mb-4">Simulation</h3>
            <div className="space-y-3">
              <button
                onClick={resetAll}
                className="w-full bg-gray-200 px-4 py-2 rounded hover:bg-gray-300 transition-colors"
              >
                Reset all settings to defaults
              </button>
              <ShareLinkButton getPayload={() => ({ tab: 'tissue', settings: tissueShareFromState(tissueState) })} />
            </div>
          </div>
        </div>

        {/* Visualization Panel */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <RunBar
              onRun={runTissueSimulation}
              status={status}
              progress={progress}
              estimatedTimeRemaining={estimatedTimeRemaining}
              error={error}
              onCancel={cancelSimulation}
            />
            <div className="flex flex-wrap justify-between items-center mb-4 gap-2">
              <h3 className="text-lg font-semibold">Tissue</h3>
              <div className="flex space-x-2">
                {[
                  { mode: VisualizationMode.VOLTAGE, label: 'Voltage' },
                  { mode: VisualizationMode.ACTIVATION_TIMES, label: 'Activation times' },
                  { mode: VisualizationMode.ACTION_POTENTIAL_DURATION, label: 'APD' }
                ].map(({ mode, label }) => (
                  <button
                    key={mode}
                    className={`px-3 py-1 rounded text-sm ${visualizationMode === mode ? 'bg-primary text-white' : 'bg-gray-200 hover:bg-gray-300'}`}
                    onClick={() => dispatch(setVisualizationMode(mode))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <MapToolBar options={toolOptions} tool={tool} onChange={setChosenTool} />
            {results && <PreviousRunNotice running={running} />}
            <div className={previousRunClass(running)}>

            {results && visualizationMode === VisualizationMode.VOLTAGE && (
              <div className="mb-3">
                <div className="flex items-center gap-3 mb-2">
                  <button
                    onClick={() => setIsAnimating(!isAnimating)}
                    className={`px-3 py-1 rounded text-sm text-white ${isAnimating ? 'bg-red-500' : 'bg-green-500'}`}
                  >
                    {isAnimating ? 'Pause' : 'Play'}
                  </button>
                  <label htmlFor="animation-speed" className="text-sm text-gray-700">Speed: {fps} frames/s</label>
                  <input
                    id="animation-speed"
                    type="range"
                    min={2}
                    max={60}
                    step={1}
                    value={fps}
                    onChange={(e) => setFps(parseInt(e.target.value, 10))}
                  />
                </div>
                <label htmlFor="time-slider" className="block text-sm text-gray-700 mb-1">
                  Time: {results.frameTimes[Math.min(currentTimeIndex, frameCount - 1)]?.toFixed(0)} ms
                  <span className="text-gray-500"> (one frame every {results.saveInterval} ms)</span>
                </label>
                <input
                  id="time-slider"
                  type="range"
                  min={0}
                  max={frameCount - 1}
                  step={1}
                  value={Math.min(currentTimeIndex, frameCount - 1)}
                  onChange={(e) => {
                    setIsAnimating(false);
                    dispatch(setCurrentTimeIndex(parseInt(e.target.value, 10)));
                  }}
                  className="w-full"
                />
              </div>
            )}
            {results && visualizationMode === VisualizationMode.ACTIVATION_TIMES && (
              <TipLabel tip={tissueMeasurementTooltips.activationTime} className="block text-sm text-gray-700 mb-2">
                First activation time of each cell (v rising through 0.5)
              </TipLabel>
            )}
            {results && visualizationMode === VisualizationMode.ACTION_POTENTIAL_DURATION && (
              <TipLabel tip={tissueMeasurementTooltips.apd} className="block text-sm text-gray-700 mb-2">
                APD of each cell's first beat (v from 0.5 up to 0.1 down)
              </TipLabel>
            )}

            {results ? (
              <TissueVisualization
                results={results}
                visualizationMode={visualizationMode}
                frameIndex={currentTimeIndex}
                selectedCell={selectedCell}
                onCellClick={(row, col) => setSelectedCell({ row, col })}
                outlines={outlines}
                circles={allCircles}
                onDrag={onDrag}
                idleHint={toolHint}
                onHoverCell={setHoverCell}
              />
            ) : (
              <div className="flex flex-col items-center">
                <GridCanvas
                  rows={preview.rows}
                  cols={preview.cols}
                  size={500}
                  pixels={preview.pixels}
                  outlines={preview.outlines}
                  circles={electrodeCircles}
                  describeCell={(row, col) => `Row ${row}, column ${col}`}
                  onDrag={onDrag}
                  idleHint={tool === 'inspect' ? 'Press Run Simulation to see tissue activity.' : `${toolHint} Then press Run Simulation.`}
                />
              </div>
            )}
            {ecg && shownRequest && (
              <EcgPanel
                idPrefix="tissue"
                ecg={ecg.trace}
                electrode={ecg.e}
                frameIndex={currentTimeIndex}
                onSeek={(k) => {
                  setIsAnimating(false);
                  dispatch(setVisualizationMode(VisualizationMode.VOLTAGE));
                  dispatch(setCurrentTimeIndex(k));
                }}
                onHeight={(h) => dispatch(setTissueElectrode({ height: h }))}
                tip={tissueMeasurementTooltips.pseudoEcg}
              >
                {shownRequest.stimulusType !== 's1s2' && (
                  <p data-testid="ecg-qt">
                    QT (start of the QRS to the end of T, where the trace returns to within 5 % of its largest value):{' '}
                    {ecg.extent ? `${(ecg.extent.end - ecg.extent.onset).toFixed(0)} ms` : 'the trace has not returned to baseline by the end of the run'}
                  </p>
                )}
                {(shownRequest.params?.diffusionCoefficient ?? 0.1) < 1 && (
                  <p className="text-xs text-gray-600">
                    At D {(shownRequest.params?.diffusionCoefficient ?? 0.1).toString()} a wave needs longer to cross the sheet than one
                    action potential lasts, so QRS and T overlap. For ECG-like proportions (QRS much shorter than the APD, a flat ST
                    segment) use D 2:{' '}
                    <button
                      className="underline text-blue-700"
                      onClick={() => dispatch(updateTissueParameters({ diffusionCoefficient: 2 }))}
                    >
                      set D to 2
                    </button>{' '}
                    and run again.
                  </p>
                )}
              </EcgPanel>
            )}
            </div>
          </div>

          {results && (
            <CellApCard results={results} selected={selectedCell} hover={hoverCell} running={running} tip={tissueMeasurementTooltips.apd} />
          )}

          {results && metrics && (
            <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
              <h3 className="text-lg font-semibold mb-4">Propagation measurements</h3>
              <PreviousRunNotice running={running} />
              <div className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 ${previousRunClass(running)}`}>
                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={tissueMeasurementTooltips.activationTime} className="text-sm text-gray-500">
                    Latest first activation
                  </TipLabel>
                  <div className="text-xl font-semibold">{metrics.maxAt >= 0 ? `${metrics.maxAt.toFixed(1)} ms` : '–'}</div>
                  <div className="text-xs text-gray-500">{metrics.activated} of {metrics.conducting} conducting cells activated</div>
                </div>
                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={tissueMeasurementTooltips.apd} className="text-sm text-gray-500">
                    Mean APD (first beat)
                  </TipLabel>
                  <div className="text-xl font-semibold">{metrics.meanApd !== null ? `${metrics.meanApd.toFixed(1)} ms` : '–'}</div>
                  <div className="text-xs text-gray-500">over {metrics.apdCount} cells with a complete beat</div>
                </div>
                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={tissueParameterTooltips.diffusionCoefficient} className="text-sm text-gray-500">
                    Conduction velocity
                  </TipLabel>
                  <div className="text-xl font-semibold">{metrics.cv !== null ? `${metrics.cv.toFixed(3)} cells/ms` : '–'}</div>
                  <div className="text-xs text-gray-500">columns {metrics.colA} to {metrics.colB}, first activation, median over {metrics.cvRows} rows</div>
                </div>
                <div className="bg-gray-50 p-3 rounded">
                  <TipLabel tip={tissueMeasurementTooltips.wavelength} className="text-sm text-gray-500">
                    Wavelength (CV × APD)
                  </TipLabel>
                  <div className="text-xl font-semibold">{metrics.wavelength !== null ? `${metrics.wavelength.toFixed(0)} cells` : '–'}</div>
                  <div className="text-xs text-gray-500">
                    {metrics.wavelength !== null && metrics.cv !== null && metrics.meanApd !== null
                      ? `${metrics.cv.toFixed(3)} cells/ms × ${metrics.meanApd.toFixed(1)} ms; the tissue is ${results.cols} cells wide`
                      : 'needs both a conduction velocity and an APD'}
                  </div>
                </div>
                {erpWave && (
                  <div className="bg-indigo-50 p-3 rounded" data-testid="erp-wavelength">
                    <TipLabel tip={tissueMeasurementTooltips.wavelengthErp} className="text-sm text-gray-500">
                      Wavelength (CV × ERP)
                    </TipLabel>
                    <div className="text-xl font-semibold">{erpWave.wavelength !== null ? `${erpWave.wavelength.toFixed(0)} cells` : '–'}</div>
                    <div className="text-xs text-gray-500">
                      {erpWave.wavelength !== null && metrics.cv !== null
                        ? `${metrics.cv.toFixed(3)} cells/ms × ERP ${erpWave.erp} ms (one cell, Cell tab protocol${erpWave.gradient ? `, τ_close ${erpWave.tauClose} ms, the middle of the gradient` : ''})`
                        : erpWave.erp === null ? 'the ERP could not be measured for these parameters' : 'needs a conduction velocity'}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="bg-blue-50 border-l-4 border-primary rounded-lg p-4 mb-6">
            <h3 className="text-lg font-semibold text-primary mb-2">About tissue propagation</h3>
            <p className="mb-2">
              Each grid cell runs the Mitchell-Schaeffer model and is coupled to its four neighbours by diffusion
              (coefficient D, the same in every direction). An excited cell pulls up its neighbours until they fire too,
              so a wave travels across the sheet.
            </p>
            <ul className="list-disc ml-6 mb-2">
              <li>Blue: resting tissue (v near 0)</li>
              <li>Red: excited tissue (v near 1)</li>
              <li>White: v around 0.5, at the wavefront and in the repolarizing tail</li>
              <li>Dark grey: non-conducting cells (obstacle)</li>
            </ul>
            <p>
              <strong>Tip:</strong> the default 600 ms lets a planar wave cross the tissue (about 330 ms at D = 0.1) and
              the cells repolarize. For S1-S2, run long enough for the S2 wave to cross as well.
            </p>
          </div>

          <div className="mt-8">
            <EducationalPanel
              title="Cardiac Tissue Propagation"
              basicContent={<div dangerouslySetInnerHTML={{ __html: tissueEducation.basic.content }} />}
              intermediateContent={<div dangerouslySetInnerHTML={{ __html: tissueEducation.intermediate.content }} />}
              advancedContent={<div dangerouslySetInnerHTML={{ __html: tissueEducation.advanced.content }} />}
              clinicalRelevance={<div dangerouslySetInnerHTML={{ __html: tissueEducation.clinical.content }} />}
              className="mb-6"
            />
            <SelfAssessmentQuiz
              title="Test Your Knowledge: Cardiac Tissue Propagation"
              questions={tissueModuleQuizQuestions}
              className="mt-6"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default TissueModule;
