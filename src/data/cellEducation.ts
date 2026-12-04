import { QuizQuestion } from './quizzes';

// Units used throughout the app: time in ms, voltage v and gate h normalized (0-1, no mV).
// The Mitchell-Schaeffer (MS) model has one gated inward current and one ungated outward
// current. Links to real ion channels below are analogies: they name the closest real
// counterpart, not a one-to-one mapping.

export const cellParameterTooltips = {
  tau_in: {
    title: 'τ_in (tau in, ms)',
    content: `Sets the speed of the upstroke. The inward current J_in is divided by τ_in, so a smaller τ_in gives a larger inward current and a steeper upstroke. A larger τ_in makes the cell less excitable: it needs a stronger stimulus, and in tissue the wave conducts more slowly. A larger τ_in also shortens the action potential, because APD ≈ τ_close · ln(τ_out / (4·τ_in)).`,
    physiological: 'Closest analogue: the size of the fast Na+ current (I_Na). Na+ channel block or loss of Na+ channel function corresponds to a larger τ_in.'
  },
  tau_out: {
    title: 'τ_out (tau out, ms)',
    content: `Sets the size of the outward current J_out = −v/τ_out. A larger τ_out means less outward current. APD grows with τ_out, but only with its logarithm: doubling τ_close lengthens the APD more than doubling τ_out. τ_out also affects excitability: with less outward current, a smaller stimulus is enough.`,
    physiological: 'Closest analogue: the total outward K+ current (I_Kr, I_Ks, I_K1). Unlike real K+ currents, J_out has no gate and does not change over time.'
  },
  tau_open: {
    title: 'τ_open (tau open, ms)',
    content: `Time constant with which the gate h recovers (opens) while v is below v_gate, after the action potential. A larger τ_open means slower recovery: a premature S2 needs a longer interval to capture, and at a given interval it gives a shorter action potential. τ_open does not change the first action potential.`,
    physiological: 'Closest analogue: recovery from inactivation of the inward current (mainly Na+ channels) after repolarization. It sets refractoriness and APD restitution.'
  },
  tau_close: {
    title: 'τ_close (tau close, ms)',
    content: `Time constant with which the gate h closes while v is above v_gate, i.e. during the action potential. As h falls, the inward current can no longer balance the outward current and the cell repolarizes. This makes τ_close the main control of action potential duration: APD ≈ τ_close · ln(τ_out / (4·τ_in)), so APD scales roughly in proportion to τ_close. The app uses 80 ms by default (the 2003 paper uses 150 ms) so that the reentry wavelength fits on the grid.`,
    physiological: 'No single real channel. In the model, the slow closing of h during the plateau does the job that, in a real cell, is done by slow inactivation of the plateau inward currents (L-type Ca2+, late Na+) together with the slow rise of the K+ currents. Treat it as an analogy.'
  },
  v_gate: {
    title: 'v_gate (gate switching voltage)',
    content: `The voltage at which the gate h switches between its two time constants: above v_gate it closes with τ_close, below v_gate it recovers with τ_open. It is not the excitation threshold. A resting cell is excited once v rises above roughly τ_in/τ_out (about 0.05 with default values), which is below v_gate. Changing v_gate hardly changes the first action potential; it mainly shifts the moment during repolarization at which recovery starts, which you can see in the response to an early S2.`,
    physiological: 'No direct counterpart. It is a switch in the model that decides whether the inward-current gate is inactivating or recovering. Real gates change gradually with voltage.'
  }
};

export const cellMeasurementTooltips = {
  di: {
    title: 'Diastolic interval (DI, ms)',
    content: `Time from the end of the previous beat (v below 0.1) to the upstroke of this one (v above 0.5): how long the cell had to recover. The APD of a beat depends on the DI before it (restitution).`,
  },
  apd: {
    title: 'Action potential duration (APD, ms)',
    content: `Measured per beat, from activation (v rising through 0.5) to the moment v falls back below 0.1. This is close to APD90. The Tissue and Arrhythmia tabs use the same definition.`,
    physiological: 'Comparable to APD90 in experiments, and related to the QT interval on the ECG.'
  },
  upstroke: {
    title: 'Maximum upstroke velocity (dv/dt max, per ms)',
    content: `The steepest rise of v during the upstroke, in normalized voltage per ms. It falls when τ_in is increased.`,
    physiological: 'Comparable to dV/dt max, an index of available Na+ current.'
  }
};

