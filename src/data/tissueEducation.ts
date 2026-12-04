import { QuizQuestion } from './quizzes';

// Units: time in ms, voltage normalized (0-1), space in grid cells (dx = 1).
// The tissue model is isotropic: one scalar diffusion coefficient D, the same in every direction.

export const tissueParameterTooltips = {
  diffusionCoefficient: {
    title: 'Diffusion coefficient D (grid cells² per ms)',
    content: `Sets how strongly neighbouring cells are coupled. A higher D gives faster conduction. Conduction velocity grows roughly with the square root of D: four times D gives about twice the speed. D is the same in every direction (isotropic). The slider stops at 2 because larger values make the numerical method unstable at this time step.`,
    physiological: 'Corresponds to gap junction coupling and tissue conductivity. Reduced coupling, for example from connexin-43 remodelling, slows conduction.'
  },
  stimulusLocation: {
    title: 'S1 stimulus location',
    content: `S1 stimulates a band of columns along the left edge. This starts a flat (planar) wave that moves to the right.`,
    physiological: 'A planar wave is a simple test case, comparable to activation arriving from a distant pacing site'
  },
  stimulusStrength: {
    title: 'Stimulus strength',
    content: `Stimulus current added to dv/dt during the pulse (normalized voltage per ms). It must be strong and long enough to excite the stimulated cells, which also lose current to their unstimulated neighbours.`,
    physiological: 'Similar to the amplitude of a pacing pulse'
  },
  s2Location: {
    title: 'S2 location (row, column)',
    content: `Where S2 is applied, in grid cells (row 0 is the top, column 0 the left edge). S2 only starts a wave if the tissue at that site has recovered. Placed just behind the S1 wave, where one side has recovered and the other has not, S2 can spread in one direction only.`,
    physiological: 'Corresponds to the site of a premature beat or a second pacing electrode'
  },
  obstacleCenter: {
    title: 'Obstacle centre (row, column)',
    content: `Position of the centre of the circular obstacle, in grid cells. Cells inside the obstacle do not conduct and are not simulated. Its edge behaves like the tissue border: no current flows across it.`,
    physiological: 'A scar or an anatomical structure, such as a vessel or a valve ring, that the wave must travel around'
  },
  obstacleRadius: {
    title: 'Obstacle radius (grid cells)',
    content: `Radius of the circular obstacle, in grid cells. Watch how the wave splits around the obstacle and joins again behind it.`,
    physiological: 'Larger scars force longer detours and delay activation behind them'
  },
  repolarizationGradient: {
    title: 'Repolarization gradient',
    content: `τ_close changes linearly from the left value (column 0) to the right value (last column). Because APD scales with τ_close, this creates an APD gradient across the tissue. Check it in the APD map.`,
    physiological: 'Real hearts have regional APD differences (apex to base, endocardium to epicardium). Such dispersion of repolarization can cause unidirectional block of a premature beat.'
  },
  simulationDuration: {
    title: 'Simulation duration (ms)',
    content: `Simulated time. Make it long enough for the wave to cross the tissue and for the tissue to repolarize, or the APD map stays incomplete.`,
    physiological: 'For comparison: a human ventricular action potential lasts about 250-300 ms'
  }
};

