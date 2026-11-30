# Advanced mode for MSB1007 (plan, no code yet)

Date: 2026-11-30. Status: proposal.

## Goal

The app now serves the bachelor skills class (MSB1004, 3 Dec 2026). The master course MSB1007
(January 2027) needs more: measure restitution, intervene in a running arrhythmia, and link
tissue activity to an ECG. We keep one app with two modes:

- **Basic** (default): what MSB1004 uses today. Nothing changes for them.
- **Advanced**: a toggle in the header ("Advanced tools"). It shows extra panels in the existing
  tabs. The choice is remembered per browser and can be set by a share link (`adv: true`).

Rules for every candidate below:

- Basic mode looks and behaves exactly as now. Advanced panels are separate components that are
  not rendered in basic mode.
- Units stay ms, normalized voltage and grid cells. The same activation (v up through 0.5) and
  APD (to v down through 0.1) definitions.
- Each new measurement gets a shared helper in `src/models/` with unit tests, like
  `wavelength.ts`.
- New settings go into the share link (version stays 1; new fields are optional, so old links keep
  working).

## Candidates

### 1. Restitution tool (Cell tab)

- **Teaching purpose.** APD depends on the preceding diastolic interval (DI). Where the APD
  restitution curve is steeper than 1, small changes in DI grow from beat to beat (alternans,
  wave break). Students build the curve themselves instead of reading it.
- **UI.** An "APD restitution" panel under the action potential plot. Inputs: S1 settings (from
  the tab), S2 range (start, end, step; default 150 to 500 ms in 10 ms steps), and "Run sweep".
  Output: a plot of S2 APD against DI (DI = S2 activation minus the end of the S1 action
  potential), points for each S2 time, S2 times that did not capture marked on the axis, and the
  point where the slope is 1 marked with a dashed tangent. A table below the plot, and "Download
  CSV".
- **Engine.** None for the model. A sweep helper `restitutionSweep(params, s1, s2Times)` that calls
  `runCellRequest` per S2 time, uses `classifyCellBeats`, and returns `{s2Time, di, apd,
  captured}`. Slope by finite differences on the captured points, smoothed over 3 points;
  report the DI where it crosses 1 (linear interpolation), or "slope stays below 1".
  Runs in the cell worker (about 40 single-cell runs; well under a second).
- **Effort.** S (1-2 days).
- **Risks.** Near the refractory period the S2 response is graded, and the stimulus-response rule
  (APD under half the S1 APD) cuts the curve off at a fixed point. Show those points in grey
  rather than hiding them. The slope-1 point is sensitive to the step size; use 5 ms near the
  steep part.
- **Tests.** The curve rises with DI for all presets; Long APD lies above Normal; the first
  captured S2 matches the effective refractory period in the answer key (Normal about 200 ms
  coupling); the slope-1 DI is stable within 10 ms between 5 and 10 ms steps.

### 2. Interventions during a run (Arrhythmia tab)

- **Teaching purpose.** Students start a reentry and then try to stop it: with a "drug" that
  lengthens the APD (and so the wavelength) or with a shock. This connects the wavelength idea
  to therapy (class III drugs, defibrillation, ablation-like block).
- **UI.** An "Interventions" panel with up to three events, each with a time (ms) and a type:
  - *Change τ_close*: new value, everywhere or in a rectangle or disc.
  - *Shock*: amplitude and duration, applied to all cells or a chosen fraction (for example a
    large rectangle), to show that a partial shock can fail.
  Events appear as markers on the time slider. The "What happened" panel adds "Reentry stopped at
  … ms" or "still going".
- **Engine.** The solver already keeps a per-cell `invTauClose` array and takes a list of
  stimulus regions. A shock is a `StimulusRegion` with many cells: no solver change. A τ_close
  change needs a list of `{time, cells, tauClose}` events that rewrite `invTauClose` at the right
  step (and on the SIMD path the same array is used, so no kernel change). The reentry analysis
  needs to know the shock time, so that activations caused by the shock count as stimulated
  (add the shock to `stimuli`, which the stimulus-response rule already reads).
- **Effort.** M (3-5 days, including the "reentry stopped" readout).
- **Risks.** "Reentry stopped" must not be confused with the end of the run: report the last
  reentrant activation time. A shock in the stimulus-response window may create short graded
  responses; the existing rule handles those. Students may expect real drug names; keep the
  label "change τ_close" and say in the text that it is an analogy.
