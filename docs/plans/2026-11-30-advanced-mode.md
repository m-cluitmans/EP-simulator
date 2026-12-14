# Advanced mode for MSB1007

Date: 2026-11-30, rewritten 2026-12-03. Status: **committed** (scope agreed 3 Dec 2026). No code yet.

## Why

The app served the MSB1004 skills class on 3 Dec 2026 (bachelor, 3 hours, predict–run–explain).
MSB1007 (MSc elective, Jan–Mar 2027) uses it in two roles:

- a **concept tool in the lectures**, where the course's maths spine needs intuition before code;
- a **warm-up tutorial** (about 2 hours) before the first OpenCARP tutorial.

It is not used in the assignments: OpenCARP stays the hands-on and assessment tool (see *Bridge to
OpenCARP* below). The course's maths spine:

membrane equation → HH → Markov + fitting → restitution, alternans → cable → monodomain → CV,
wavelength, source–sink → S1–S2, reentry, scar → whole heart (ECG) → population

The EPC asks that students show their own understanding in order to pass, so the app's job in
MSB1007 is maths that students predict on paper and then check, not more looking.

## Learning goals for the app in MSB1007

| # | After the tutorial or lecture demo, students can… | Spine, course ILO | vs MSB1004 |
|---|---|---|---|
| 1 | derive the threshold (≈ τ_in/τ_out), the fold (h = 4τ_in/τ_out) and an APD estimate (τ_close·ln(τ_out/4τ_in)) from the equations, and say what a two-variable model keeps and leaves out compared with HH and ten Tusscher | membrane eq., HH · ILO 3 | deeper |
| 2 | explain the gate h as the simplest Markov model (two states, rates switched by voltage) and how HH gates and multi-state channel models extend it | Markov · ILO 4 (rewritten) | new |
| 3 | measure an APD restitution curve with pre-pacing and S1–S2, relate its shape to the recovery of h (τ_open), and predict alternans and 2:1 block from its slope | restitution · ILO 1, 3 | new |
| 4 | say which parameters each measurement constrains (APD, threshold, restitution, CV), and fit 2–3 parameters to a restitution curve | fitting · ILO 5 (rewritten) | new |
| 5 | derive CV ∝ √D, explain source–sink (a too-small S2, block at an isthmus exit), and compute the wavelength with the ERP as well as the APD | cable, monodomain · new tissue ILO | same concept, more maths |
| 6 | induce reentry, find the vulnerable window, and predict how a "mutation" (a parameter change) moves it | S1–S2, reentry · ILO 1, 7 | same level, faster, then predicted |
| 7 | predict and test whether lengthening refractoriness, slowing conduction or a shock stops a reentry, and explain why a partial shock may fail | therapy · ILO 2 | new |
| 8 | read a pseudo-ECG: QRS and T, T-wave polarity from the repolarization gradient, QT for Long and Short APD, VT during reentry | whole heart, ECG · ILO 2, 7 | new |

Goals 1, 5 and 6 are MSB1004 concepts that come back. They mostly need more time and maths in the
warm-up tutorial, not new features.

## Rules

- **Basic mode stays exactly as MSB1004 uses it.** Advanced panels are separate components that are
  not rendered in basic mode. A test renders each tab in basic mode and checks that no advanced
  control is present; the MSB1004 deck links (share links without `adv`) open in basic mode.
- **The Advanced switch is visible in the header**, off by default (decided 3 Dec). The choice is
  remembered per browser (`localStorage`, wrapped in try/catch) and can be set by a share link
  (`adv: true`, optional field, link version stays 1 so old links keep working).
- Units stay ms, normalized voltage and grid cells. The same activation (v up through 0.5) and APD
  (v down through 0.1) definitions. The capture rule (APD ≥ ½ of the first APD) stays and is shown
  as a convention where it matters.
- Each new measurement gets a shared helper in `src/models/` with unit tests, like `wavelength.ts`
  and `msAnalysis.ts`.
- Every number used in a handout, slide or answer key is measured in the browser before it is used.
- Work on a branch with tests and a production build; deploy only after an explicit go
  (`build-next` → swap, keep `build-prev`).

## Work, in the order the course needs it

Week numbers refer to the draft MSB1007 week plan (week 1 cell, week 3 tissue theory lecture).

### 0. Advanced toggle (week 1) · ½ day

Header switch "Advanced", Redux flag `advanced`, share-link field `adv`, the basic-mode test above.
The About text gets one paragraph on what Advanced adds.

