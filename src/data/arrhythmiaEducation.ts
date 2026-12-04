import { QuizQuestion } from './quizzes';

// Units: time in ms, voltage normalized (0-1), space in grid cells (dx = 1).
// The model is isotropic (one scalar D). Fibrotic cells are non-conducting, not simulated,
// and bounded by no-flux edges. Links to real ion channels are analogies.

export const arrhythmiaParameterTooltips = {
  s1s2Interval: {
    title: 'S1-S2 coupling interval (ms)',
    content: `Time from S1 to S2. Reentry only starts when S2 falls in the vulnerable window. Too early: the tissue at the S2 site is still refractory, so S2 does not capture. Too late: the tissue around S2 has recovered on all sides, S2 spreads in every direction, and there is no unidirectional block. In a narrow window in between, S2 captures and its wave can spread only towards tissue that has recovered. That one-way spread can turn into reentry. A shorter interval is not simply more dangerous.`,
    physiological: 'In an electrophysiology study, the coupling interval of an extra stimulus is shortened step by step to find the refractory period and to test whether an arrhythmia can be induced'
  },
  s1Count: {
    title: 'S1 count',
    content: `Number of S1 beats before S2. Clinical protocols use a train of S1 beats (often 8) so that APD and refractoriness settle at the pacing rate before S2 is given.`,
    physiological: 'Similar to the drive train used in clinical programmed stimulation'
  },
  s1Location: {
    title: 'S1 location',
    content: `By default S1 is a full-height band along the left edge. It starts a planar wave that moves to the right, so the left side of the tissue recovers first.`,
    physiological: 'A simple stand-in for regular activation from a distant pacing site'
  },
  s2Location: {
    title: 'S2 location (row, column, width, height)',
    content: `Position and size of the S2 area, in grid cells (row 0 is the top, column 0 the left edge). Reentry needs S2 in tissue that the S1 wave has passed but that has not fully recovered on every side.`,
    physiological: 'Corresponds to the site of a premature beat or an extra stimulus'
  },
  fibrosisDensity: {
    title: 'Fibrosis density (target fraction)',
    content: `The share of grid cells to make fibrotic, for the diffuse, patchy and compact patterns. The generator adds fibrotic cells until it reaches this share, so the actual fraction ends up close to it. The circular scar ignores this setting: its size is set by the radius. After a run the app reports the actual fibrotic fraction.`,
    physiological: 'Represents the amount of collagen deposition in diseased tissue'
  },
  fibrosisPattern: {
    title: 'Fibrosis pattern',
    content: `How the fibrotic cells are arranged. Diffuse: single cells scattered at random. Patchy: many small clusters. Compact: a few large regions. Circular scar: one disc with a centre and radius that you set.`,
    physiological: 'Corresponds to the fibrosis types seen in diseased hearts (diffuse, patchy, compact) and to a post-infarction scar'
  },
  fibrosisSeed: {
    title: 'Fibrosis seed',
    content: `Starting number for the random pattern generator. The same seed with the same settings gives the same pattern, so you can compare runs.`,
    physiological: 'No physiological meaning; it makes runs reproducible'
  },
  scarCenter: {
    title: 'Scar centre (row, column)',
    content: `Position of the centre of the circular scar, in grid cells. Cells inside the scar do not conduct and are not simulated. Its edge behaves like the tissue border: no current flows across it.`,
    physiological: 'A compact scar, as after a myocardial infarction'
  },
  scarRadius: {
    title: 'Scar radius (grid cells)',
    content: `Radius of the circular scar. A wave can circulate around a scar only if the path around it is longer than the wavelength (conduction velocity × refractory period).`,
    physiological: 'Scar-related ventricular tachycardia often circulates around or through a scar'
  },
  isthmusGap: {
    title: 'Isthmus (Advanced)',
    content: `Two circular scars with an open channel (the isthmus) between them, at the column you choose. The wave enters a narrow channel and must then excite the wide tissue beyond it: a small source drives a large sink. If the excitability is low, the few cells at the exit cannot supply enough current and the wave blocks there, even though it got through the narrowest point. In this model the default cell (τ_in 0.3) is so excitable that even a 1-cell gap conducts; at τ_in 0.8 a 2-cell gap blocks and a 3-cell gap conducts (measured on this 100 × 100 grid).`,
    physiological: 'Surviving channels through a post-infarction scar are the isthmuses of scar-related VT. Block and slow conduction at their exits help explain why the circuit is unidirectional and why ablation targets the isthmus.'
  },
  interventions: {
    title: 'Interventions during the run (Advanced)',
    content: `Up to three changes at a time you choose. A shock adds a current pulse to all cells or to a rectangle (a partial shock). Changing τ_close or τ_in sets that parameter, from that time on, in all cells or in a rectangle. Measured on the Reentry preset (1500-3000 ms runs): a full shock of amplitude 1 for 2 ms stopped reentry at every time tried (600 to 1300 ms); shocks on the left 50, 60 or 75 % of the tissue did not, on 90 % it did. τ_close 250 ms from 600-900 ms stopped reentry within two turns; τ_close 150 ms slowed it (cycle length 169 → about 250 ms) and stopped it only for some start times. τ_in 0.6-0.65 ms stopped it every time; 0.5 slowed it.`,
    physiological: 'A shock works by exciting all excitable tissue at once, so the reentrant wave runs into refractory tissue everywhere; a shock that leaves enough excitable tissue unexcited fails. Class III drugs lengthen refractoriness (and so the wavelength), class I drugs reduce the sodium current (slower conduction, less excitability), which can stop reentry but can also make it easier to start.'
  },
  fibroticFraction: {
    title: 'Fibrotic fraction',
    content: `The share of grid cells that are fibrotic, counted after the pattern has been generated. Use this number, not the density setting, when you compare patterns.`,
    physiological: 'Comparable to the fibrosis percentage measured on late gadolinium enhancement MRI or histology'
  },
  repolarizationGradient: {
    title: 'Repolarization gradient',
    content: `τ_close changes linearly from the left value (column 0) to the right value (last column). Because APD scales with τ_close, the tissue recovers at different times in different places. A premature S2 can then meet recovered tissue on one side and refractory tissue on the other.`,
    physiological: 'Dispersion of repolarization, as between apex and base or between endocardium and epicardium, is a known substrate for unidirectional block and reentry'
  },
  // Mitchell-Schaeffer model parameters, explained for the arrhythmia context
  tau_in: {
    title: 'τ_in (tau in, ms)',
    content: `Sets upstroke speed and excitability. A larger τ_in slows conduction. Slower conduction shortens the wavelength (conduction velocity × refractory period), so a reentry circuit fits in a smaller area.`,
    physiological: 'Closest analogue: availability of the fast Na+ current, which is reduced by Na+ channel blockers, ischaemia or SCN5A loss-of-function mutations'
  },
  tau_out: {
    title: 'τ_out (tau out, ms)',
    content: `Sets the size of the outward current. A larger τ_out lengthens the APD, but only with the logarithm of τ_out. τ_close is the main APD control in this model.`,
    physiological: 'Closest analogue: the total outward K+ current, which is reduced in long QT syndrome types 1 and 2 and in heart failure'
  },
  tau_open: {
    title: 'τ_open (tau open, ms)',
    content: `Sets how fast the tissue recovers after repolarization. A larger τ_open keeps the tissue behind a wave unexcitable for longer, so S2 needs a longer coupling interval to capture.`,
    physiological: 'Closest analogue: recovery of Na+ channels from inactivation. Na+ channel blockers can slow it.'
  },
  tau_close: {
    title: 'τ_close (tau close, ms)',
    content: `The main APD control: APD ≈ τ_close · ln(τ_out / (4·τ_in)). A longer APD lengthens the wavelength, so reentry needs a longer path. A shorter APD lets reentry fit in a smaller sheet. The default is 80 ms (the 2003 paper uses 150 ms) so that reentry fits on this grid. Differences in τ_close across the tissue (the repolarization gradient) create dispersion of repolarization.`,
    physiological: 'No single real channel. The slow closing of the gate during the plateau does the job of slow inactivation of the plateau inward currents (L-type Ca2+, late Na+) and the slow rise of K+ currents in a real cell. Treat it as an analogy.'
  },
  v_gate: {
    title: 'v_gate (gate switching voltage)',
    content: `The voltage at which the gate h switches from closing (above v_gate) to recovering (below v_gate). It is not the excitation threshold. Its effect on the action potential is small; it mainly shifts the moment during repolarization at which recovery starts.`,
    physiological: 'No direct counterpart. It is a switch in the model; real channel gates change gradually with voltage.'
  }
};

