import React from 'react';

/**
 * While a new simulation runs, the results on screen still belong to the previous
 * run. This banner says so; wrap the result cards in `previousRunClass(running)`
 * to fade them as well.
 */
const PreviousRunNotice: React.FC<{ running: boolean }> = ({ running }) =>
  running ? (
    <div className="mb-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
      Previous run. A new simulation is running; these results will be replaced when it finishes.
    </div>
  ) : null;

/** Extra classes that fade a result card while a new run is in progress. */
export function previousRunClass(running: boolean): string {
  return running ? 'opacity-60' : '';
}

export default PreviousRunNotice;