- **Tests.** τ_close raised to 150 at 600 ms everywhere stops the default reentry within two
  cycles; a full shock at 700 ms stops it; a shock covering only the left half does not (or
  report what the model does and test that); events at time 0 behave like the static setting.

### 3. Pseudo-ECG (Tissue and Arrhythmia tabs)

- **Teaching purpose.** Link the activation and repolarization maps to a signal clinicians know.
  Planar wave: a QRS-like deflection and a T wave. Reentry: a sine-like monomorphic signal
  (as in ventricular tachycardia) whose period is the cycle length.
- **UI.** A trace under the tissue map, with a vertical line at the current frame time. One or two
  electrode positions, shown as a marker that can be dragged outside or on the edge of the grid.
- **Engine.** Post-processing only, from the saved frames (every 5 ms):
  `φ(x0) = Σ_cells ∇v · ∇(1/r)`, with r the distance from the cell to the electrode at a small
  height above the sheet (for example 10 cells), using central differences for ∇v. This is the
  usual unipolar far-field formula up to a constant; we show it without units ("arbitrary
  units"). 5 ms sampling is coarse for a QRS; if needed, save a coarser voltage field every 1 ms
  only for the ECG (40 kB per frame is too much at 1 ms for long runs, but the sum can be computed
  inside the solver loop every 1 ms for one or two electrodes at low cost).
- **Effort.** M (3-4 days with in-loop sampling; 1-2 days post-hoc only).
- **Risks.** Students may read it as a 12-lead ECG. Label it "pseudo-ECG (one unipolar electrode,
  arbitrary units)". Sign conventions differ between textbooks; pick one and state it.
- **Tests.** A planar wave moving towards the electrode gives a positive deflection; the signal is
  flat before S1 and after full repolarization; for the default reentry the dominant period
  equals the measured cycle length within 10 %.

### 4. Prediction prompts and lab log

- **Teaching purpose.** Predict, then test. Writing a prediction before pressing Run makes the
  result stick, and a log helps pairs write their report.
- **UI.** A small "Your prediction" text box above the Run button. On Run, the prediction, the tab,
  a summary of the settings (the share link) and the key results (APD, CV, wavelength, reentry
  yes/no, cycle length) are added to a "Lab log" side panel. "Export log" downloads a Markdown or
  CSV file. "Clear log" asks for confirmation.
- **Engine.** None. The log lives in `localStorage` (per browser; nothing leaves the computer).
- **Effort.** S (1-2 days).
- **Risks.** `localStorage` can be cleared or blocked; say on the panel that the log stays in this
  browser and to export it before closing. Do not collect names.
- **Tests.** An entry is added per run with the right tab and results; export contains the share
  link; the app works when `localStorage` throws.

### 5. Other options (short)

- **Anisotropy.** Different D along and across fibres (two coefficients, fibres along the x axis).
  Teaches why CV and wavelength depend on direction. Engine change in the Laplacian and the SIMD
  kernel; texts that now say "isotropic" must change. Effort M. Worth it, but after 1-4.
- **1D cable for CV restitution.** A one-row strip paced at a decreasing S1-S1 interval, plotting CV
  against DI. Cheap (runs on a 1 x 200 grid). Effort S-M. Pairs well with the restitution tool.
- **Larger grid (e.g. 200 x 200).** Lets Long APD reentry fit (its wavelength is close to the
  100-cell width). Costs 4 times the time and memory; frames would need to be saved less often.
  Effort S for the setting, M to keep memory under control.
- **Pacing train (several S1 beats).** Needed for steady-state restitution and alternans. Effort S
  (the stimulus list already supports it).

## Recommended order

1. Restitution tool (S) and prediction prompts with the lab log (S). Both are independent of the
   tissue engine and low risk.
2. Interventions: τ_close change and shock (M). The strongest link to the wavelength idea taught
   in MSB1004.
3. Pseudo-ECG, post-hoc version first (M).
4. Later: 1D cable for CV restitution, pacing train, anisotropy, larger grid.

What fits before mid-January 2027 (about 5 working weeks with the holidays): items 1 to 3, plus the
Advanced toggle itself (S). Anisotropy and a larger grid should wait until after MSB1007, because
they touch the solver and many texts. Plan one week of testing with a teacher before the course.
