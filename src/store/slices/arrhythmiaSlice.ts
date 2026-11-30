import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { TissueParams, DEFAULT_TISSUE_PARAMS } from '../../models/TissueModel';
import { ArrhythmiaResults, CircleRegion, Rect } from '../../models/ArrhythmiaModel';

// S1-S2 protocol parameters (times in ms, locations in cells: top-left corner + size)
export interface S1S2Protocol {
  s1Amplitude: number;
  s1Duration: number;
  s1Location: Rect;
  s2Amplitude: number;
  s2Duration: number;
  s2Location: Rect;
  /** Time from S1 to S2 (ms). S1 starts at 1 ms, so S2 starts at 1 + couplingInterval. */
  couplingInterval: number;
  /** @deprecated not used by the simulation (single S1). Remove together with its slider. */
  s1Count: number;
  /** @deprecated duplicate of couplingInterval, not used by the simulation. Remove together with its slider. */
  s1s2Interval: number;
}

// Different types of arrhythmia mechanisms to demonstrate
export enum ArrhythmiaType {
  NORMAL = 'normal',
  REENTRY = 'reentry',
  FIBROSIS = 'fibrosis',
}

// Fibrosis pattern types
export enum FibrosisPattern {
  NONE = 'none',
  DIFFUSE = 'diffuse',
  COMPACT = 'compact',
  PATCHY = 'patchy',
  CIRCULAR = 'circular', // one solid circular scar (centre + radius)
}

/** tau_close varies linearly from the left to the right column. */
export interface ArrhythmiaGradientSettings {
  enabled: boolean;
  left: number;
  right: number;
}

interface ArrhythmiaState {
  tissueParams: TissueParams;
  s1s2Protocol: S1S2Protocol;
  selectedArrhythmiaType: ArrhythmiaType;
  fibrosisPattern: FibrosisPattern;
  /** Target fibrotic fraction (0-1) for diffuse/patchy/compact. The actual fraction is in results.fibroticFraction. */
  fibrosisDensity: number;
  /** Centre and radius of the circular scar. */
  scar: CircleRegion;
  repolarizationGradient: ArrhythmiaGradientSettings;
  simulationDuration: number;
  results: ArrhythmiaResults | null;
  simulationInProgress: boolean;
  currentTimeIndex: number;
  identifiedReentry: boolean;
  identifiedBlock: boolean;
}

/** Default coupling interval: the middle of the measured vulnerable window (370-440 ms). */
export const DEFAULT_COUPLING_INTERVAL = 400;
export const DEFAULT_ARRHYTHMIA_DURATION = 1500;

export const initialS1S2Protocol: S1S2Protocol = {
  s1Amplitude: 1.0,
  s1Duration: 2.0,
  // Planar S1: full height along the left edge
  s1Location: { row: 0, col: 0, width: 5, height: DEFAULT_TISSUE_PARAMS.rows },
  s2Amplitude: 1.0,
  s2Duration: 2.0,
  s2Location: { row: 30, col: 60, width: 20, height: 40 },
  couplingInterval: DEFAULT_COUPLING_INTERVAL,
  s1Count: 1,
  s1s2Interval: DEFAULT_COUPLING_INTERVAL,
};

const initialState: ArrhythmiaState = {
  tissueParams: DEFAULT_TISSUE_PARAMS,
  s1s2Protocol: initialS1S2Protocol,
  selectedArrhythmiaType: ArrhythmiaType.NORMAL,
  fibrosisPattern: FibrosisPattern.NONE,
  fibrosisDensity: 0.0,
  scar: { row: 50, col: 50, radius: 12 },
  repolarizationGradient: { enabled: false, left: 60, right: 100 },
  simulationDuration: DEFAULT_ARRHYTHMIA_DURATION,
  results: null,
  simulationInProgress: false,
  currentTimeIndex: 0,
  identifiedReentry: false,
  identifiedBlock: false,
};