export const arrhythmiaResultTooltips = {
  reentryFlag: {
    title: 'Reentry detected',
    content: `Cells activated more often than the stimuli explain (once for S1, once more if S2 captured), at times when no stimulus was given. A wave has come back to tissue it had already excited. The flag does not tell you how long the reentry lasts; watch the animation for that.`,
    physiological: 'Reentry is the mechanism behind most clinical tachycardias, such as atrial flutter and scar-related ventricular tachycardia'
  },
  blockFlag: {
    title: 'Unidirectional block detected',
    content: `The S2 wave started but could not spread in at least one direction, because the tissue there was still refractory, while it did spread in another direction. This one-way spread is the first step towards reentry.`,
    physiological: 'Unidirectional block of a premature beat is the classic trigger for reentry'
  },
  perBeatApd: {
    title: 'Activation times and APD per beat',
    content: `Click a cell to see each of its beats: when it activated (v rising through 0.5) and how long the action potential lasted (until v fell below 0.1, close to APD90). Beats that come early, such as the S2 beat or a reentrant beat, have a shorter APD because the gate h has not fully recovered (restitution).`,
    physiological: 'Comparable to local activation times and APD measured with mapping catheters or optical mapping'
  },
  wavelength: {
    title: 'Wavelength of the S1 wave (cells)',
    content: `Conduction velocity × APD of the S1 wave, measured as in the Tissue tab: CV from the first activation times at columns 20 and 80 (median over the rows), APD as the mean over all cells of their S1 beat. It is the length of tissue that is still refractory behind the wavefront. A reentry circuit must be longer than the wavelength, or the wave runs into its own refractory tail. The grid is 100 cells wide.`,
    physiological: 'A short wavelength (slow conduction, short APD) makes reentry easier; drugs that lengthen the APD lengthen the wavelength'
  },
  wavelengthErp: {
    title: 'Wavelength with the ERP = conduction velocity × ERP (cells)',
    content: `The same product, with the effective refractory period (ERP) instead of the APD. The ERP comes from one cell with the same parameters, measured as in the Cell tab: one S1 from rest, then an S2 (both amplitude 1.0 for 1 ms); the ERP is the shortest S1-S2 interval that gives a full action potential. In this model the ERP is longer than the APD: the APD ends at v = 0.1, but the gate h must recover further before a stimulus can fire the cell again. So CV × ERP is longer than CV × APD. Textbooks use both: the APD version is easier to measure, the ERP version is closer to what a returning wave runs into. Neither is exact in tissue: a wavefront excites a cell with the current from its neighbours, not with a 1.0 pulse, and both values are for the first beat from rest (at faster rates both shorten, see restitution).`,
    physiological: 'Clinically the refractory period is measured with extrastimuli (S1-S2) at the catheter, so wavelength estimates in patients use the ERP.'
  },
  isthmusPassage: {
    title: 'Did the wave get through the isthmus?',
    content: `First activation of the S1 wave along the middle row of the gap: 5 cells before the narrowest point, at it, and 5 cells after it (the exit). Activated at the narrowest point but not at the exit means block at the exit: the source-sink mismatch where the channel opens into wider tissue. When the wave gets through, compare the time in with the time out over the same 5 cells: the wave slows as it leaves the channel, because the few cells in the channel must charge more cells beyond it.`,
    physiological: 'Slow conduction and late potentials in an isthmus are what electrophysiologists map before ablating scar-related VT.'
  },
  cycleLength: {
    title: 'Reentry cycle length (ms)',
    content: `The time for one turn of the reentrant wave: in every re-excited cell, the intervals between its consecutive reentrant beats, then the median. One turn takes at least one APD plus a short recovery, so the cycle length is a little longer than the APD of the reentrant beats (which are shorter than the S1 beat).`,
    physiological: 'Comparable to the tachycardia cycle length measured during an electrophysiology study'
  }
};

