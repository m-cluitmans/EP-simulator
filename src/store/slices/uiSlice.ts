import { createSlice, PayloadAction } from '@reduxjs/toolkit';

/**
 * App-wide view settings. `advanced` shows the extra tools for the master course
 * (MSB1007). Basic mode (the default) is exactly the app the bachelor class uses.
 */
export interface UiState {
  advanced: boolean;
}

export const ADVANCED_STORAGE_KEY = 'epsim.advanced';

/** The remembered choice of this browser; false when storage is blocked or empty. */
export function readStoredAdvanced(): boolean {
  try {
    return window.localStorage.getItem(ADVANCED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function storeAdvanced(on: boolean): void {
  try {
    window.localStorage.setItem(ADVANCED_STORAGE_KEY, on ? '1' : '0');
  } catch {
    // Private window or blocked storage: the choice lasts until the page is closed
  }
}

const initialState: UiState = { advanced: readStoredAdvanced() };

export const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setAdvanced: (state, action: PayloadAction<boolean>) => {
      state.advanced = action.payload;
    },
  },
});

export const { setAdvanced } = uiSlice.actions;
export default uiSlice.reducer;