export const actionPotentialEducation = {
  basic: {
    title: 'Action potential basics',
    content: `
      <p>An action potential is a rapid rise and slower return of the membrane potential in an excitable cell such as a cardiac myocyte. The ventricular action potential has five phases:</p>
      <ol>
        <li><strong>Phase 0:</strong> rapid depolarization (upstroke)</li>
        <li><strong>Phase 1:</strong> early, partial repolarization (notch)</li>
        <li><strong>Phase 2:</strong> plateau</li>
        <li><strong>Phase 3:</strong> repolarization</li>
        <li><strong>Phase 4:</strong> resting potential</li>
      </ol>
      <p>The Mitchell-Schaeffer model reproduces the upstroke, a slowly declining plateau, a fast final repolarization and a stable rest. It has no phase 1 notch. Voltage is normalized: 0 is rest, 1 is the peak. Time is in ms.</p>
      <p>The app measures APD per beat, from v rising through 0.5 to v falling below 0.1 (close to APD90).</p>
    `
  },
  intermediate: {
    title: 'Ion channels and currents',
    content: `
      <p>In a real cell, each phase is carried by different currents:</p>
      <ul>
        <li><strong>Phase 0:</strong> voltage-gated Na+ channels open; Na+ flows in (I<sub>Na</sub>)</li>
        <li><strong>Phase 1:</strong> transient outward K+ current (I<sub>to</sub>)</li>
        <li><strong>Phase 2:</strong> balance between inward Ca2+ current (I<sub>Ca,L</sub>) and outward K+ currents</li>
        <li><strong>Phase 3:</strong> delayed rectifier K+ currents (I<sub>Kr</sub>, I<sub>Ks</sub>) and the inward rectifier (I<sub>K1</sub>)</li>
        <li><strong>Phase 4:</strong> held mainly by I<sub>K1</sub>; the Na+/K+ pump keeps the ion gradients</li>
      </ul>
      <p>The Mitchell-Schaeffer model lumps all of these into two currents: one inward current J<sub>in</sub>, gated by h, and one outward current J<sub>out</sub> without a gate. J<sub>in</sub> drives the upstroke and holds up the plateau. As h slowly closes during the plateau, J<sub>in</sub> shrinks until J<sub>out</sub> wins and the cell repolarizes. So in this model the inactivation of the inward current, not the outward current, decides when repolarization starts.</p>
    `
  },
  advanced: {
    title: 'Mitchell-Schaeffer model equations',
    content: `
      <p>The Mitchell-Schaeffer model (Mitchell and Schaeffer, 2003) is a phenomenological model with two variables:</p>
      <div style="background-color: #f8f8f8; padding: 10px; border-radius: 4px; margin: 10px 0;">
        <p>dv/dt = J<sub>in</sub> + J<sub>out</sub> + J<sub>stim</sub></p>
        <p>where:</p>
        <ul>
          <li>J<sub>in</sub> = h · v² · (1 − v) / τ<sub>in</sub> (gated inward current)</li>
          <li>J<sub>out</sub> = −v / τ<sub>out</sub> (outward current, no gate)</li>
          <li>J<sub>stim</sub> = the stimulus current, applied during the pulse</li>
        </ul>
        <p>dh/dt = (1 − h) / τ<sub>open</sub> if v &lt; v<sub>gate</sub>, otherwise −h / τ<sub>close</sub></p>
      </div>
      <p>Variables:</p>
      <ul>
        <li><strong>v:</strong> normalized membrane voltage (0 to 1)</li>
        <li><strong>h:</strong> gate of the inward current (0 = closed, 1 = fully available)</li>
      </ul>
      <p>Two results from the paper explain most of what you see:</p>
      <ul>
        <li>The cell can only fire when h is above h<sub>min</sub> = 4·τ<sub>in</sub>/τ<sub>out</sub>. Below that, the inward current can never exceed the outward current.</li>
        <li>APD ≈ τ<sub>close</sub> · ln(τ<sub>out</sub> / (4·τ<sub>in</sub>)). APD scales with τ<sub>close</sub>, and only with the logarithm of τ<sub>out</sub> and τ<sub>in</sub>. This is an approximation; the measured APD is somewhat longer.</li>
      </ul>
      <p>The time constants are in ms. Each parameter controls one feature of the action potential, which makes the model easy to explore. The link to real ion channels is an analogy.</p>
      <p>The <strong>Model</strong> tab shows these equations colour-coded term by term, one action potential phase by phase, and an interactive phase plane.</p>
    `
  },
  clinical: {
    title: 'Clinical relevance',
    content: `
      <p>Drugs and genetic channel disorders change specific currents. The model has no separate Na+, Ca2+ or K+ channels, so it can only show the closest analogue:</p>
      <ul>
        <li><strong>Class I drugs</strong> block Na+ channels. Closest analogue: larger τ<sub>in</sub>. The upstroke slows, the cell needs a stronger stimulus, and conduction slows in tissue. In this model the APD also shortens.</li>
        <li><strong>Class III drugs</strong> block K+ channels. Closest analogue: larger τ<sub>out</sub> (less outward current). APD lengthens, but only with the logarithm of τ<sub>out</sub>; for a large prolongation, also raise τ<sub>close</sub>.</li>
        <li><strong>Long QT syndrome</strong> means prolonged repolarization: loss of K+ current in LQT1 and LQT2, extra late Na+ current in LQT3. Closest analogue: longer APD, through a larger τ<sub>close</sub> and/or τ<sub>out</sub>.</li>
        <li><strong>Brugada syndrome</strong> is often caused by loss of Na+ channel function (SCN5A). Closest analogue: larger τ<sub>in</sub>. The model cannot show the regional (right ventricular epicardial) mechanism or the ECG pattern.</li>
      </ul>
      <p>The model cannot show drug selectivity, rate-dependent block or early afterdepolarizations.</p>
    `
  }
};