export const reentryEducation = {
  basic: {
    title: 'Reentry mechanisms',
    content: `
      <p>Reentry occurs when an electrical wave returns to tissue it has already excited and excites it again once it has recovered. Three conditions are needed:</p>
      <ul>
        <li>Unidirectional block: the wave can travel one way but not the other</li>
        <li>A path long enough, or conduction slow enough, for the tissue ahead to recover before the wave returns</li>
        <li>Recovery of excitability in the tissue the wave returns to</li>
      </ul>
      <p>Once started, the circuit can sustain itself and drive the tissue at a fast rate.</p>
      <p><strong>How reentry starts in this app:</strong> S1 starts a planar wave from the left edge. S2 is given behind that wave. If S2 comes too early, the tissue is still refractory and nothing happens. If it comes too late, all tissue around S2 has recovered and the S2 wave spreads in every direction. In the vulnerable window in between, the S2 wave can only spread towards the side that has recovered (the left, where S1 passed first). Its ends can then turn into tissue that recovers later and start to rotate.</p>
    `
  },
  intermediate: {
    title: 'Types of reentrant circuits',
    content: `
      <ul>
        <li><strong>Anatomical reentry:</strong> the wave circulates around a fixed obstacle, such as a scar</li>
        <li><strong>Functional reentry:</strong> the wave circulates around tissue that is refractory, without a fixed obstacle</li>
        <li><strong>Spiral wave (rotor):</strong> a rotating wave with a free end (the tip) that circulates around an unexcited core</li>
        <li><strong>Figure-of-eight reentry:</strong> two counter-rotating waves that share a common path</li>
      </ul>
      <p>In this app you can make functional reentry with a well-timed S2 in uniform tissue, and anatomical reentry around a circular scar. Which pattern you get depends on the S2 timing and position and on the tissue properties.</p>
    `
  },
  advanced: {
    title: 'Initiation and maintenance of reentry',
    content: `
      <p>Initiation:</p>
      <ul>
        <li><strong>Vulnerable window:</strong> the range of coupling intervals in which a premature stimulus captures but blocks in one direction. Earlier intervals do not capture; later ones give spread in all directions.</li>
        <li><strong>Wavelength:</strong> conduction velocity × refractory period. Reentry is possible only if the path length of the circuit is longer than the wavelength.</li>
        <li><strong>Dispersion of refractoriness:</strong> differences in recovery time between regions (try the repolarization gradient) make unidirectional block more likely.</li>
      </ul>
      <p>Maintenance:</p>
      <ul>
        <li><strong>Excitable gap:</strong> recovered tissue between the head of the wave and the tail of the previous one</li>
        <li><strong>Source-sink balance:</strong> enough current from the excited cells to excite the recovered cells ahead</li>
        <li><strong>Head meets tail:</strong> when the front runs into tissue that is still refractory, it blocks and the reentry stops</li>
      </ul>
      <p>In a small sheet, reentry often stops when the rotating wave drifts into the tissue edge or into its own refractory tail. Watch the animation to see whether it is short-lived or sustained.</p>
    `
  },
  clinical: {
    title: 'Clinical relevance and treatment',
    content: `
      <p>Reentrant arrhythmias include:</p>
      <ul>
        <li><strong>Atrial flutter:</strong> a large reentrant circuit in the right atrium, usually around the tricuspid valve</li>
        <li><strong>Atrial fibrillation:</strong> multiple wavelets and/or rotors; the exact mechanism is still debated</li>
        <li><strong>Ventricular tachycardia:</strong> often reentry around or through ventricular scar</li>
        <li><strong>Ventricular fibrillation:</strong> wave break into many unstable reentrant waves</li>
      </ul>
      <p>Treatment targets the conditions for reentry:</p>
      <ul>
        <li><strong>Antiarrhythmic drugs:</strong> lengthen refractoriness (class III) or slow conduction (class I). Both change the wavelength, and both can also be proarrhythmic.</li>
        <li><strong>Catheter ablation:</strong> creates a line of block across the circuit</li>
        <li><strong>Defibrillation:</strong> depolarizes most of the heart at once, so the reentrant waves find no excitable tissue ahead</li>
      </ul>
    `
  }
};

