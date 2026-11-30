import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { MsParams, MsResults, DEFAULT_MS_PARAMS, MS_CELL_PRESETS } from '../../models/MitchellSchaefferModel';

interface CellState {
  params: MsParams;
  results: MsResults | null;
  simulationInProgress: boolean;
  selectedPreset: string;
  comparisonResults: MsResults | null;
  showComparison: boolean;
}

// Preset names (keys of MS_CELL_PRESETS)
export const CELL_PRESETS = {
  NORMAL: 'Normal Cell',
  SLOW_CONDUCTION: 'Slow Conduction',
  LONG_APD: 'Long APD',
  SHORT_APD: 'Short APD',
  REDUCED_EXCITABILITY: 'Reduced Excitability',
};

const initialState: CellState = {
  params: DEFAULT_MS_PARAMS,
  results: null,
  simulationInProgress: false,
  selectedPreset: CELL_PRESETS.NORMAL,
  comparisonResults: null,
  showComparison: false,
};

export const cellSlice = createSlice({
  name: 'cell',
  initialState,
  reducers: {
    updateParameters: (state, action: PayloadAction<Partial<MsParams>>) => {
      state.params = { ...state.params, ...action.payload };
    },

    setResults: (state, action: PayloadAction<MsResults>) => {
      state.results = action.payload;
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
    }
  }
});

export const {
  updateParameters,
  setResults,
  setSimulationStatus,
  applyPreset,
  toggleComparison,
  clearComparison,
  setComparisonResults
} = cellSlice.actions;

export default cellSlice.reducer;
