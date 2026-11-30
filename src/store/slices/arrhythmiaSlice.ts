import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { TissueParams, DEFAULT_TISSUE_PARAMS } from '../../models/TissueModel';
import { ArrhythmiaResults, ArrhythmiaSimulationParams, CircleRegion, Rect } from '../../models/ArrhythmiaModel';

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
  /** Seed of the fibrosis pattern generator (same seed + settings = same pattern). */
  fibrosisSeed: number;
  simulationDuration: number;
  results: ArrhythmiaResults | null;
  /** The request that produced `results` (stored with them, so the display never mixes runs and settings). */
  resultsRequest: ArrhythmiaSimulationParams | null;
  currentTimeIndex: number;
}

/** Default coupling interval: the middle of the measured vulnerable window (370-440 ms). */
export const DEFAULT_COUPLING_INTERVAL = 400;
export const DEFAULT_ARRHYTHMIA_DURATION = 1500;
/** Fibrosis seed of the presets (patchy fibrosis at 20 % with this seed reenters at CI 400 ms). */
export const DEFAULT_FIBROSIS_SEED = 12345;
/** S1 always starts at 1 ms. */
export const ARRHYTHMIA_S1_START = 1.0;
/** Frames are saved every 5 ms. */
export const ARRHYTHMIA_SAVE_INTERVAL = 5;
export const DEFAULT_SCAR: CircleRegion = { row: 50, col: 50, radius: 12 };
export const DEFAULT_ARRHYTHMIA_GRADIENT: ArrhythmiaGradientSettings = { enabled: false, left: 60, right: 100 };

/** Arrhythmia tab settings loaded from a share link (see utils/shareLink.ts). Results are kept. */
export interface ArrhythmiaSettingsPayload {
  selectedArrhythmiaType: ArrhythmiaType;
  cell: Partial<TissueParams>;
  s1s2Protocol: S1S2Protocol;
  fibrosisPattern: FibrosisPattern;
  fibrosisDensity: number;
  fibrosisSeed: number;
  scar: CircleRegion;
  repolarizationGradient: ArrhythmiaGradientSettings;
  simulationDuration: number;
}

export const initialS1S2Protocol: S1S2Protocol = {
  s1Amplitude: 1.0,
  s1Duration: 2.0,
  // Planar S1: full height along the left edge
  s1Location: { row: 0, col: 0, width: 5, height: DEFAULT_TISSUE_PARAMS.rows },
  s2Amplitude: 1.0,
  s2Duration: 2.0,
  s2Location: { row: 30, col: 60, width: 20, height: 40 },
  couplingInterval: DEFAULT_COUPLING_INTERVAL,
};

const initialState: ArrhythmiaState = {
  tissueParams: DEFAULT_TISSUE_PARAMS,
  // The initial type is NORMAL: S1 only (S2 amplitude 0)
  s1s2Protocol: { ...initialS1S2Protocol, s2Amplitude: 0.0 },
  selectedArrhythmiaType: ArrhythmiaType.NORMAL,
  fibrosisPattern: FibrosisPattern.NONE,
  fibrosisDensity: 0.0,
  scar: DEFAULT_SCAR,
  repolarizationGradient: DEFAULT_ARRHYTHMIA_GRADIENT,
  fibrosisSeed: DEFAULT_FIBROSIS_SEED,
  simulationDuration: DEFAULT_ARRHYTHMIA_DURATION,
  results: null,
  resultsRequest: null,
  currentTimeIndex: 0,
};

export type { ArrhythmiaState };

/**
 * The simulation request for the current settings. The Run button sends exactly this.
 * Without S2 (NORMAL type) only S1 is applied.
 */