### 1. Model tab, advanced sections (week 1) · 1 day · goals 1, 2, 4

Shown under the existing sections when Advanced is on:

- **h as a two-state channel.** State diagram C ⇄ O with rates 1/τ_open (when v < v_gate) and
  1/τ_close (when v ≥ v_gate); the ODE written as the master equation of that diagram; then the HH
  gate (voltage-dependent α, β) and a multi-state Markov channel as the next steps. One sentence on
  how a patient-state Markov model (population lecture) differs: discrete time, states of a
  patient, not of a channel.
- **MS against HH.** The membrane equation C_m dV/dt = −ΣI, scaled; J_in ↔ I_Na (with h as its
  inactivation), J_out ↔ the repolarizing K⁺ currents, what is lost (Ca²⁺, plateau shape, ion
  concentrations, rate dependence beyond h).
- **What each measurement tells you (identifiability).** Table: APD → only the combination
  τ_close·ln(τ_out/4τ_in); minimum stimulus → τ_in/τ_out; restitution → τ_open (and τ_close); CV →
  D/τ_in (and τ_in/τ_out). Consequence: fitting τ_close and τ_in to an APD alone has many solutions.

### 2. Cell tab: pacing train and restitution tool (weeks 1–2) · 2–3 days · goals 3, 4

- **Pacing train.** S1 train: basic cycle length (BCL) and number of beats; a beat table with APD per
  beat. Shows APD adaptation to steady state (why OpenCARP simulations need pre-pacing).
- **Restitution sweep.** After the train, an S2 at a range of coupling intervals (start, end, step).
  Two protocols: **S1–S2** (fixed BCL, varying S2) and **dynamic** (steady-state APD per BCL).
  Plot: APD against DI (DI = S2 activation minus the end of the previous AP); non-captured S2
  responses in grey; the point where the slope is 1 marked with a dashed tangent; the **ERP**
  (earliest captured S2 start minus the S1 start, as in the MSB1004 handout) as a readout. Table and **Download CSV**.
- **Engine.** None. `restitutionSweep(params, protocol)` in `src/models/restitution.ts` calls
  `runCellRequest` per point (the request gets a list of stimuli instead of S1/S2 only; keep the old
  fields working). Slope by central differences on captured points; the slope-1 DI by linear
  interpolation, or "slope stays below 1".
- **Measured beforehand (Python, same equations, dt 0.01, default cell):**
  steady-state APD 164 ms at BCL 600, 156 at 400, 144 at 300, 119 at 200, 104 at 160;
  **alternans at BCL 150 (100/99) and 140 (103/86)**; **2:1 block at BCL 130** (127/30, the 30 ms
  responses are stimulus responses). So the default cell shows adaptation, alternans and 2:1 block
  in one sweep. Larger τ_open (300, 600) shortens the APD and removes alternans down to BCL 160.
  To re-measure in the app before use.
- **Tests.** Steady state reached within the train at BCL 400; the alternans and 2:1 numbers above
  within a few ms; Long APD curve lies above Normal; ERP matches the Cell tab's earliest capture
  (Normal: S2 at 205 ms with S1 at 5 ms); CSV has one row per point; slope-1 DI stable within
  10 ms between 5 and 10 ms steps.
- **Fitting stays outside the app.** Students fit τ_close and τ_open to the CSV in Python (SciPy),
  the same loop they later run against OpenCARP. A teacher-made "mystery cell" CSV makes it an
  identifiability puzzle.

### 3. Tissue and Arrhythmia: isthmus and ERP wavelength (week 3) · 1 day · goals 5, 6

- **Isthmus preset** (Arrhythmia substrate): two circular scars with an adjustable gap, the geometry
  the 2026 integration fix asks for. Gap width as a slider; narrow gaps show source–sink block at the
  isthmus exit. Uses the existing non-conducting mask (no solver change).
- **Wavelength with the ERP.** Advanced adds a row "Wavelength (CV × ERP)" next to CV × APD, with the
  ERP taken from the Cell tab protocol for the same cell parameters, and a tooltip on why the two
  differ (the 2026 materials used both without saying so).
- **Source–sink with existing tools.** A tutorial task, no code: draw a small S2 (a few cells) in
  fully recovered tissue and find the smallest square that propagates.
- **Tests.** The isthmus preset with a wide gap conducts and with a narrow gap blocks (measure the
  critical width first); the ERP wavelength equals CV × ERP.

### 4. Interventions during a run (Arrhythmia tab, weeks 3–4) · 3–5 days · goal 7