export const tissueMeasurementTooltips = {
  activationTime: {
    title: 'Activation time (ms)',
    content: `The time at which v first rises through 0.5 in a cell, per beat. Lines of equal activation time (isochrones) show the wavefront position; closely spaced isochrones mean slow conduction.`,
    physiological: 'Comparable to local activation time (LAT) in clinical electroanatomic mapping'
  },
  apd: {
    title: 'Action potential duration (ms)',
    content: `Per beat, from activation (v rising through 0.5) to the moment v falls below 0.1 (close to APD90). The same definition is used in the Cell and Arrhythmia tabs.`,
    physiological: 'Comparable to APD90 measured in experiments'
  },
  wavelengthErp: {
    title: 'Wavelength with the ERP = conduction velocity × ERP (cells)',
    content: `The same product, with the effective refractory period (ERP) instead of the APD. The ERP comes from one cell with the same parameters, measured as in the Cell tab: one S1 from rest, then an S2 (both amplitude 1.0 for 1 ms); the ERP is the shortest S1-S2 interval that gives a full action potential. In this model the ERP is longer than the APD: the APD ends at v = 0.1, but the gate h must recover further before a stimulus can fire the cell again. So CV × ERP is longer than CV × APD. Textbooks use both: the APD version is easier to measure, the ERP version is closer to what a returning wave runs into. Neither is exact in tissue: a wavefront excites a cell with the current from its neighbours, not with a 1.0 pulse, and both values are for the first beat from rest (at faster rates both shorten, see restitution).`,
    physiological: 'Clinically the refractory period is measured with extrastimuli (S1-S2) at the catheter, so wavelength estimates in patients use the ERP.'
  },
  pseudoEcg: {
    title: 'Pseudo-ECG (Advanced)',
    content: `The potential at one electrode above the sheet, from the voltage gradients in the tissue: φ = −Σ ∇v · ∇(1/r), r the distance to the electrode (arbitrary units). Upward means an activation front moving towards the electrode, as in a clinical lead; a front moving away gives a downward deflection. Where all tissue is at rest or all excited there is no gradient and the trace is flat. Measured with the electrode above the middle of the right edge, 10 cells up, a planar wave from the left: at D 2 a positive QRS (0-65 ms), a flat ST segment and a negative T wave; QT 225 ms for the Normal cell, 345 ms for Long APD, 155 ms for Short APD. With the same APD everywhere repolarization follows activation towards the electrode, so the T wave is opposite to the QRS. It turns upright only when the cells near the electrode repolarize first by more than the activation delay: τ_close 120 ms on the left and 50 ms on the right does it, 100 to 60 ms barely. At D 0.1 the wave needs 320 ms to cross the sheet, longer than the APD, so QRS and T overlap.`,
    physiological: 'In the heart the QRS (about 100 ms) is much shorter than the action potential (about 300 ms), so the ST segment is flat. The normal upright T wave means the last-activated tissue (the epicardium) repolarizes first; T wave inversion can mean that this gradient is lost or reversed.'
  },
  wavelength: {
    title: 'Wavelength = conduction velocity × APD (cells)',
    content: `The length of tissue that is still excited or refractory behind a wavefront. It is the conduction velocity (a tissue property, set mainly by D) times the APD (a cell property, set mainly by τ_close). A reentry circuit must be longer than the wavelength, or the wave runs into its own refractory tail and dies out. The grid is 100 cells wide, so a wavelength close to or above 100 cells leaves no room for reentry here.`,
    physiological: 'A short wavelength (slow conduction, short APD) makes reentry easier. Many antiarrhythmic drugs work by lengthening the APD, and so the wavelength.'
  }
};

export const tissueEducation = {
  basic: {
    title: 'Cardiac tissue propagation',
    content: `
      <p>Electrical activity spreads from cell to cell through gap junctions. Propagation follows a few principles:</p>
      <ul>
        <li>Cells are electrically coupled through low-resistance connections</li>
        <li>Current flows from excited cells into resting neighbours and depolarizes them</li>
        <li>The wavefront moves with a conduction velocity (CV) that depends on coupling and excitability</li>
        <li>Propagation needs enough current from the excited cells (source) to excite the resting cells ahead (sink)</li>
      </ul>
      <p>In the tissue simulation you can see these principles in planar waves, waves spreading from a point, and waves travelling around an obstacle.</p>
    `
  },
  intermediate: {
    title: 'Reaction-diffusion dynamics',
    content: `
      <p>The tissue is a 2D sheet described as a reaction-diffusion system (the monodomain model):</p>
      <div style="background-color: #f8f8f8; padding: 10px; border-radius: 4px; margin: 10px 0;">
        <p>∂v/∂t = D∇²v + J<sub>in</sub>(v,h) + J<sub>out</sub>(v) + J<sub>stim</sub></p>
        <p>where:</p>
        <ul>
          <li>v: normalized membrane voltage</li>
          <li>D: diffusion coefficient, one number for every direction (isotropic)</li>
          <li>∇²: Laplacian operator (spatial second derivative)</li>
          <li>J<sub>in</sub>, J<sub>out</sub>: the Mitchell-Schaeffer currents of each cell; h follows the same gate equation as in the Cell tab</li>
        </ul>
      </div>
      <p>The term D∇²v is the current that flows between neighbouring cells through gap junctions. The other terms are the single-cell dynamics.</p>
      <p>The app solves this on a grid of cells (spacing 1 grid cell) with a 5-point Laplacian and forward Euler time steps. At the tissue edges and around non-conducting cells no current flows (no-flux boundary).</p>
    `
  },
  advanced: {
    title: 'Wave propagation properties',
    content: `
      <ul>
        <li><strong>Conduction velocity (CV):</strong> speed of the wavefront. It rises with coupling (roughly with √D) and with excitability (smaller τ<sub>in</sub>).</li>
        <li><strong>Wavelength:</strong> CV × refractory period (often approximated as CV × APD). It is the length of tissue that is refractory behind the wavefront.</li>
        <li><strong>Source-sink relationship:</strong> the balance between the current that excited cells can supply (source) and the current needed to excite the resting cells ahead (sink).</li>
        <li><strong>Curvature:</strong> a convex front, such as a wave spreading from a small stimulus site, moves more slowly than a flat front, because each excited cell must excite more resting neighbours.</li>
        <li><strong>Restitution:</strong> a premature wave, such as one started by an early S2, has a shorter APD and travels more slowly, because the tissue has not fully recovered.</li>
        <li><strong>Anisotropy:</strong> in real tissue, CV along the fibres is 2-3 times faster than across them. This model is isotropic, so you will not see this here.</li>
      </ul>
      <p>When these properties change, for example through slower conduction or regional differences in APD, the conditions for arrhythmias can arise.</p>
    `
  },
  clinical: {
    title: 'Clinical relevance',
    content: `
      <ul>
        <li><strong>Conduction disorders:</strong></li>
        <ul>
          <li>Bundle branch block: one ventricle is activated late, through slower muscle-to-muscle conduction</li>
          <li>AV block: impaired conduction between atria and ventricles</li>
        </ul>
        <li><strong>Structural heart disease:</strong></li>
        <ul>
          <li>Fibrosis and scar: non-conducting regions that force detours and slow conduction</li>
          <li>Reduced coupling (gap junction remodelling): slower conduction</li>
        </ul>
        <li><strong>Treatment:</strong></li>
        <ul>
          <li>Cardiac resynchronization therapy: restores a more coordinated activation sequence</li>
          <li>Catheter ablation: creates lines of block to interrupt arrhythmia circuits</li>
        </ul>
      </ul>
      <p>This 2D sheet shows the principles behind these conditions, not the anatomy of a real heart.</p>
    `
  }
};

