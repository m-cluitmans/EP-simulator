import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  TissueParams,
  TissueFrame,
  TissueSimulationResults,
  TissueSimulationRequest,
  DEFAULT_TISSUE_PARAMS,
  DEFAULT_STIMULUS_WIDTH,
  DEFAULT_TISSUE_DURATION,
  DEFAULT_S2_SIZE
} from '../../models/TissueModel';
import { DEFAULT_ELECTRODE, Electrode } from '../../models/pseudoEcg';

// Type for visualization mode selection
export enum VisualizationMode {
  VOLTAGE = 'voltage',
  ACTIVATION_TIMES = 'activationTimes',
  ACTION_POTENTIAL_DURATION = 'apd',
}

/** Stimulus settings of the Tissue tab (times in ms). */
export interface TissueStimulusSettings {
  protocol: 'planar' | 's1s2';
  s1Amplitude: number;
  s1Duration: number;
  s1StartTime: number;
  s2Amplitude: number;
  s2Duration: number;
  s2StartTime: number;
  /** Centre of the square S2 region. */
  s2Row: number;
  s2Col: number;
  /** Side length of the square S2 region (cells). */
  s2Size: number;
}

/** Circular non-conducting obstacle: centre and radius in cells. */
export interface ObstacleSettings {
  row: number;
  col: number;
  radius: number;
}

/** tau_close varies linearly from the left to the right column. */
export interface RepolarizationGradientSettings {
  enabled: boolean;
  left: number;
  right: number;
}

interface TissueState {
  params: TissueParams;
  currentData: TissueFrame | null;
  results: TissueSimulationResults | null;
  /** The request that produced `results` (stored with them, so the display never mixes runs and settings). */
  resultsRequest: TissueSimulationRequest | null;
  simulationInProgress: boolean;
  currentTimeIndex: number;
  visualizationMode: VisualizationMode;
  simulationDuration: number;
  stimulus: TissueStimulusSettings;
  conductionObstacle: boolean;
  obstacle: ObstacleSettings;
  repolarizationGradient: RepolarizationGradientSettings;
  /** Pseudo-ECG electrode (Advanced mode; display only, not part of the simulation). */
  electrode: Electrode;
}

export const DEFAULT_TISSUE_STIMULUS: TissueStimulusSettings = {
  protocol: 'planar',
  s1Amplitude: 1.0,
  s1Duration: 1.0,
  s1StartTime: 1.0,
  s2Amplitude: 1.0,
  s2Duration: 1.0,
  s2StartTime: 450.0,
  s2Row: 50,
  s2Col: 75,
  s2Size: DEFAULT_S2_SIZE,
};

export const DEFAULT_OBSTACLE: ObstacleSettings = { row: 50, col: 50, radius: 10 };
export const DEFAULT_TISSUE_GRADIENT: RepolarizationGradientSettings = { enabled: false, left: 60, right: 100 };
/** Largest S2 square (side, cells) the Tissue tab allows. */
export const MAX_TISSUE_S2_SIZE = 30;

/** Tissue tab settings loaded from a share link (see utils/shareLink.ts). Results are kept. */
export interface TissueSettingsPayload {
  params: Partial<TissueParams>;
  simulationDuration: number;
  stimulus: TissueStimulusSettings;
  conductionObstacle: boolean;
  obstacle: ObstacleSettings;
  repolarizationGradient: RepolarizationGradientSettings;
  electrode: Electrode;
}

const initialState: TissueState = {
  params: DEFAULT_TISSUE_PARAMS,
  currentData: null,
  results: null,
  resultsRequest: null,
  simulationInProgress: false,
  currentTimeIndex: 0,
  visualizationMode: VisualizationMode.VOLTAGE,
  simulationDuration: DEFAULT_TISSUE_DURATION,
  stimulus: DEFAULT_TISSUE_STIMULUS,
  conductionObstacle: false,
  obstacle: DEFAULT_OBSTACLE,
  repolarizationGradient: DEFAULT_TISSUE_GRADIENT,
  electrode: DEFAULT_ELECTRODE,
};

export type { TissueState };