- **UI.** An "Interventions" panel with up to three events, each a time (ms) and a type:
  - *Change τ_close* (lengthen refractoriness, like a class III drug) or *change τ_in* (slower
    upstroke and conduction, like a class I drug; decided 3 Dec to include both), everywhere or in a
    drawn rectangle. The text says these are analogies, not drug models.
  - *Shock*: amplitude and duration, on all cells or a drawn rectangle (a partial shock).
  Events appear as markers on the time slider. "What happened" adds "Reentry stopped at … ms"
  (the last reentrant activation) or "still going at the end of the run".
- **Engine.** A shock is a `StimulusRegion` with many cells: no solver change. Parameter changes are
  a list of `{time, cells, param, value}` events that rewrite the per-cell arrays at the right step
  (`invTauClose` exists; `tau_in` needs the same per-cell treatment, also in the SIMD kernel). Shocks
  are added to `stimuli`, so the stimulus-response rule treats shock-driven activations correctly.
- **Tests.** τ_close raised to 150 at 600 ms everywhere stops the default reentry within two
  cycles; a full shock at 700 ms stops it; a left-half shock: report and test what the model does;
  τ_in raised: measure (may slow and stop, or not); an event at time 0 equals the static setting;
  SIMD and scalar paths give the same result.

### 5. Pseudo-ECG (Tissue and Arrhythmia tabs, weeks 3–5) · 2–4 days · goal 8

- **What.** One unipolar electrode, φ(x₀) = Σ ∇v · ∇(1/r), r from each cell to the electrode at a
  small height above the sheet; arbitrary units, labelled "pseudo-ECG (one electrode, arbitrary
  units)", sign convention stated. Trace under the map with a line at the current frame; the
  electrode as a draggable marker at the edge.
- **First version post-hoc** from the saved frames (every 5 ms). If the QRS is too coarse, compute
  the sum inside the solver loop every 1 ms for one or two electrodes.
- **Lessons it must show:** planar wave towards the electrode → positive QRS; the T wave's polarity
  flips with the direction of the repolarization gradient; QT longer for Long APD, shorter for Short
  APD; reentry → a monomorphic VT-like signal with period = cycle length.
- **Tests.** Flat before S1 and after full repolarization; sign of the QRS for a wave towards and
  away from the electrode; T polarity with the gradient on and reversed; the dominant period during
  the default reentry equals the measured cycle length within 10 %.

### 6. One week of testing with a teacher · 5 days

Every handout and slide number measured in the browser; a give-away check (no app text answers a
task); basic mode checked against the MSB1004 deck links.

**Estimate:** about 10–14 build days plus the test week, so start now to be ready for late January
2027.

## Progress

**3 Dec 2026, branch `advanced-mode` (commit 5be70a1, not deployed):** items 0, 1 and 2 are built.

- Header switch (`ui.advanced`, remembered in `localStorage`), share-link field `a`, and `#adv` /
  `#model-adv` hashes. Basic mode test in `src/advancedMode.test.tsx`.
- Model tab: the four advanced cards (two-state channel, MS against HH, identifiability, from this
  app to openCARP) in `src/components/Model/ModelAdvanced.tsx`.
- Cell tab: S1 train (BCL, number of pulses; S2 off while the train is on), a DI column in the beat
  table, and the restitution tool (`src/models/restitution.ts`, `src/components/Cell/RestitutionPanel.tsx`)
  with S1–S2 and dynamic protocols, slope, slope-1 point, ERP, patterns, table and CSV. The sweep uses a
  lean integrator (beats only); in Edge an S1–S2 sweep of 36 points takes about 1 s and a dynamic
  sweep of 49 BCLs about 2 s.
- v below 1e-30 is now set to 0 in the cell integrators: v decaying at rest reached subnormal floats,
  which made long runs about 20 times slower. Results change by less than 1e-30.
- 103 tests pass (14 new) and the production build compiles.

**Measured with the tool (defaults: S1 amplitude 1, 1 ms; S1–S2 after 10 pulses at BCL 400; dynamic
with 20 pulses per BCL):**

| Cell | APD from rest | Last S1 APD (BCL 400) | ERP (BCL 400) | S1–S2 steepest slope (APs only / with stimulus responses) | Dynamic: alternans, 2:1 |
|---|---|---|---|---|---|
| Normal | 165.4 | 155.9 | 200 | 0.88 / 1.89 (slope 1 at DI 43) | alternans at BCL 150 (103/96 ms), 2:1 at ≤ 140 |
| Long APD | 286.7 | 246.8 | 290 | 1.59, slope 1 at DI 76 / 3.79 | alternans at BCL 280–300, 2:1 at ≤ 270 |
| Short APD | 93.5 | 90.7 | 130 | 0.53 / 0.95 | none down to BCL 120 |

