import { configureStore } from '@reduxjs/toolkit';
import cellReducer from './slices/cellSlice';
import tissueReducer from './slices/tissueSlice';
import arrhythmiaReducer from './slices/arrhythmiaSlice';

export const store = configureStore({
  reducer: {
    cell: cellReducer,
    tissue: tissueReducer,
    arrhythmia: arrhythmiaReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      // Simulation results hold large typed arrays (frames, beat lists). The dev-only
      // immutability and serializability checks would walk every element on each action.
      serializableCheck: false,
      immutableCheck: false,
    }),
  devTools: process.env.NODE_ENV !== 'production' && {
    // Keep Redux DevTools from serializing the frame buffers
    stateSanitizer: (state: any) => ({
      ...state,
      tissue: state.tissue && { ...state.tissue, results: state.tissue.results ? '<<tissue results>>' : null, currentData: state.tissue.currentData ? '<<frame>>' : null },
      arrhythmia: state.arrhythmia && { ...state.arrhythmia, results: state.arrhythmia.results ? '<<arrhythmia results>>' : null },
    }),
    actionSanitizer: (action: any) =>
      action && action.payload && typeof action.payload === 'object' && action.payload.results && 'frames' in action.payload.results
        ? { ...action, payload: { ...action.payload, results: '<<results>>' } }
        : action,
  },
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