export const fibrosisEducation = {
  basic: {
    title: 'Cardiac fibrosis basics',
    content: `
      <p>Cardiac fibrosis is the excess deposition of extracellular matrix, mainly collagen, in the heart. In arrhythmias, fibrosis:</p>
      <ul>
        <li>Forms barriers that do not conduct</li>
        <li>Forces wavefronts to travel around these barriers</li>
        <li>Separates groups of myocytes and reduces coupling between them</li>
        <li>Makes the tissue less uniform</li>
      </ul>
      <p>In the simulation, fibrotic cells do not conduct and are not simulated. No current flows across their edges, just as at the tissue border.</p>
    `
  },
  intermediate: {
    title: 'Fibrosis patterns and their effects',
    content: `
      <ul>
        <li><strong>Diffuse fibrosis:</strong> single fibrotic cells scattered through the tissue. Slows conduction and makes it less uniform.</li>
        <li><strong>Patchy fibrosis:</strong> clusters of fibrotic cells. Leaves narrow channels where conduction can slow or block.</li>
        <li><strong>Compact fibrosis:</strong> large dense regions, such as a post-infarction scar. Waves must travel around them.</li>
        <li><strong>Circular scar:</strong> one disc of set size and position. Useful to study reentry around a single obstacle.</li>
        <li><strong>Interstitial fibrosis:</strong> collagen strands between rows of cells. Not in this model: here a cell is either fully conducting or fully fibrotic.</li>
      </ul>
      <p>The density setting is the target fraction. The app reports the fraction it actually generated: close to the target for diffuse, patchy and compact fibrosis, while the circular scar's size is set by its radius.</p>
    `
  },
  advanced: {
    title: 'Fibrosis and arrhythmia mechanisms',
    content: `
      <ul>
        <li><strong>Zigzag conduction:</strong> the wavefront follows a winding path through the surviving tissue, so it arrives later</li>
        <li><strong>Current-to-load mismatch:</strong> when a wave leaves a narrow channel into a wide area, the few excited cells in the channel (source) may not excite the large area ahead (sink), and the wave blocks</li>
        <li><strong>Unidirectional block:</strong> because of this mismatch, a channel can conduct in one direction and block in the other</li>
        <li><strong>Reentry around fibrotic regions:</strong> possible when the path around a region is longer than the wavelength</li>
      </ul>
      <p>Not in this model: coupling between fibroblasts and myocytes, and triggered activity in border zones. The fibrosis here only changes the path of the wave.</p>
    `
  },
  clinical: {
    title: 'Clinical implications of fibrosis',
    content: `
      <p>Fibrosis occurs in:</p>
      <ul>
        <li><strong>Myocardial infarction:</strong> scar formation after a heart attack</li>
        <li><strong>Cardiomyopathies:</strong> fibrosis in patterns that depend on the type</li>
        <li><strong>Ageing:</strong> gradual increase of fibrosis</li>
        <li><strong>Hypertension:</strong> reactive fibrosis due to pressure overload</li>
      </ul>
      <p>Clinical management:</p>
      <ul>
        <li><strong>Imaging:</strong> MRI with late gadolinium enhancement shows fibrosis</li>
        <li><strong>Electroanatomic mapping:</strong> low-voltage areas mark fibrosis and scar</li>
        <li><strong>Ablation:</strong> targets conducting channels through scar and the scar border zone</li>
        <li><strong>Medication:</strong> ACE inhibitors, ARBs and mineralocorticoid receptor antagonists may limit fibrosis</li>
      </ul>
    `
  }
};