Teaching point: for the Normal Cell the S1–S2 curve of full action potentials never gets steeper than
1, yet dynamic pacing gives alternans at BCL 150. The steep part of the curve lies among the short
graded responses that the capture rule (APD ≥ ½ first APD) does not count. The checkbox "Include the
stimulus responses" shows it; the measurement rule is part of the result. Long APD shows the textbook
case (slope > 1 and alternans).

**4 Dec 2026: item 3 is built** (not deployed).

- Arrhythmia tab, Advanced only: the **Isthmus** type and the pattern "Two scars, isthmus"
  (`IsthmusRegion` in `ArrhythmiaModel.ts`: gap, column, radius; by default the radius follows the gap
  so both scars reach the edges). Readout "Isthmus: conducted / blocked at the exit" with the first
  activation 5 cells before, at and 5 cells after the narrowest point (`isthmusPassage`). Share-link
  fields `ig`, `ic`, `iR`, `ie`.
- **Wavelength (CV × ERP)** next to CV × APD in the Tissue and Arrhythmia tabs, Advanced only. The ERP
  is of one cell from rest with the Cell tab pulse (`singleBeatErp` in `restitution.ts`, bisection to
  1 ms; `erpWavelength` in `wavelength.ts`; with a gradient, τ_close at its middle).
- 114 tests pass (11 new) and the production build compiles.

**Measured (4 Dec, 100 × 100 grid, D 0.1, S1 from the left):**

- **Default cell (τ_in 0.3): every gap conducts, even 1 cell.** The front is narrower than one cell
  (√(D·τ_in) ≈ 0.17 cells), so the grid behaves like a chain of discrete cells and geometric
  source–sink effects are weak. Plan the tutorial on this, not against it.
- **Block needs lower excitability**, in a narrow window: τ_in 0.75 → a 1-cell gap blocks, 2 conducts;
  0.78 → 1 blocks, 2 conducts; **0.80 → 2 blocks, 3 conducts** (the preset: gap 4, τ_in 0.8, 1300 ms);
  0.82 → 5 still blocks; 0.85 → the plane wave itself fails. Block happens just past the narrowest
  point (the gap centre activates, the exit does not).
- Preset, gap 4: in 51 ms for the 5 cells before the narrowest point, out 66 ms for the 5 cells after
  it: the wave slows on its way out.
- Single-beat ERP (Cell tab pulse): Normal 200 ms, Long APD 324, Short APD 124, τ_in 0.8: 137.
  Default Tissue run: CV 0.298 cells/ms, CV × APD 49 cells (APD 163.7), **CV × ERP 60 cells**.
- With the isthmus, the CV over columns 20–80 crosses the gap, so its wavelength is not a plane-wave
  value (the readout says so).

**Too-small S2 (goal 5's tutorial task), measured 14 Dec:** S2 square at row 50, col 75, the Tissue
tab's default S2 (amplitude 1, 1 ms), given at 700 ms after S1 (tissue recovered; the same sizes as
without S1). "Propagates" = a cell 25 columns away fires.

| D | 0.1 | 0.25 | 0.5 | 0.75 | 1 | 1.5 | 2 |
|---|---|---|---|---|---|---|---|
| smallest S2 that propagates (cells, τ_in 0.3) | 1 | 1 | 2 | 2 | 2 | 3 | 3 |

- **At the default D 0.1 every S2 propagates** (the same discrete-cell reason as the isthmus). The
  task needs **D 2** (the same D the pseudo-ECG note asks for): a **2-cell S2 fails, 3 propagates**.
  The S2 size slider starts at 2, so the failing size is reachable.
- The failure is source–sink, not "fires but doesn't spread": the S2 cells themselves stay low
  (peak v 0.06 at D 2), because their stimulus current leaks into the neighbours.
- **Lower excitability needs a bigger S2:** τ_in 0.5 → D 1: 3 cells, D 2: 4 cells (3 fails).
- **A stronger S2 needs fewer cells:** D 2, amplitude 2 for 2 ms → 2 cells; 2 for 10 ms → 1 cell.
- The size grows roughly like √D (the length constant), in steps because the grid is coarse:
  D 0.5 → 2 cells, D 2 (four times as large) → 3. Don't ask for an exact factor of 2.