export const tissueModuleQuizQuestions: QuizQuestion[] = [
  {
    question: "You raise the diffusion coefficient D from 0.5 to 2 (four times higher). Roughly how does the conduction velocity change?",
    options: [
      "About four times as fast",
      "About sixteen times as fast",
      "About twice as fast",
      "It does not change"
    ],
    correctIndex: 2,
    explanation: "In a reaction-diffusion model, CV grows roughly with the square root of D. Four times D gives about twice the CV. Compare the activation time at the right edge for both values.",
    difficulty: "basic" as const
  },
  {
    question: "In an activation-time map, the isochrones are close together in one region. What does that mean?",
    options: [
      "Conduction is slow there",
      "Conduction is fast there",
      "The tissue there is not excitable",
      "The APD is long there"
    ],
    correctIndex: 0,
    explanation: "Isochrones are lines of equal activation time. If they are close together, the wave needs a lot of time to cover a short distance, so conduction is slow.",
    difficulty: "basic" as const
  },
  {
    question: "A planar wave meets a circular non-conducting obstacle. What happens?",
    options: [
      "The wave stops at the obstacle",
      "The obstacle starts a new wave",
      "The wave passes through the obstacle with a delay",
      "The wave splits, travels around both sides and joins again behind the obstacle"
    ],
    correctIndex: 3,
    explanation: "Cells inside the obstacle do not conduct, so the wave must go around it. The two halves meet behind it, and the tissue there is activated later. Look at the activation-time map with the obstacle enabled.",
    difficulty: "intermediate" as const
  },
  {
    question: "A wave spreading from a small S2 site moves more slowly at first than a planar wave. Why?",
    options: [
      "S2 is always weaker than S1",
      "Each excited cell on a convex front must excite more resting neighbours (source-sink mismatch)",
      "The tissue in the centre has a lower D",
      "Small stimuli give a shorter APD"
    ],
    correctIndex: 1,
    explanation: "On a convex front, a small group of excited cells (source) must depolarize a larger number of resting cells (sink). This slows the front until it becomes flatter. If the source is too small, the wave fails.",
    difficulty: "intermediate" as const
  },
  {
    question: "You enable the repolarization gradient with τ_close lower on the left than on the right. Where is the APD longest?",
    options: [
      "On the right",
      "On the left",
      "In the middle",
      "The APD is the same everywhere"
    ],
    correctIndex: 0,
    explanation: "APD scales with τ_close, so the side with the larger τ_close has the longer APD. Coupling between cells smooths the gradient a little. Check it in the APD map.",
    difficulty: "intermediate" as const
  },
  {
    question: "In the reaction-diffusion equation, what does the term D∇²v represent?",
    options: [
      "The action potential of each single cell",
      "The external stimulus current",
      "Current flowing between neighbouring cells through gap junctions",
      "The membrane capacitance"
    ],
    correctIndex: 2,
    explanation: "D∇²v is the net current that a cell receives from its neighbours. It depends on the voltage differences with those neighbours. In real tissue this current flows through gap junctions.",
    difficulty: "advanced" as const
  }
];