export function buildArrhythmiaRequest(state: ArrhythmiaState): ArrhythmiaSimulationParams {
  const p = state.s1s2Protocol;
  const s2On = state.selectedArrhythmiaType !== ArrhythmiaType.NORMAL;
  const g = state.repolarizationGradient;
  return {
    ...state.tissueParams,
    s1Amplitude: p.s1Amplitude,
    s1Duration: p.s1Duration,
    s1StartTime: ARRHYTHMIA_S1_START,
    s1Location: p.s1Location,
    s2Amplitude: s2On ? p.s2Amplitude : 0.0,
    s2Duration: p.s2Duration,
    s2StartTime: ARRHYTHMIA_S1_START + p.couplingInterval,
    s2Location: p.s2Location,
    fibrosisPattern: state.fibrosisPattern,
    fibrosisDensity: state.fibrosisDensity,
    fibrosisSeed: state.fibrosisSeed,
    scar: state.scar,
    repolarizationGradient: g.enabled ? { left: g.left, right: g.right } : null,
    simulationDuration: state.simulationDuration,
    saveInterval: ARRHYTHMIA_SAVE_INTERVAL,
  };
}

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

    // Choosing a type loads its full default setup (cell model, protocol, fibrosis, duration)
    setArrhythmiaType: (state, action: PayloadAction<ArrhythmiaType>) => {
      state.selectedArrhythmiaType = action.payload;
      state.tissueParams = DEFAULT_TISSUE_PARAMS;
      state.simulationDuration = DEFAULT_ARRHYTHMIA_DURATION;
      state.repolarizationGradient = DEFAULT_ARRHYTHMIA_GRADIENT;
      state.scar = DEFAULT_SCAR;
      state.fibrosisSeed = DEFAULT_FIBROSIS_SEED;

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
      // A density-based pattern at 0 % would silently give no fibrosis (e.g. after the
      // Reentry preset). Start it at the Fibrosis Effects default instead.
      const densityBased = [FibrosisPattern.DIFFUSE, FibrosisPattern.COMPACT, FibrosisPattern.PATCHY];
      if (densityBased.includes(action.payload) && state.fibrosisDensity === 0) {
        state.fibrosisDensity = 0.2;
      }
    },

    setFibrosisDensity: (state, action: PayloadAction<number>) => {
      state.fibrosisDensity = Math.max(0, Math.min(1, action.payload));
    },

    setFibrosisSeed: (state, action: PayloadAction<number>) => {
      state.fibrosisSeed = Math.max(0, Math.floor(action.payload));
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

    /** Results and the request that produced them, always set together. */
    setArrhythmiaResults: (state, action: PayloadAction<{ results: ArrhythmiaResults; request: ArrhythmiaSimulationParams }>) => {
      state.results = action.payload.results;
      state.resultsRequest = action.payload.request;
      state.currentTimeIndex = 0;
    },

    setCurrentArrhythmiaTimeIndex: (state, action: PayloadAction<number>) => {
      state.currentTimeIndex = action.payload;
    },

    resetArrhythmiaState: (state) => {
      return { ...initialState, tissueParams: state.tissueParams };
    },

    /** Replace all settings at once (share link), without loading a type's defaults. */
    loadArrhythmiaSettings: (state, action: PayloadAction<ArrhythmiaSettingsPayload>) => {
      const p = action.payload;
      state.selectedArrhythmiaType = p.selectedArrhythmiaType;
      state.tissueParams = { ...DEFAULT_TISSUE_PARAMS, ...p.cell };
      state.s1s2Protocol = { ...p.s1s2Protocol, s1Location: { ...p.s1s2Protocol.s1Location }, s2Location: { ...p.s1s2Protocol.s2Location } };
      state.fibrosisPattern = p.fibrosisPattern;
      state.fibrosisDensity = p.fibrosisDensity;
      state.fibrosisSeed = p.fibrosisSeed;
      state.scar = { ...p.scar };
      state.repolarizationGradient = { ...p.repolarizationGradient };
      state.simulationDuration = p.simulationDuration;
    },
  },
});

export const {
  updateTissueParams,
  updateS1S2Protocol,
  setArrhythmiaType,
  setFibrosisPattern,
  setFibrosisDensity,
  setFibrosisSeed,
  setScar,
  setArrhythmiaGradient,
  setArrhythmiaDuration,
  setArrhythmiaResults,
  setCurrentArrhythmiaTimeIndex,
  resetArrhythmiaState,
  loadArrhythmiaSettings,
} = arrhythmiaSlice.actions;

export default arrhythmiaSlice.reducer;