export const cellModuleQuizQuestions: QuizQuestion[] = [
  {
    question: "Which parameter mainly sets the speed of the upstroke?",
    options: [
      "τ_out",
      "τ_in",
      "τ_open",
      "v_gate"
    ],
    correctIndex: 1,
    explanation: "The inward current J_in is divided by τ_in. A smaller τ_in gives a larger inward current and a steeper upstroke. Try τ_in at its lowest and highest value and compare the upstroke.",
    difficulty: "basic" as const
  },
  {
    question: "You double τ_close (for example from 80 to 160 ms) and keep the other parameters. What happens to the APD?",
    options: [
      "It increases by about 10%",
      "It does not change",
      "It decreases",
      "It almost doubles"
    ],
    correctIndex: 3,
    explanation: "APD ≈ τ_close · ln(τ_out / (4·τ_in)), so the APD scales roughly in proportion to τ_close. The h gate closes more slowly, so the inward current holds up the plateau for longer.",
    difficulty: "basic" as const
  },
  {
    question: "You double τ_out (for example from 6 to 12 ms) and keep the other parameters. What happens to the APD?",
    options: [
      "It increases, but less than when you double τ_close",
      "It doubles",
      "It decreases",
      "It does not change"
    ],
    correctIndex: 0,
    explanation: "APD depends on τ_out only through a logarithm: APD ≈ τ_close · ln(τ_out / (4·τ_in)). Doubling τ_out adds a fixed amount (τ_close · ln 2 in this approximation), while doubling τ_close nearly doubles the APD. τ_close is the main APD control in this model.",
    difficulty: "intermediate" as const
  },
  {
    question: "Which parameter sets how fast the cell recovers after an action potential, so that a premature S2 can capture again?",
    options: [
      "τ_in",
      "v_gate",
      "τ_open",
      "S2 duration"
    ],
    correctIndex: 2,
    explanation: "τ_open is the time constant of recovery of the gate h after repolarization. With a larger τ_open, S2 needs a longer interval to capture, and at a given interval it gives a shorter action potential. Use an S2 amplitude close to the threshold: a very strong S2 pushes v up by itself.",
    difficulty: "intermediate" as const
  },
  {
    question: "What does v_gate do in the Mitchell-Schaeffer model?",
    options: [
      "It sets the excitation threshold",
      "It sets the peak voltage of the action potential",
      "It sets the resting potential",
      "It sets the voltage at which the gate h switches from recovering to closing"
    ],
    correctIndex: 3,
    explanation: "Above v_gate, h closes with τ_close; below it, h recovers with τ_open. It is not the excitation threshold: a resting cell is excited once v exceeds roughly τ_in/τ_out (about 0.05 with default values).",
    difficulty: "intermediate" as const
  },
  {
    question: "Class III drugs block K+ channels. Which change in the model is the closest analogue, and what does it do?",
    options: [
      "Increase τ_in: slower upstroke",
      "Increase τ_out: less outward current, longer APD",
      "Decrease τ_open: faster recovery",
      "Decrease τ_out: shorter APD"
    ],
    correctIndex: 1,
    explanation: "J_out = −v/τ_out stands for the outward K+ currents, so less K+ current means a larger τ_out. The APD lengthens, though only with the logarithm of τ_out. The model has no separate K+ channels, so this is an analogue, not a drug model.",
    difficulty: "advanced" as const
  }
];