- Locked in `src/models/__tests__/sourceSink.test.ts`.

Task wording (draft): *Set D to 2 and S1–S2 with S2 at 700 ms. Make S2 as small as the slider
allows (2) and run. Then 3. What happens to the S2 cells themselves? Predict, then test: does a
weaker cell (τ_in 0.5) need a bigger or smaller S2? And at D 0.1?*

### 4 Dec 2026: item 4 is built

- **Interventions panel** (Arrhythmia tab, Advanced only): up to three, each a shock (amplitude,
  duration) or a change of τ_close or τ_in, on all cells or a rectangle (sliders or *Draw area* on the
  map). Markers on the time slider (click jumps to the frame), areas outlined on the map, and "What
  happened" says when reentry stopped (last re-excitation) or that it is still going. Share links carry
  the three slots. Basic-mode requests are unchanged (no `interventions` field).
- **Engine:** τ_in is now a per-cell array in both kernels (the SIMD module reads it like τ_close;
  bit-for-bit the same results as before). `ParamEvent {time, param, value, cells}` rewrites the arrays
  before the step at `time`, so an event at 0 equals the static setting. Shocks are stimuli.
- **Analysis:** a shock that captured (≥ 25 cells fired during it) explains one activation per cell
  from the shock on, like S2, so shocks in recovered tissue are not called reentry. `quietAtEnd` (all
  v < 0.1 in the last frame) now overrides `sustained`: a run that ends quiet is "stopped" even if the
  last re-excitation fell in the last 300 ms (before, τ_close 150 from 700 ms, ended at 1252 ms, was
  called sustained). The presets' readouts are unchanged.
- 129 tests pass (15 new) and the production build compiles.

**Measured (4 Dec, Reentry preset: reentry from 549 ms, cycle 169 ms):**

- **Full shock** (1 for 2 ms): stops reentry at the shock, at every time tried (600–1300 ms).
- **Partial shock**: the left 50, 60 or 75 % of the tissue does not stop it; 90 % does. Right half: no.
- **τ_close** from 600–900 ms: **250 or 300 stops it every time** (within two cycles); 200 at 700–900
  but not at 600; **150 only sometimes** (stopped from 700 and 800 ms, not from 600 or 900 in 3000 ms
  runs; the cycle lengthens to about 250 ms). The plan's expected test (150 at 600 stops it) was wrong.
- **τ_in** from 600–1000 ms: **0.6 and 0.65 stop it every time**; 0.55 sometimes; 0.5 slows it (cycle
  239 ms) and it goes on. A plane wave still conducts at τ_in 0.8, so reentry stops at an excitability
  at which normal conduction still works.
- Teaching use: "find the smallest τ_close that stops reentry", "how much of the tissue must a shock
  cover". The timing dependence at τ_close 150 is itself a point (whether the lengthened wavelength
  still fits depends on where the wave is).

Item 4 committed as f3cb642.

### 4 Dec 2026: item 5 is built

- **Pseudo-ECG** under the map in the Tissue and Arrhythmia tabs (Advanced only): one electrode,
  φ = −Σ ∇v · ∇(1/r) over the faces between conducting cells (faces next to non-conducting cells add
  nothing, as in the solver), post-hoc from the saved frames (5 ms is enough). Sign as in a clinical
  lead: a front moving towards the electrode is upward. *Place electrode* on the map (any cell),
  height slider 2–40 cells, default above the middle of the right edge, 10 cells up. A red line marks
  the current frame; clicking the trace jumps there. Share links carry the electrode.
- Readouts: QT in the Tissue tab (single planar beat; start of the QRS to the end of T, 5 % of the
  maximum); during reentry the trace's dominant period next to the cycle length from the activations.
- 137 tests pass (8 new) and the production build compiles.

**Measured (4 Dec, planar wave from the left, electrode above the right edge, 10 cells up):**