export const arrhythmiaSlice = createSlice({
  name: 'arrhythmia',
  initialState,
  reducers: {
    updateTissueParams: (state, action: PayloadAction<Partial<TissueParams>>) => {
      state.tissueParams = { ...state.tissueParams, ...action.payload };
    },

    updateS1S2Protocol: (state, action: PayloadAction<Partial<S1S2Protocol>>) => {
      state.s1s2Protocol = { ...state.s1s2Protocol, ...action.payload };
    },

    setArrhythmiaType: (state, action: PayloadAction<ArrhythmiaType>) => {
      state.selectedArrhythmiaType = action.payload;
      state.simulationDuration = DEFAULT_ARRHYTHMIA_DURATION;
      state.repolarizationGradient = { ...state.repolarizationGradient, enabled: false };

      switch (action.payload) {
        case ArrhythmiaType.NORMAL:
          // Planar S1 only (S2 amplitude 0 disables S2)
          state.s1s2Protocol = { ...initialS1S2Protocol, s2Amplitude: 0.0 };
          state.fibrosisPattern = FibrosisPattern.NONE;
          state.fibrosisDensity = 0.0;
          break;

        case ArrhythmiaType.REENTRY:
          // S2 in the vulnerable window: unidirectional block, then figure-of-eight reentry
          state.s1s2Protocol = { ...initialS1S2Protocol };
          state.fibrosisPattern = FibrosisPattern.NONE;
          state.fibrosisDensity = 0.0;
          break;

        case ArrhythmiaType.FIBROSIS:
          // Same S1-S2 protocol with patchy fibrosis (20% of cells non-conducting)
          state.s1s2Protocol = { ...initialS1S2Protocol };
          state.fibrosisPattern = FibrosisPattern.PATCHY;
          state.fibrosisDensity = 0.2;
          break;
      }
    },

    setFibrosisPattern: (state, action: PayloadAction<FibrosisPattern>) => {
      state.fibrosisPattern = action.payload;
    },

    setFibrosisDensity: (state, action: PayloadAction<number>) => {
      state.fibrosisDensity = Math.max(0, Math.min(1, action.payload));
    },

    setScar: (state, action: PayloadAction<Partial<CircleRegion>>) => {
      state.scar = { ...state.scar, ...action.payload };
    },

    setArrhythmiaGradient: (state, action: PayloadAction<Partial<ArrhythmiaGradientSettings>>) => {
      state.repolarizationGradient = { ...state.repolarizationGradient, ...action.payload };
    },

    setArrhythmiaDuration: (state, action: PayloadAction<number>) => {
      state.simulationDuration = action.payload;
    },

    setArrhythmiaResults: (state, action: PayloadAction<ArrhythmiaResults>) => {
      state.results = action.payload;
      state.currentTimeIndex = 0;
    },

    setArrhythmiaSimulationStatus: (state, action: PayloadAction<boolean>) => {
      state.simulationInProgress = action.payload;
    },

    setCurrentArrhythmiaTimeIndex: (state, action: PayloadAction<number>) => {
      state.currentTimeIndex = action.payload;
    },

    identifyReentry: (state, action: PayloadAction<boolean>) => {
      state.identifiedReentry = action.payload;
    },

    identifyBlock: (state, action: PayloadAction<boolean>) => {
      state.identifiedBlock = action.payload;
    },

    resetArrhythmiaState: (state) => {
      return { ...initialState, tissueParams: state.tissueParams };
    },
  },
});

export const {
  updateTissueParams,
  updateS1S2Protocol,
  setArrhythmiaType,
  setFibrosisPattern,
  setFibrosisDensity,
  setScar,
  setArrhythmiaGradient,
  setArrhythmiaDuration,
  setArrhythmiaResults,
  setArrhythmiaSimulationStatus,
  setCurrentArrhythmiaTimeIndex,
  identifyReentry,
  identifyBlock,
  resetArrhythmiaState,
} = arrhythmiaSlice.actions;

export default arrhythmiaSlice.reducer;