export const stimulusParameterTooltips = {
  train: {
    title: 'Pacing train (Advanced)',
    content: `Give a series of S1 pulses at a fixed interval instead of one. Watch the APD change from beat to beat until it settles (steady state), and at short intervals alternate (alternans) or skip beats (2:1 block).`,
  },
  trainBcl: {
    title: 'Basic cycle length (BCL, ms)',
    content: `Time between the starts of two S1 pulses. A BCL of 1000 ms is 60 beats per minute; 400 ms is 150 per minute.`,
  },
  amplitude: {
    title: 'Stimulus amplitude',
    content: `Size of the stimulus current, added to dv/dt during the pulse (normalized voltage per ms). The charge delivered is amplitude × duration. A larger value excites the cell more easily.`,
    physiological: 'Corresponds to the stimulus current in an experiment or from a pacing device'
  },
  duration: {
    title: 'Stimulus duration (ms)',
    content: `How long the stimulus is applied. A longer pulse delivers more charge.`,
    physiological: 'Corresponds to the pulse width of a pacing device'
  },
  startTime: {
    title: 'Start time (ms)',
    content: `When the stimulus is applied, counted from the start of the simulation.`,
    physiological: 'Corresponds to the timing of electrical stimulation'
  }
};

export const s2StimulusTooltips = {
  s2Enabled: {
    title: 'S2 stimulus (premature stimulus)',
    content: `Adds a second stimulus to study refractoriness. The S1-S2 protocol applies a conditioning stimulus (S1) and then a premature stimulus (S2) at a chosen coupling interval.`,
    physiological: 'Used in electrophysiology studies to measure refractory periods and to test whether arrhythmias can be induced'
  },
  s2Amplitude: {
    title: 'S2 amplitude',
    content: `Strength of the S2 stimulus. A stronger S2 can capture a little earlier, while the cell is still partly recovered. While h is below 4·τ_in/τ_out, no S2 gives a real action potential: v rises during the pulse and falls back at once. Use an amplitude close to the threshold to see refractoriness clearly.`,
    physiological: 'A stronger stimulus can capture in the relative refractory period, but not in the absolute refractory period'
  },
  s2Duration: {
    title: 'S2 duration (ms)',
    content: `Duration of the S2 pulse. A longer pulse delivers more charge.`,
    physiological: 'Same meaning as the S1 duration'
  },
  s2StartTime: {
    title: 'S2 start time (ms)',
    content: `When S2 is applied, counted from the start of the simulation. The coupling interval is S2 start − S1 start. Too early, and S2 does not capture because the cell is refractory. A little later, S2 gives a shorter action potential (restitution). At long intervals the response is full size again.`,
    physiological: 'Determines whether S2 falls in the absolute or relative refractory period, or after full recovery'
  }
};