export const arrhythmiaModuleQuizQuestions: QuizQuestion[] = [
  {
    question: "Which three conditions are needed for reentry?",
    options: [
      "Fast conduction, complete block, and a high stimulus amplitude",
      "Multiple stimuli, fibrosis, and an ion channel defect",
      "Increased automaticity, triggered activity, and conduction block",
      "Unidirectional block, a long enough path (or slow enough conduction), and recovery of the tissue ahead"
    ],
    correctIndex: 3,
    explanation: "The wave must be able to travel one way only, and the tissue it returns to must have recovered by the time it gets there. That needs a long path, slow conduction, or both.",
    difficulty: "basic" as const
  },
  {
    question: "In the reentry setup, you give S2 much later than the default. Reentry no longer starts. Why?",
    options: [
      "S2 falls in refractory tissue and does not capture",
      "The tissue around S2 has fully recovered, so the S2 wave spreads in every direction and there is no unidirectional block",
      "A later S2 is weaker",
      "The S1 wave has left the tissue, so there is nothing to interact with"
    ],
    correctIndex: 1,
    explanation: "Reentry needs S2 in the vulnerable window. Too early, S2 does not capture. Too late, the S2 wave spreads in all directions. Only in between does it spread one way, which can start reentry. Try a few intervals and watch where the S2 wave goes.",
    difficulty: "basic" as const
  },
  {
    question: "The app shows a fibrosis density setting and a reported fibrotic fraction. Which tells you how much tissue does not conduct?",
    options: [
      "The density setting",
      "Both always give the same number",
      "The reported fibrotic fraction",
      "Neither; you have to count the cells yourself"
    ],
    correctIndex: 2,
    explanation: "The density is the target the pattern generator aims for. The generated pattern lands close to it, but not exactly, and the circular scar ignores it (its size is set by the radius). The reported fraction counts the cells that were actually made non-conducting.",
    difficulty: "intermediate" as const
  },
  {
    question: "Which change shortens the wavelength, so that a reentry circuit fits in a smaller area?",
    options: [
      "Lowering τ_close (shorter APD)",
      "Raising the diffusion coefficient",
      "Raising τ_close",
      "Lowering τ_in"
    ],
    correctIndex: 0,
    explanation: "Wavelength = conduction velocity × refractory period. A lower τ_close shortens the APD and the refractory period. A higher D or a lower τ_in speeds up conduction, which makes the wavelength longer.",
    difficulty: "intermediate" as const
  },
  {
    question: "Why can a repolarization gradient make reentry easier to start?",
    options: [
      "It makes the tissue conduct faster",
      "A premature wave can meet recovered tissue on one side and refractory tissue on the other, giving unidirectional block",
      "It creates new stimuli in the tissue",
      "It removes the refractory period"
    ],
    correctIndex: 1,
    explanation: "With a gradient, regions recover at different times. A premature wave can then spread into tissue with a short APD but block where the APD is long. Compare the same S2 with and without the gradient.",
    difficulty: "advanced" as const
  },
  {
    question: "The app reports 'reentry detected'. What does that mean?",
    options: [
      "The S2 stimulus captured",
      "There is fibrosis next to the S2 site",
      "The tissue activated more than once because S1 was repeated",
      "Some cell activated again after the S2 wave had passed, without a stimulus at that time"
    ],
    correctIndex: 3,
    explanation: "A cell that activates again without a stimulus must have been reached by a wave that came back. The flag does not say how long the reentry lasted; watch the animation for that.",
    difficulty: "advanced" as const
  }
];