/** The simulation request for the current Tissue tab settings. The Run button sends exactly this. */
export function buildTissueRequest(state: TissueState): TissueSimulationRequest {
  const st = state.stimulus;
  const g = state.repolarizationGradient;
  return {
    params: { ...state.params },
    duration: state.simulationDuration,
    stimulusType: st.protocol,
    stimulusParams: {
      // planar wave (S1 only)
      startTime: st.s1StartTime,
      duration: st.s1Duration,
      amplitude: st.s1Amplitude,
      width: DEFAULT_STIMULUS_WIDTH,
      // S1-S2
      s1StartTime: st.s1StartTime,
      s1Duration: st.s1Duration,
      s1Amplitude: st.s1Amplitude,
      s2StartTime: st.s2StartTime,
      s2Duration: st.s2Duration,
      s2Amplitude: st.s2Amplitude,
      s2Row: st.s2Row,
      s2Col: st.s2Col,
      s2Size: st.s2Size,
    },
    hasObstacle: state.conductionObstacle,
    obstacleCenter: { row: state.obstacle.row, col: state.obstacle.col },
    obstacleRadius: state.obstacle.radius,
    hasRepolarizationGradient: g.enabled,
    tauCloseValues: { left: g.left, right: g.right },
  };
}

export const tissueSlice = createSlice({
  name: 'tissue',
  initialState,
  reducers: {
    updateTissueParameters: (state, action: PayloadAction<Partial<TissueParams>>) => {
      state.params = { ...state.params, ...action.payload };
    },

    setCurrentData: (state, action: PayloadAction<TissueFrame>) => {
      state.currentData = action.payload;
    },

    /** Results and the request that produced them, always set together. */
    setTissueResults: (state, action: PayloadAction<{ results: TissueSimulationResults; request: TissueSimulationRequest }>) => {
      const { results, request } = action.payload;
      state.results = results;
      state.resultsRequest = request;
      state.currentTimeIndex = 0;
      state.currentData = results.snapshots && results.snapshots.length > 0 ? results.snapshots[0] : null;
    },

    setTissueSimulationStatus: (state, action: PayloadAction<boolean>) => {
      state.simulationInProgress = action.payload;
    },

    setCurrentTimeIndex: (state, action: PayloadAction<number>) => {
      state.currentTimeIndex = action.payload;
      if (state.results?.snapshots && action.payload < state.results.snapshots.length) {
        state.currentData = state.results.snapshots[action.payload];
      }
    },

    setVisualizationMode: (state, action: PayloadAction<VisualizationMode>) => {
      state.visualizationMode = action.payload;
    },

    setTissueSimulationDuration: (state, action: PayloadAction<number>) => {
      state.simulationDuration = action.payload;
    },

    updateTissueStimulus: (state, action: PayloadAction<Partial<TissueStimulusSettings>>) => {
      state.stimulus = { ...state.stimulus, ...action.payload };
    },

    toggleConductionObstacle: (state) => {
      state.conductionObstacle = !state.conductionObstacle;
    },

    setObstacle: (state, action: PayloadAction<Partial<ObstacleSettings>>) => {
      state.obstacle = { ...state.obstacle, ...action.payload };
    },

    toggleRepolarizationGradient: (state) => {
      state.repolarizationGradient.enabled = !state.repolarizationGradient.enabled;
    },

    setRepolarizationGradient: (state, action: PayloadAction<Partial<RepolarizationGradientSettings>>) => {
      state.repolarizationGradient = { ...state.repolarizationGradient, ...action.payload };
    },

    setTissueElectrode: (state, action: PayloadAction<Partial<Electrode>>) => {
      state.electrode = { ...state.electrode, ...action.payload };
    },

    resetTissueState: () => initialState,

    /** Replace all settings at once (share link). */
    loadTissueSettings: (state, action: PayloadAction<TissueSettingsPayload>) => {
      const p = action.payload;
      state.params = { ...state.params, ...p.params };
      state.simulationDuration = p.simulationDuration;
      state.stimulus = { ...p.stimulus };
      state.conductionObstacle = p.conductionObstacle;
      state.obstacle = { ...p.obstacle };
      state.repolarizationGradient = { ...p.repolarizationGradient };
      state.electrode = { ...(p.electrode ?? DEFAULT_ELECTRODE) };
    },
  },
});

export const {
  updateTissueParameters,
  setCurrentData,
  setTissueResults,
  setTissueSimulationStatus,
  setCurrentTimeIndex,
  setVisualizationMode,
  setTissueSimulationDuration,
  updateTissueStimulus,
  toggleConductionObstacle,
  setObstacle,
  toggleRepolarizationGradient,
  setRepolarizationGradient,
  setTissueElectrode,
  resetTissueState,
  loadTissueSettings,
} = tissueSlice.actions;

export default tissueSlice.reducer;
