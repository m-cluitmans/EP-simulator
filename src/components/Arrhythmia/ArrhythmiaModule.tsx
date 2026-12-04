import React, { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import {
  ArrhythmiaType,
  FibrosisPattern,
  setArrhythmiaType,
  setFibrosisPattern,
  setFibrosisDensity,
  setFibrosisSeed,
  setScar,
  setIsthmus,
  setIntervention,
  setArrhythmiaElectrode,
  setArrhythmiaGradient,
  setArrhythmiaDuration,
  setArrhythmiaResults,
  setCurrentArrhythmiaTimeIndex,
  updateTissueParams,
  updateS1S2Protocol,
  buildArrhythmiaRequest
} from '../../store/slices/arrhythmiaSlice';
import { useArrhythmiaSimulation, SimulationStatus } from '../../hooks/useSimulation';
import { useFramePlayer } from '../../hooks/useFramePlayer';
import {
  ArrhythmiaResults, Intervention, Rect, Side, generateFibrosis, isthmusPassage, ISTHMUS_EXIT_DISTANCE
} from '../../models/ArrhythmiaModel';
import { voltageColorStops } from '../../utils/colorScales';
import { STIMULUS_RESPONSE_DELAY } from '../../models/measurements';
import { measureWave, reentryCycleLength, erpWavelength } from '../../models/wavelength';
import ArrhythmiaVisualization from './ArrhythmiaVisualization';
import S1S2Controls from './S1S2Controls';
import InterventionControls, { INTERVENTION_COLOR, INTERVENTION_SYMBOL, describeIntervention } from './InterventionControls';
import { CellApCard } from '../common/CellTracePanel';
import GridCanvas, { GridCell, GridCircle, GridOutline, gridPixels, rgbScale } from '../common/GridCanvas';
import {
  MapTool, MapToolOption, MapToolBar, INSPECT_OPTION, activeTool, rectFromDrag, discFromDrag,
  interventionTool, interventionOfTool, ELECTRODE_OPTION, ELECTRODE_COLOR
} from '../common/mapEditing';
import EcgPanel from '../common/EcgPanel';
import { pseudoEcg, clampElectrode, dominantPeriod } from '../../models/pseudoEcg';
import { tissueMeasurementTooltips } from '../../data/tissueEducation';
import RunBar from '../common/RunBar';
import ShareLinkButton from '../common/ShareLinkButton';
import { arrhythmiaShareFromState } from '../../utils/shareLink';
import PreviousRunNotice, { previousRunClass } from '../common/PreviousRunNotice';
import EducationalPanel from '../Shared/EducationalPanel';
import SelfAssessmentQuiz from '../Shared/SelfAssessmentQuiz';
import CellModelControls from '../Shared/CellModelControls';
import { Slider, TipLabel } from '../Shared/Controls';
import {
  arrhythmiaParameterTooltips,
  arrhythmiaResultTooltips,
  reentryEducation,
  fibrosisEducation,
  arrhythmiaModuleQuizQuestions
} from '../../data/arrhythmiaEducation';

const TYPE_INFO: Record<ArrhythmiaType, { label: string; description: string }> = {
  [ArrhythmiaType.NORMAL]: { label: 'Normal Propagation', description: 'S1 only: one planar wave crosses the tissue.' },
  [ArrhythmiaType.REENTRY]: { label: 'Reentry', description: 'S1 plus a premature S2 at 400 ms: unidirectional block, then reentry.' },
  [ArrhythmiaType.FIBROSIS]: { label: 'Fibrosis Effects', description: 'The same S1-S2 protocol with 20 % patchy fibrosis.' },
  [ArrhythmiaType.ISTHMUS]: {
    label: 'Isthmus (Advanced)',
    description: 'S1 only, through a 4-cell gap between two scars, at reduced excitability (τ_in 0.8). Narrow the gap to see block at the exit.'
  },
};

const PATTERN_LABELS: Record<FibrosisPattern, string> = {
  [FibrosisPattern.NONE]: 'None',
  [FibrosisPattern.DIFFUSE]: 'Diffuse',
  [FibrosisPattern.PATCHY]: 'Patchy',
  [FibrosisPattern.COMPACT]: 'Compact',
  [FibrosisPattern.CIRCULAR]: 'Circular scar',
  [FibrosisPattern.ISTHMUS]: 'Two scars, isthmus',
};

const ADVANCED_TYPES: ArrhythmiaType[] = [ArrhythmiaType.ISTHMUS];
const ADVANCED_PATTERNS: FibrosisPattern[] = [FibrosisPattern.ISTHMUS];

/** Scar radius range (cells), as on the slider. */
const SCAR_RADIUS = { min: 2, max: 40 };
const PLANNED_COLOR = '#ea580c';
const sameRect = (a: Rect, b: Rect) => a.row === b.row && a.col === b.col && a.width === b.width && a.height === b.height;

const SIDE_NAMES: Record<Side, string> = { left: 'left', right: 'right', top: 'top', bottom: 'bottom' };

function s2Summary(r: ArrhythmiaResults): string {
  switch (r.s2.outcome) {
    case 'none':
      return 'No S2 was given.';
    case 'no-capture':
      return 'S2 did not capture: it fell in tissue that was still refractory.';
    case 'undetermined':
      return 'S2 was given, but what its wave did cannot be judged: there is too little conducting tissue around the S2 region (fibrosis or the grid edge). Watch the animation.';
    case 'conducted':
      return 'S2 captured and its wave spread in all directions (no unidirectional block).';
    case 'unidirectional-block': {
      const sides = (Object.keys(r.s2.sides) as Side[]);
      const blocked = sides.filter((s) => r.s2.sides[s] === 'blocked').map((s) => SIDE_NAMES[s]);
      const conducted = sides.filter((s) => r.s2.sides[s] === 'conducted').map((s) => SIDE_NAMES[s]);
      return `Unidirectional block: the S2 wave spread to the ${conducted.join(', ')} but was blocked to the ${blocked.join(', ')}.`;
    }
    default:
      return '';
  }
}

function reentrySummary(r: ArrhythmiaResults, duration: number): string {
  const re = r.reentry;
  if (!re.detected) return 'No reentry: no cell activated more often than the stimuli explain.';
  const first = re.firstTime !== null ? `first re-excitation at ${re.firstTime.toFixed(0)} ms` : '';
  const turns = `${re.cycles} reentrant beat${re.cycles === 1 ? '' : 's'} in the busiest cell`;
  const end = re.sustained
    ? `still going at the end of the run (${duration} ms)`
    : `stopped; last re-excitation at ${re.lastTime !== null ? re.lastTime.toFixed(0) : '?'} ms`;
  return `Reentry: ${first}; ${turns}; ${end}. ${re.cellCount} cells were re-excited.`;
}

/** What the interventions did to the reentry: when it stopped, or that it went on. */
function interventionVerdict(r: ArrhythmiaResults, list: Intervention[], duration: number): string {
  const re = r.reentry;
  if (!re.detected) return 'no reentry in this run';
  const first = Math.min(...list.map((iv) => iv.time));
  if (re.sustained) return `reentry still going at the end of the run (${duration} ms)`;
  const last = re.lastTime ?? 0;
  // A re-excitation just before the intervention is the wave it stopped (same margin as for stimulus responses)
  if (last < first - STIMULUS_RESPONSE_DELAY) return `reentry had already stopped at ${last.toFixed(0)} ms, before the first intervention`;
  if (last < first + 1) return `reentry stopped at the first intervention (last re-excitation at ${last.toFixed(0)} ms)`;
  return `reentry stopped at ${last.toFixed(0)} ms (last re-excitation), ${(last - first).toFixed(0)} ms after the first intervention`;
}

function isthmusVerdict(p: { centre: number | null; exit: number | null }): string {
  if (p.centre === null) return 'the wave did not reach the gap';
  if (p.exit === null) return 'blocked at the exit';
  return 'conducted';
}

const ArrhythmiaModule: React.FC = () => {
  const dispatch = useDispatch();
  const arrState = useSelector((state: RootState) => state.arrhythmia);
  const advanced = useSelector((state: RootState) => state.ui.advanced);
  const {
    tissueParams,
    selectedArrhythmiaType,
    fibrosisPattern,
    fibrosisDensity,
    fibrosisSeed,
    scar,
    isthmus,
    interventions,
    electrode,
    repolarizationGradient: gradient,
    simulationDuration,
    results,
    resultsRequest: shownRequest,
    currentTimeIndex,
    s1s2Protocol
  } = arrState;

  const [isAnimating, setIsAnimating] = useState(false);
  const [fps, setFps] = useState(25);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);
  const [showMarkers, setShowMarkers] = useState(true);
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
  } = useArrhythmiaSimulation();
  const running = status === SimulationStatus.RUNNING;

  // Results and their request go to the store together: everything below describes the run shown,
  // also after switching tabs, never the current (possibly changed) settings
  useEffect(() => {
    if (status === SimulationStatus.COMPLETED && simulationResults && simulationRequest) {
      dispatch(setArrhythmiaResults({ results: simulationResults, request: simulationRequest }));
      // Keep the clicked cell, so runs can be compared at the same place
      setSelectedCell((c) => (c && c.row < simulationResults.rows && c.col < simulationResults.cols ? c : null));
    }
  }, [status, simulationResults, simulationRequest, dispatch]);

  const frameCount = results ? results.frameTimes.length : 0;
  useFramePlayer(isAnimating, frameCount, fps, currentTimeIndex, (i) => dispatch(setCurrentArrhythmiaTimeIndex(i)));

  const runArrhythmiaSimulation = () => {
    setIsAnimating(false);
    runSimulation(buildArrhythmiaRequest(arrState, advanced));
  };

  // Wavelength of the S1 wave (only activations before S2) and, with reentry, its cycle length
  const waveInfo = useMemo(() => {
    if (!results || !shownRequest) return null;
    const s2On = shownRequest.s2Amplitude > 0 && shownRequest.s2Duration > 0;
    const wave = measureWave(results, s2On ? shownRequest.s2StartTime : Infinity);
    const cycle = results.reentryDetected ? reentryCycleLength(results, results.expectedActivations) : null;
    // Advanced: the same CV times the ERP of one cell with the run's parameters
    const erp = advanced ? erpWavelength(wave.cv, shownRequest, shownRequest.repolarizationGradient ?? null) : null;
    const passage = advanced && shownRequest.fibrosisPattern === FibrosisPattern.ISTHMUS && shownRequest.isthmus
      ? isthmusPassage(results, shownRequest.isthmus)
      : null;
    return { wave, cycle, erp, passage };
  }, [results, shownRequest, advanced]);

  const s2Shown = shownRequest && shownRequest.s2Amplitude > 0 && shownRequest.s2Duration > 0 ? shownRequest.s2Location : null;
  const s2Planned = selectedArrhythmiaType !== ArrhythmiaType.NORMAL && s1s2Protocol.s2Amplitude > 0;
  const scarPlanned = fibrosisPattern === FibrosisPattern.CIRCULAR;

  // Interventions with an area (Advanced mode): each can be drawn on the map
  const areaInterventions = useMemo(
    () => (advanced ? interventions.map((iv, i) => ({ iv, i })).filter(({ iv }) => iv.enabled && !iv.everywhere) : []),
    [advanced, interventions]
  );

  // What the mouse does on the map: inspect cells (default), draw S2, place the circular scar, draw an intervention area
  const toolOptions: MapToolOption[] = [
    INSPECT_OPTION,
    ...(s2Planned ? [{ tool: 'drawS2' as MapTool, label: 'Draw S2', hint: 'Drag to draw the S2 area; a click moves S2 to that cell.' }] : []),
    ...(scarPlanned ? [{ tool: 'placeCircle' as MapTool, label: 'Place scar', hint: 'Drag from the centre outwards to place the scar; a click moves it.' }] : []),
    ...areaInterventions.map(({ iv, i }) => ({
      tool: interventionTool(i),
      label: `Draw area ${INTERVENTION_SYMBOL[iv.kind]}${i + 1}`,
      hint: `Drag to draw the area of intervention ${i + 1}; a click moves it to that cell.`
    })),
    ...(advanced ? [ELECTRODE_OPTION] : [])
  ];
  const tool = activeTool(chosenTool, toolOptions);
  const toolHint = toolOptions.find((o) => o.tool === tool)?.hint;
  const handleDrag = (start: GridCell, current: GridCell) => {
    if (tool === 'drawS2') {
      dispatch(updateS1S2Protocol({ s2Location: rectFromDrag(start, current, s1s2Protocol.s2Location, tissueParams.rows, tissueParams.cols) }));
    } else if (tool === 'placeCircle') {
      dispatch(setScar(discFromDrag(start, current, scar.radius, SCAR_RADIUS.min, SCAR_RADIUS.max)));
    } else if (tool === 'placeElectrode') {
      dispatch(setArrhythmiaElectrode({ row: current.row, col: current.col }));
    } else {
      const index = interventionOfTool(tool);
      if (index !== null) {
        const region = rectFromDrag(start, current, interventions[index].region, tissueParams.rows, tissueParams.cols);
        dispatch(setIntervention({ index, update: { region } }));
      }
    }
  };
  const onDrag = tool === 'inspect' ? undefined : handleDrag;

  // S2 area and scar of the next run, drawn when they differ from the run shown;
  // intervention areas of the run shown (dashed) and of the next run (solid, when different)
  const shownInterventions = useMemo(() => shownRequest?.interventions ?? [], [shownRequest]);
  const plannedOutlines = useMemo<GridOutline[]>(() => {
    const list: GridOutline[] = [];
    if (s2Planned && !(s2Shown && sameRect(s2Shown, s1s2Protocol.s2Location))) {
      list.push({ ...s1s2Protocol.s2Location, color: PLANNED_COLOR, label: 'S2 next run', dashed: false });
    }
    shownInterventions.forEach((iv) => {
      if (iv.region) list.push({ ...iv.region, color: INTERVENTION_COLOR, label: `${INTERVENTION_SYMBOL[iv.kind]} ${iv.time} ms`, dashed: true });
    });
    areaInterventions.forEach(({ iv, i }) => {
      const same = shownInterventions.some((s) => s.region && s.kind === iv.kind && s.time === iv.time && sameRect(s.region, iv.region));
      if (!same) list.push({ ...iv.region, color: INTERVENTION_COLOR, label: `${INTERVENTION_SYMBOL[iv.kind]}${i + 1} next run`, dashed: false });
    });
    return list;
  }, [s2Planned, s2Shown, s1s2Protocol.s2Location, shownInterventions, areaInterventions]);
  const plannedCircles = useMemo<GridCircle[]>(() => {
    if (!scarPlanned) return [];
    const shown = shownRequest && shownRequest.fibrosisPattern === FibrosisPattern.CIRCULAR ? shownRequest.scar : null;
    const same = shown && shown.row === scar.row && shown.col === scar.col && shown.radius === scar.radius;
    return same ? [] : [{ ...scar, color: PLANNED_COLOR, label: 'scar next run' }];
  }, [scarPlanned, shownRequest, scar]);

  // Advanced: the pseudo-ECG electrode on the map, its trace for the run shown and, during
  // reentry, the trace's dominant period (compared with the cycle length of the activations)
  const electrodeCircles = useMemo<GridCircle[]>(() => {
    if (!advanced) return [];
    const e = clampElectrode(electrode, tissueParams.rows, tissueParams.cols);
    return [{ row: e.row, col: e.col, radius: 1.5, color: ELECTRODE_COLOR, dashed: false }];
  }, [advanced, electrode, tissueParams.rows, tissueParams.cols]);
  const allCircles = useMemo(() => [...plannedCircles, ...electrodeCircles], [plannedCircles, electrodeCircles]);
  const ecg = useMemo(() => {
    if (!advanced || !results) return null;
    const e = clampElectrode(electrode, results.rows, results.cols);
    const trace = pseudoEcg(results, e);
    const re = results.reentry;
    const period = re.detected && re.firstTime !== null ? dominantPeriod(trace, re.firstTime + 200) : null;
    return { e, trace, period };
  }, [advanced, results, electrode]);

  // Before the first run: the tissue with the fibrosis, S1 and S2 of the current settings
  const preview = useMemo(() => {
    const { rows, cols } = tissueParams;
    const mask = generateFibrosis(rows, cols, fibrosisPattern, fibrosisDensity, fibrosisSeed, scar, isthmus);
    const pixels = gridPixels(rows * cols, () => 0, rgbScale(0, 1, voltageColorStops), () => true, mask);
    const list: GridOutline[] = [{ ...s1s2Protocol.s1Location, color: '#1d4ed8', label: 'S1' }];
    if (s2Planned) list.push({ ...s1s2Protocol.s2Location, color: PLANNED_COLOR, label: 'S2', dashed: false });
    areaInterventions.forEach(({ iv, i }) => list.push({ ...iv.region, color: INTERVENTION_COLOR, label: `${INTERVENTION_SYMBOL[iv.kind]}${i + 1}`, dashed: false }));
    return { rows, cols, pixels, outlines: list };
  }, [tissueParams, fibrosisPattern, fibrosisDensity, fibrosisSeed, scar, isthmus, s1s2Protocol.s1Location, s1s2Protocol.s2Location, s2Planned, areaInterventions]);

  const usesDensity = fibrosisPattern === FibrosisPattern.DIFFUSE || fibrosisPattern === FibrosisPattern.PATCHY || fibrosisPattern === FibrosisPattern.COMPACT;

  const educationalContent = useMemo(() => {
    switch (selectedArrhythmiaType) {
      case ArrhythmiaType.REENTRY:
        return (
          <div>
            <EducationalPanel
              title="Reentry Mechanisms"
              basicContent={<div dangerouslySetInnerHTML={{ __html: reentryEducation.basic.content }} />}
              intermediateContent={<div dangerouslySetInnerHTML={{ __html: reentryEducation.intermediate.content }} />}
              advancedContent={<div dangerouslySetInnerHTML={{ __html: reentryEducation.advanced.content }} />}
              clinicalRelevance={<div dangerouslySetInnerHTML={{ __html: reentryEducation.clinical.content }} />}
              className="mb-6"
            />
            <p className="mt-4 text-sm text-blue-600">
              The Reentry setting gives S2 400 ms after S1, inside the vulnerable window. Try earlier and later
              coupling intervals to find where the window begins and ends.
            </p>
          </div>
        );
      case ArrhythmiaType.FIBROSIS:
        return (
          <div>
            <EducationalPanel
              title="Cardiac Fibrosis"
              basicContent={<div dangerouslySetInnerHTML={{ __html: fibrosisEducation.basic.content }} />}
              intermediateContent={<div dangerouslySetInnerHTML={{ __html: fibrosisEducation.intermediate.content }} />}
              advancedContent={<div dangerouslySetInnerHTML={{ __html: fibrosisEducation.advanced.content }} />}
              clinicalRelevance={<div dangerouslySetInnerHTML={{ __html: fibrosisEducation.clinical.content }} />}
              className="mb-6"
            />
            <div className="my-3 bg-blue-50 p-2 rounded text-sm">
              <p className="font-medium mb-1">Fibrosis patterns:</p>
              <ul className="list-disc ml-6 space-y-1">
                <li><span className="font-semibold">Diffuse:</span> single fibrotic cells scattered at random</li>
                <li><span className="font-semibold">Patchy:</span> many small clusters of fibrotic cells</li>
                <li><span className="font-semibold">Compact:</span> a few large, nearly solid regions, like a post-infarction scar</li>
                <li><span className="font-semibold">Circular scar:</span> one solid disc with the centre and radius you set</li>
              </ul>
            </div>
            <p className="mt-4 text-sm text-blue-600">
              This setting uses the same S1-S2 protocol as Reentry, with fibrosis added, so you can see how
              non-conducting tissue changes propagation, block and reentry.
            </p>
          </div>
        );
      case ArrhythmiaType.ISTHMUS:
        return (
          <div>
            <h3 className="text-lg font-semibold mb-2">Isthmus: source and sink</h3>
            <p className="mb-2">
              A wavefront moves because excited cells pass current to resting neighbours (the source charges the sink).
              In a narrow channel few cells are excited side by side; where the channel opens up, those few cells must charge
              many more. If the cells are not excitable enough, the current is too small and the wave stops at the exit,
              even though it passed the narrowest point.
            </p>
            <p className="mb-2">
              Try it: run the preset (a 4-cell gap conducts), narrow the gap to 2 cells (block at the exit), then lower τ_in
              back towards 0.3 and see how narrow a gap still conducts. Before each run, predict the result.
            </p>
            <p className="text-sm text-gray-600">
              On this coarse grid the default cell is so excitable that even a 1-cell gap conducts, so the preset uses
              τ_in 0.8 (less sodium current, as in a border zone).
            </p>
          </div>
        );
      default:
        return (
          <div>
            <h3 className="text-lg font-semibold mb-2">Normal propagation</h3>
            <p className="mb-2">
              In the heart, each beat starts in the sinoatrial node and spreads through the conduction system and the
              myocardium. Here a single S1 stimulus along the left edge stands in for that activation: it starts a planar
              wave that crosses the tissue once.
            </p>
            <p className="text-sm text-gray-600 mt-4">
              Every cell activates once and then recovers. Without a premature beat there is no unidirectional block and
              no reentry.
            </p>
          </div>
        );
    }
  }, [selectedArrhythmiaType]);

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4">Arrhythmia Mechanisms</h2>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Controls Panel */}
        <div className="lg:col-span-1">
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-2">Arrhythmia type</h3>
            <p className="text-xs text-gray-500 mb-3">Choosing a type loads its default settings.</p>
            <div className="space-y-2">
              {Object.values(ArrhythmiaType).filter((t) => advanced || !ADVANCED_TYPES.includes(t)).map((type) => (
                <button
                  key={type}
                  className={`w-full text-left p-3 rounded-md border transition-colors ${
                    selectedArrhythmiaType === type ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'
                  }`}
                  onClick={() => dispatch(setArrhythmiaType(type))}
                >
                  <div className={`font-medium ${selectedArrhythmiaType === type ? 'text-blue-600' : 'text-gray-700'}`}>
                    {TYPE_INFO[type].label}
                  </div>
                  <div className="text-xs text-gray-500">{TYPE_INFO[type].description}</div>
                </button>
              ))}
            </div>
          </div>

          <S1S2Controls className="mb-6" />

          {advanced && (
            <InterventionControls
              className="mb-6"
              drawing={interventionOfTool(tool)}
              onDraw={(i) => setChosenTool(interventionTool(i))}
            />
          )}

          {/* Fibrosis and gradient */}
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Fibrosis and repolarization</h3>

            <div className="mb-4">
              <TipLabel tip={arrhythmiaParameterTooltips.fibrosisPattern} className="block text-sm font-medium text-gray-700 mb-2">
                Fibrosis pattern
              </TipLabel>
              <div className="grid grid-cols-2 gap-2">
                {Object.values(FibrosisPattern).filter((f) => advanced || !ADVANCED_PATTERNS.includes(f)).map((pattern) => (
                  <button
                    key={pattern}
                    className={`px-3 py-2 rounded-md text-sm ${
                      fibrosisPattern === pattern ? 'bg-blue-500 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                    }`}
                    onClick={() => dispatch(setFibrosisPattern(pattern))}
                  >
                    {PATTERN_LABELS[pattern]}
                  </button>
                ))}
              </div>
            </div>

            {usesDensity && (
              <div className="space-y-4 mb-4">
                <Slider
                  id="fibrosis-density"
                  label="Fibrosis density (target fraction)"
                  value={fibrosisDensity * 100}
                  min={0}
                  max={50}
                  step={1}
                  unit="%"
                  tip={arrhythmiaParameterTooltips.fibrosisDensity}
                  onChange={(v) => dispatch(setFibrosisDensity(v / 100))}
                  hint="The share of cells made fibrotic. The actual fraction is reported after a run."
                />
                <div>
                  <TipLabel tip={arrhythmiaParameterTooltips.fibrosisSeed} htmlFor="fibrosis-seed" className="block text-sm font-medium text-gray-700 mb-1">
                    Fibrosis seed
                  </TipLabel>
                  <div className="flex items-center gap-2">
                    <input
                      id="fibrosis-seed"
                      type="number"
                      className="flex-1 px-3 py-1.5 border border-gray-300 rounded text-sm"
                      value={fibrosisSeed}
                      min={0}
                      onChange={(e) => {
                        const value = parseInt(e.target.value, 10);
                        if (!isNaN(value) && value >= 0) dispatch(setFibrosisSeed(value));
                      }}
                    />
                    <button
                      className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm rounded"
                      onClick={() => dispatch(setFibrosisSeed(Math.floor(Math.random() * 1000000)))}
                    >
                      Random
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">The same seed and settings give the same pattern.</p>
                </div>
              </div>
            )}

            {fibrosisPattern === FibrosisPattern.CIRCULAR && (
              <div className="space-y-4 mb-4">
                <p className="text-xs text-gray-600">Choose <em>Place scar</em> above the map and drag from the centre outwards, or use the sliders.</p>
                <Slider
                  id="scar-row"
                  label="Scar centre row"
                  value={scar.row}
                  min={0}
                  max={tissueParams.rows - 1}
                  step={1}
                  tip={arrhythmiaParameterTooltips.scarCenter}
                  onChange={(v) => dispatch(setScar({ row: v }))}
                />
                <Slider
                  id="scar-col"
                  label="Scar centre column"
                  value={scar.col}
                  min={0}
                  max={tissueParams.cols - 1}
                  step={1}
                  tip={arrhythmiaParameterTooltips.scarCenter}
                  onChange={(v) => dispatch(setScar({ col: v }))}
                />
                <Slider
                  id="scar-radius"
                  label="Scar radius"
                  value={scar.radius}
                  min={2}
                  max={40}
                  step={1}
                  unit="cells"
                  tip={arrhythmiaParameterTooltips.scarRadius}
                  onChange={(v) => dispatch(setScar({ radius: v }))}
                />
              </div>
            )}

            {fibrosisPattern === FibrosisPattern.ISTHMUS && (
              <div className="space-y-4 mb-4" aria-label="Isthmus settings">
                <p className="text-xs text-gray-600">
                  Two circular scars with an open channel between them. The wave from the left must pass through the gap.
                  At the default excitability (τ_in 0.3) even a 1-cell gap conducts; source–sink block needs a less excitable
                  cell (the Isthmus type uses τ_in 0.8).
                </p>
                <Slider
                  id="isthmus-gap"
                  label="Gap between the scars"
                  value={isthmus.gap}
                  min={1}
                  max={20}
                  step={1}
                  unit="cells"
                  tip={arrhythmiaParameterTooltips.isthmusGap}
                  onChange={(v) => dispatch(setIsthmus({ gap: v }))}
                />
                <Slider
                  id="isthmus-col"
                  label="Column of the narrowest point"
                  value={isthmus.col}
                  min={10}
                  max={tissueParams.cols - 10}
                  step={1}
                  tip={arrhythmiaParameterTooltips.isthmusGap}
                  onChange={(v) => dispatch(setIsthmus({ col: v }))}
                />
                <div className="flex items-center">
                  <input
                    id="isthmus-edges"
                    type="checkbox"
                    checked={isthmus.toEdges}
                    onChange={(e) => dispatch(setIsthmus({ toEdges: e.target.checked }))}
                    className="h-4 w-4 mr-2"
                  />
                  <label htmlFor="isthmus-edges" className="text-sm text-gray-700">Scars reach the top and bottom edges (the only way through is the gap)</label>
                </div>
                {!isthmus.toEdges && (
                  <Slider
                    id="isthmus-radius"
                    label="Scar radius"
                    value={isthmus.radius}
                    min={2}
                    max={40}
                    step={1}
                    unit="cells"
                    tip={arrhythmiaParameterTooltips.scarRadius}
                    onChange={(v) => dispatch(setIsthmus({ radius: v }))}
                    hint="Smaller scars leave a path around them: the wave can go around as well as through."
                  />
                )}
              </div>
            )}

            <div className="border-t pt-4">
              <div className="flex items-center mb-2">
                <input
                  id="arr-gradient"
                  type="checkbox"
                  checked={gradient.enabled}
                  onChange={(e) => dispatch(setArrhythmiaGradient({ enabled: e.target.checked }))}
                  className="h-4 w-4 mr-2"
                />
                <TipLabel tip={arrhythmiaParameterTooltips.repolarizationGradient} htmlFor="arr-gradient" className="text-sm font-medium text-gray-700">
                  Repolarization gradient (τ_close from left to right)
                </TipLabel>
              </div>
              {gradient.enabled && (
                <div className="ml-6 space-y-3">
                  <p className="text-xs text-gray-600">Replaces the τ_close of the cell model (that slider is off while the gradient is on).</p>
                  <Slider
                    id="arr-gradient-left"
                    label="τ_close at the left edge"
                    value={gradient.left}
                    min={20}
                    max={200}
                    step={5}
                    unit="ms"
                    onChange={(v) => dispatch(setArrhythmiaGradient({ left: v }))}
                  />
                  <Slider
                    id="arr-gradient-right"
                    label="τ_close at the right edge"
                    value={gradient.right}
                    min={20}
                    max={200}
                    step={5}
                    unit="ms"
                    onChange={(v) => dispatch(setArrhythmiaGradient({ right: v }))}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Cell model</h3>
            <CellModelControls
              idPrefix="arr"
              params={tissueParams}
              tips={arrhythmiaParameterTooltips}
              onChange={(update) => dispatch(updateTissueParams(update))}
              locked={gradient.enabled ? { tau_close: 'Set by the repolarization gradient (left to right) while it is on.' } : undefined}
            />
          </div>

          {/* Simulation Controls */}
          <div className="bg-white rounded-lg shadow-lg p-4">
            <h3 className="text-lg font-semibold mb-4">Simulation</h3>
            <div className="space-y-3">
              <Slider
                id="arr-duration"
                label="Simulation duration"
                value={simulationDuration}
                min={500}
                max={3000}
                step={100}
                unit="ms"
                onChange={(v) => dispatch(setArrhythmiaDuration(v))}
                hint="Reentry needs time to develop: 1500 ms shows several turns."
              />
              <ShareLinkButton getPayload={() => ({ tab: 'arrhythmia', settings: arrhythmiaShareFromState(arrState) })} />
            </div>
          </div>
        </div>

        {/* Visualization and results */}
        <div className="lg:col-span-2">
          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <RunBar
              onRun={runArrhythmiaSimulation}
              status={status}
              progress={progress}
              estimatedTimeRemaining={estimatedTimeRemaining}
              error={error}
              onCancel={cancelSimulation}
            />
            <h3 className="text-lg font-semibold mb-4">Arrhythmia visualization</h3>
            <MapToolBar options={toolOptions} tool={tool} onChange={setChosenTool} />
            {results && shownRequest && <PreviousRunNotice running={running} />}

            {results && shownRequest ? (
              <div className={previousRunClass(running)}>
                <div className="flex flex-wrap items-center gap-3 mb-2">
                  <button
                    onClick={() => setIsAnimating(!isAnimating)}
                    className={`px-3 py-1 rounded text-sm text-white ${isAnimating ? 'bg-red-500' : 'bg-green-500'}`}
                  >
                    {isAnimating ? 'Pause' : 'Play'}
                  </button>
                  <label htmlFor="arr-fps" className="text-sm text-gray-700">Speed:</label>
                  <select
                    id="arr-fps"
                    value={fps}
                    onChange={(e) => setFps(Number(e.target.value))}
                    className="border rounded px-2 py-1 text-sm"
                  >
                    <option value={10}>Slow (10 frames/s)</option>
                    <option value={25}>Normal (25 frames/s)</option>
                    <option value={50}>Fast (50 frames/s)</option>
                  </select>
                  <label className="flex items-center text-sm text-gray-700">
                    <input type="checkbox" className="mr-1" checked={showMarkers} onChange={(e) => setShowMarkers(e.target.checked)} />
                    Show reentry and block markers
                  </label>
                </div>
                <input
                  type="range"
                  aria-label="Time"
                  className="w-full mb-2"
                  min={0}
                  max={frameCount - 1}
                  value={Math.min(currentTimeIndex, frameCount - 1)}
                  onChange={(e) => {
                    setIsAnimating(false);
                    dispatch(setCurrentArrhythmiaTimeIndex(parseInt(e.target.value, 10)));
                  }}
                />
                {shownInterventions.length > 0 && (
                  <div className="relative h-5 mb-2 text-xs" aria-label="Interventions on the time line">
                    {shownInterventions.map((iv, k) => {
                      const end = results.frameTimes[frameCount - 1] || 1;
                      const frame = Math.round(iv.time / results.saveInterval);
                      return (
                        <button
                          key={k}
                          className="absolute -translate-x-1/2 px-1 rounded bg-violet-100 text-violet-800 hover:bg-violet-200 whitespace-nowrap"
                          style={{ left: `${Math.min(100, (100 * iv.time) / end)}%` }}
                          title={describeIntervention(iv)}
                          onClick={() => {
                            setIsAnimating(false);
                            dispatch(setCurrentArrhythmiaTimeIndex(Math.min(frameCount - 1, frame)));
                          }}
                        >
                          {INTERVENTION_SYMBOL[iv.kind]} {iv.time}
                        </button>
                      );
                    })}
                  </div>
                )}
                <ArrhythmiaVisualization
                  results={results}
                  frameIndex={currentTimeIndex}
                  s1Location={shownRequest.s1Location}
                  s2Location={s2Shown}
                  showMarkers={showMarkers}
                  selectedCell={selectedCell}
                  onCellClick={(row, col) => setSelectedCell({ row, col })}
                  extraOutlines={plannedOutlines}
                  circles={allCircles}
                  onDrag={onDrag}
                  idleHint={toolHint}
                  onHoverCell={setHoverCell}
                />
                {ecg && (
                  <EcgPanel
                    idPrefix="arr"
                    ecg={ecg.trace}
                    electrode={ecg.e}
                    frameIndex={currentTimeIndex}
                    onSeek={(k) => {
                      setIsAnimating(false);
                      dispatch(setCurrentArrhythmiaTimeIndex(k));
                    }}
                    onHeight={(h) => dispatch(setArrhythmiaElectrode({ height: h }))}
                    tip={tissueMeasurementTooltips.pseudoEcg}
                  >
                    {results.reentryDetected && (
                      <p data-testid="ecg-period">
                        Dominant period of the trace from 200 ms after the first re-excitation:{' '}
                        {ecg.period !== null ? `${ecg.period.toFixed(0)} ms` : 'too little reentry to measure'}
                        {waveInfo?.cycle ? ` (reentry cycle length from the activations: ${waveInfo.cycle.median.toFixed(0)} ms)` : ''}.
                        {' '}A regular trace with one period is what a monomorphic ventricular tachycardia looks like.
                      </p>
                    )}
                  </EcgPanel>
                )}
              </div>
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
                  idleHint={tool === 'inspect' ? 'Press Run Simulation to see the tissue activity.' : `${toolHint} Then press Run Simulation.`}
                />
              </div>
            )}
          </div>

          {results && (
            <CellApCard results={results} selected={selectedCell} hover={hoverCell} running={running} tip={arrhythmiaResultTooltips.perBeatApd} />
          )}

          {results && shownRequest && (
            <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
              <h3 className="text-lg font-semibold mb-3">What happened</h3>
              <PreviousRunNotice running={running} />
              <div className={`space-y-3 text-sm ${previousRunClass(running)}`}>
                <div className={`p-3 rounded ${results.reentryDetected ? 'bg-fuchsia-50 border border-fuchsia-200' : 'bg-gray-50'}`}>
                  <TipLabel tip={arrhythmiaResultTooltips.reentryFlag} className="font-semibold text-gray-800">
                    Reentry: {results.reentryDetected ? 'detected' : 'not detected'}
                  </TipLabel>
                  <p className="text-gray-700">{reentrySummary(results, shownRequest.simulationDuration)}</p>
                </div>
                {shownInterventions.length > 0 && (
                  <div className="p-3 rounded bg-violet-50 border border-violet-200" data-testid="intervention-outcome">
                    <TipLabel tip={arrhythmiaParameterTooltips.interventions} className="font-semibold text-gray-800">
                      Interventions: {interventionVerdict(results, shownInterventions, shownRequest.simulationDuration)}
                    </TipLabel>
                    <ol className="list-decimal ml-5 text-gray-700">
                      {shownInterventions.map((iv, k) => <li key={k}>{describeIntervention(iv)}</li>)}
                    </ol>
                  </div>
                )}
                <div className={`p-3 rounded ${results.blockDetected ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50'}`}>
                  <TipLabel tip={arrhythmiaResultTooltips.blockFlag} className="font-semibold text-gray-800">
                    Unidirectional block: {results.blockDetected ? 'detected' : 'not detected'}
                  </TipLabel>
                  <p className="text-gray-700">{s2Summary(results)}</p>
                </div>
                {waveInfo && (
                  <div className="p-3 rounded bg-gray-50">
                    <TipLabel tip={arrhythmiaResultTooltips.wavelength} className="font-semibold text-gray-800">
                      Wavelength of the S1 wave (CV × APD): {waveInfo.wave.wavelength !== null ? `${waveInfo.wave.wavelength.toFixed(0)} cells` : '–'}
                    </TipLabel>
                    <p className="text-gray-700">
                      {waveInfo.wave.wavelength !== null && waveInfo.wave.cv !== null && waveInfo.wave.meanApd !== null
                        ? `${waveInfo.wave.cv.toFixed(3)} cells/ms × ${waveInfo.wave.meanApd.toFixed(1)} ms (mean APD of the S1 beat). The tissue is ${results.cols} cells wide.${shownRequest.fibrosisPattern === FibrosisPattern.ISTHMUS ? ' Here the CV is measured across the isthmus, so it includes the delay in the gap.' : ''}`
                        : 'Could not be measured: the S1 wave did not cross columns 20 to 80 before S2, or no cell completed its S1 beat.'}
                    </p>
                    {waveInfo.erp && (
                      <div className="mt-2 pt-2 border-t border-gray-200" data-testid="erp-wavelength">
                        <TipLabel tip={arrhythmiaResultTooltips.wavelengthErp} className="font-semibold text-gray-800">
                          Wavelength (CV × ERP): {waveInfo.erp.wavelength !== null ? `${waveInfo.erp.wavelength.toFixed(0)} cells` : '–'}
                        </TipLabel>
                        <p className="text-gray-700">
                          {waveInfo.erp.wavelength !== null && waveInfo.wave.cv !== null
                            ? `${waveInfo.wave.cv.toFixed(3)} cells/ms × ERP ${waveInfo.erp.erp} ms (one cell from rest, Cell tab protocol${waveInfo.erp.gradient ? `, τ_close ${waveInfo.erp.tauClose} ms, the middle of the gradient` : ''}).`
                            : waveInfo.erp.erp === null ? 'The ERP could not be measured for these parameters.' : 'Needs a conduction velocity.'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
                {waveInfo && waveInfo.passage && (
                  <div className={`p-3 rounded ${waveInfo.passage.centre !== null && waveInfo.passage.exit === null ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50'}`} data-testid="isthmus-passage">
                    <TipLabel tip={arrhythmiaResultTooltips.isthmusPassage} className="font-semibold text-gray-800">
                      Isthmus: {isthmusVerdict(waveInfo.passage)}
                    </TipLabel>
                    <p className="text-gray-700">
                      Narrowest point (row {waveInfo.passage.row}, column {waveInfo.passage.col}):{' '}
                      {waveInfo.passage.centre !== null ? `${waveInfo.passage.centre.toFixed(0)} ms` : 'not activated'}.
                      {' '}Exit, {ISTHMUS_EXIT_DISTANCE} cells further (column {waveInfo.passage.exitCol}):{' '}
                      {waveInfo.passage.exit !== null ? `${waveInfo.passage.exit.toFixed(0)} ms` : 'not activated'}.
                      {waveInfo.passage.entry !== null && waveInfo.passage.centre !== null &&
                        ` In: ${(waveInfo.passage.centre - waveInfo.passage.entry).toFixed(0)} ms for the ${ISTHMUS_EXIT_DISTANCE} cells before the narrowest point`}
                      {waveInfo.passage.centre !== null && waveInfo.passage.exit !== null
                        ? `; out: ${(waveInfo.passage.exit - waveInfo.passage.centre).toFixed(0)} ms for the ${ISTHMUS_EXIT_DISTANCE} cells after it.`
                        : waveInfo.passage.entry !== null && waveInfo.passage.centre !== null ? '.' : ''}
                    </p>
                  </div>
                )}
                {waveInfo && results.reentryDetected && (
                  <div className="p-3 rounded bg-fuchsia-50 border border-fuchsia-200">
                    <TipLabel tip={arrhythmiaResultTooltips.cycleLength} className="font-semibold text-gray-800">
                      Reentry cycle length: {waveInfo.cycle ? `${waveInfo.cycle.median.toFixed(0)} ms` : '–'}
                    </TipLabel>
                    <p className="text-gray-700">
                      {waveInfo.cycle
                        ? `Median interval between reentrant beats, over ${waveInfo.cycle.cells} re-excited cells.`
                        : 'No cell had two reentrant beats, so there is no interval to measure. Try a longer simulation.'}
                    </p>
                  </div>
                )}
                <div className="p-3 rounded bg-gray-50">
                  <TipLabel tip={arrhythmiaParameterTooltips.fibroticFraction} className="font-semibold text-gray-800">
                    Fibrotic fraction: {(results.fibroticFraction * 100).toFixed(1)} %
                  </TipLabel>
                  <p className="text-gray-700">
                    {shownRequest.fibrosisPattern === FibrosisPattern.NONE
                      ? 'No fibrosis in this run.'
                      : shownRequest.fibrosisPattern === FibrosisPattern.CIRCULAR
                        ? 'Share of cells inside the circular scar.'
                        : shownRequest.fibrosisPattern === FibrosisPattern.ISTHMUS
                          ? 'Share of cells inside the two scars.'
                          : `Target was ${(shownRequest.fibrosisDensity * 100).toFixed(0)} %; this is the share of cells actually made fibrotic.`}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <h3 className="text-lg font-semibold mb-4">Educational Content</h3>
            {educationalContent}
          </div>

          <div className="bg-white rounded-lg shadow-lg p-4 mb-6">
            <SelfAssessmentQuiz
              title="Test Your Knowledge: Arrhythmia Mechanisms"
              questions={arrhythmiaModuleQuizQuestions}
              className=""
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default ArrhythmiaModule;