- **At the default D 0.1 the trace is not ECG-like:** the wave needs 320 ms to cross the sheet, longer
  than the APD (164 ms), so QRS and T overlap. **At D 2 (the slider's maximum)** activation takes
  65 ms: positive QRS, flat ST, T wave. The Tissue tab says this and offers "set D to 2".
- D 2: **QT 225 ms (Normal), 345 (Long APD), 155 (Short APD)**, i.e. last activation + APD.
- Electrode at the left edge (wave moving away): negative QRS, positive T.
- **T polarity:** with the same APD everywhere the T wave is opposite to the QRS (−0.35 of the QRS).
  It turns upright only when the cells near the electrode repolarize first by more than the
  activation delay: τ_close left → right 120 → 50 gives +0.33, 150 → 50 +0.47, but 100 → 60 only
  +0.03. The default gradient (60 → 100) makes T more negative (−0.49). This is the lesson for goal 8
  (why the human T wave is upright), with real numbers for the handout.
- **Reentry** (default preset): the dominant period of the trace is 165–180 ms at four electrode
  positions, against a cycle length of 168 ms (within 10 %): a monomorphic VT-like trace.

**14 Dec 2026: items 0–5 merged into `master` and pushed (985c3c4)** for the server build. The
too-small-S2 task is measured (see item 3 above).

Next: item 6 (a week of testing with a teacher). Before that: check MitchellSchaeffer in the course's
openCARP version for the OpenCARP box.

## Bridge to OpenCARP

OpenCARP stays the tool students work and are assessed with: ionic models (tenTusscherPanfilov in
Mini 1 and the integration), mutations as conductance changes, physical units, meshes, scar and
border zone, scripts as a research workflow. The app cannot do any of that, and should not try. It
gives the intuition and the maths in seconds, so that the OpenCARP hours go to the questions that
need a real ionic model.

**Same experiment, two tools.** Each app experiment has a twin in last year's OpenCARP material:

| App (warm-up, lectures) | OpenCARP (2025–26 material) | What carries over |
|---|---|---|
| Pacing train, restitution tool | Mini 1 step 4 (S1–S2 or dynamic restitution, max slope), openCARP example 02B_APD_restitution | protocol words (BCL, S2, DI, max slope), pre-pacing, the capture question |
| Tissue CV, D, wavelength | Skills 5.2 `tissue_lab.py` (CV, APD, λ of a mutation) | CV ∝ √D, λ = CV × APD or ERP |
| Isthmus, obstacle, fibrosis | Skills 5.3 (scar + border zone) | source–sink, slow conduction, anchoring |
| Vulnerable window | Skills 5.4 (S1–S2 window) | the S2 sweep must bracket the ERP |
| Interventions, pseudo-ECG | lectures, integration discussion | wavelength and therapy, link to ECG |

**Translation table** (in the warm-up handout and in the Model tab's advanced section):

| App | OpenCARP |
|---|---|
| ms | ms |
| normalized v (0–1) | V_m in mV |
| grid cells | mm (mesh resolution, 0.2 mm in `tissue_lab.py`) |
| D (cells²/ms) | conductivities σ (S/m); monodomain D = σ / (β C_m) |
| τ_in (inward current, upstroke) | mainly G_Na |
| τ_close (APD) | the repolarizing currents (G_Kr, G_Ks, …) and Ca²⁺ handling |
| APD to v = 0.1 | APD90 |
| capture = APD ≥ ½ first APD | to define yourself |

The last two rows are exactly where 2026 students went wrong: changing conductivity to model a
repolarization change, a wavelength with ERP in one place and APD90 in another, and an S2 sweep
below the APD.

**One model in both tools.** openCARP ships a Mitchell–Schaeffer model (carputils lists defaults
τ_in 0.3, τ_out 5, τ_open 120, τ_close 150, V_gate 0.13; to check with
`bench --imp=MitchellSchaeffer --imp-info` in the course's openCARP version, including how V_m is
scaled). That allows a first OpenCARP exercise that only changes the tool: run `bench` with the app's
parameters and get the app's AP back, then swap to tenTusscherPanfilov and see what a real ionic
model adds (plateau, APD about 300 ms, its own restitution). It also gives the light fitting
exercise the course wants: fit MS (τ_close, τ_open) to the tenTusscher restitution curve from
Mini 1. That is "fitting only on a simple model", with identifiability built in.

**Optional feature (½ day, not yet agreed):** an "OpenCARP equivalent" box in Advanced that shows
the `bench` command for the current Cell settings. Only after the check above.

**Predictions as the hand-over.** The warm-up ends with each pair writing predictions to test in
OpenCARP, for example: "the tenTusscher restitution slope is steeper/flatter than MS", "the
vulnerable window lies above ≈ 300 ms because the APD is longer", "halving G_Ks lengthens the APD
but leaves CV unchanged". The first OpenCARP tutorial starts by checking them.

## Deferred until after MSB1007

Per-cell conduction (a real border zone with low D), anisotropy, a larger grid, CV restitution in a
1D cable, the prediction prompts and lab log, moving from Create React App to Vite.
