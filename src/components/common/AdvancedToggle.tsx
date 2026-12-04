import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from '../../store';
import { setAdvanced } from '../../store/slices/uiSlice';

/**
 * The header switch for Advanced mode: extra tools for the master course (restitution,
 * pacing, more of the model). Off by default; remembered in this browser.
 */
const AdvancedToggle: React.FC = () => {
  const dispatch = useDispatch();
  const advanced = useSelector((state: RootState) => state.ui.advanced);
  return (
    <label
      className="flex items-center gap-2 text-sm cursor-pointer select-none"
      title="Advanced mode adds tools for a master-level course: a pacing train and restitution curves, and more of the maths behind the model."
    >
      <span>Advanced</span>
      <button
        type="button"
        role="switch"
        aria-checked={advanced}
        aria-label="Advanced mode"
        onClick={() => dispatch(setAdvanced(!advanced))}
        className={`relative inline-flex h-6 w-11 items-center rounded-full border border-white/70 transition-colors ${
          advanced ? 'bg-white' : 'bg-blue-800'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full transition-transform ${
            advanced ? 'translate-x-6 bg-primary' : 'translate-x-1 bg-white'
          }`}
        />
      </button>
    </label>
  );
};

export default AdvancedToggle;
