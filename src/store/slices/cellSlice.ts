import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { MsParams, MsResults, DEFAULT_MS_PARAMS, MS_CELL_PRESETS, CellSimulationRequest } from '../../models/MitchellSchaefferModel';

/** Stimulus settings of the Cell tab (times in ms, amplitude in normalized voltage per ms). */
export interface CellStimulusSettings {
  amplitude: number;
  duration: number;
  startTime: number;
  /** Simulated time (ms). */
  timeSpan: number;
  s2Enabled: boolean;
  s2Amplitude: number;
  s2Duration: number;
  s2StartTime: number;
}

export const DEFAULT_CELL_STIMULUS: CellStimulusSettings = {
  amplitude: 1.0,
  duration: 1.0,
  startTime: 5.0,
  timeSpan: 500,
  s2Enabled: false,
  s2Amplitude: 1.0,
  s2Duration: 1.0,
  s2StartTime: 250.0,
};

interface CellState {
  params: MsParams;
  stimulus: CellStimulusSettings;
  results: MsResults | null;
  /** The request that produced `results` (stored with them, so the display never mixes runs and settings). */
  resultsRequest: CellSimulationRequest | null;
  simulationInProgress: boolean;
  selectedPreset: string;
  comparisonResults: MsResults | null;
  showComparison: boolean;
}

// Preset names (keys of MS_CELL_PRESETS)
export const CELL_PRESETS = {
  NORMAL: 'Normal Cell',
  LONG_APD: 'Long APD',
  SHORT_APD: 'Short APD',
  REDUCED_EXCITABILITY: 'Reduced Excitability',
};

const initialState: CellState = {
  params: DEFAULT_MS_PARAMS,
  stimulus: DEFAULT_CELL_STIMULUS,
  results: null,
  resultsRequest: null,
  simulationInProgress: false,
  selectedPreset: CELL_PRESETS.NORMAL,
  comparisonResults: null,
  showComparison: false,
};

export type { CellState };

/** The simulation request for the current Cell tab settings. The Run button sends exactly this. */
export function buildCellRequest(state: CellState): CellSimulationRequest {
  const st = state.stimulus;
  return {
    params: { ...state.params },
    timeSpan: st.timeSpan,
    initialV: 0,
    initialH: 1,
    stimulusFn: {
      amplitude: st.amplitude,
      duration: st.duration,
      start: st.startTime,
      s2Enabled: st.s2Enabled,
      s2Amplitude: st.s2Amplitude,
      s2Duration: st.s2Duration,
      s2Start: st.s2StartTime,
    },
  };
}

export const cellSlice = createSlice({
  name: 'cell',
  initialState,
  reducers: {
    updateParameters: (state, action: PayloadAction<Partial<MsParams>>) => {
      state.params = { ...state.params, ...action.payload };
    },

    updateCellStimulus: (state, action: PayloadAction<Partial<CellStimulusSettings>>) => {
      state.stimulus = { ...state.stimulus, ...action.payload };
    },

    /** Results and the request that produced them, always set together. */
    setResults: (state, action: PayloadAction<{ results: MsResults; request: CellSimulationRequest }>) => {
      state.results = action.payload.results;
      state.resultsRequest = action.payload.request;
    },

    setSimulationStatus: (state, action: PayloadAction<boolean>) => {
      state.simulationInProgress = action.payload;
    },

    applyPreset: (state, action: PayloadAction<string>) => {
      state.selectedPreset = action.payload;
      const preset = MS_CELL_PRESETS[action.payload] ?? MS_CELL_PRESETS[CELL_PRESETS.NORMAL];
      state.params = { ...preset, dt: state.params.dt };
    },

    toggleComparison: (state) => {
      state.showComparison = !state.showComparison;

      // When enabling comparison, keep the current results as the comparison trace
      if (state.showComparison && state.results && !state.comparisonResults) {
        state.comparisonResults = state.results;
      }
    },

    clearComparison: (state) => {
      state.comparisonResults = null;
      state.showComparison = false;
    },

    setComparisonResults: (state, action: PayloadAction<MsResults>) => {
      state.comparisonResults = action.payload;
    },

    /** Replace the model parameters and stimulus at once (share link). */
    loadCellSettings: (state, action: PayloadAction<{ params: Partial<MsParams>; stimulus: CellStimulusSettings }>) => {
      state.params = { ...state.params, ...action.payload.params };
      state.stimulus = { ...action.payload.stimulus };
    }
  }
});

export const {
  updateParameters,
  updateCellStimulus,
  setResults,
  setSimulationStatus,
  applyPreset,
  toggleComparison,
  clearComparison,
  setComparisonResults,
  loadCellSettings
} = cellSlice.actions;

export default cellSlice.reducer;
