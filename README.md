# Cardiac electrophysiology simulator

A browser app for teaching cardiac electrophysiology to students in biomedical engineering, systems biology and medicine. It runs small simulations of a single cardiac cell, a 2D sheet of tissue, and reentry, so students can change a parameter and see what happens.

*Warning: this project was fully developed by AI, and its code is not human-verified. Use at your own risk.*

An example deployment: [epsimulator.grantorai.com](https://epsimulator.grantorai.com/).

It is meant as a simple alternative to research tools such as openCARP. It aims at clear concepts, not at biophysical detail.

## Modules

- **Cell:** one cell's action potential. Change the model parameters and the stimulus, give a premature S2 stimulus, and see the APD, the upstroke and the gate variable h. Presets show a normal cell and variants with slow conduction, long APD, short APD and reduced excitability.
- **Tissue:** propagation in a 2D sheet. Shows voltage, activation-time and APD maps, and the action potential of any cell you click. You can set the coupling (diffusion coefficient), an S1-S2 protocol with a chosen S2 location, a circular obstacle (centre and radius), and a left-to-right repolarization gradient.
- **Arrhythmia:** reentry with an S1-S2 protocol. S1 is a planar wave from the left edge; S2 is given behind it at a chosen coupling interval and location. You can add fibrosis (diffuse, patchy, compact or a circular scar) and a repolarization gradient. The app reports the actual fibrotic fraction, activation times and APD per beat for each cell, and flags reentry and unidirectional block.

Each module has short background texts and a self-assessment quiz.

## Model

- **Cell model:** Mitchell-Schaeffer (2003). Two variables: the normalized voltage v and a gate h of the inward current.
  - dv/dt = h·v²·(1−v)/τ_in − v/τ_out + J_stim
  - dh/dt = (1−h)/τ_open if v < v_gate, otherwise −h/τ_close
- **Tissue:** monodomain reaction-diffusion, ∂v/∂t = D∇²v + (cell model), on a square grid. Forward Euler time stepping, 5-point Laplacian, no-flux boundaries at the tissue edges and around non-conducting cells (fibrosis, obstacle). Non-conducting cells are not simulated.
- **Stimulus:** a current added to dv/dt during the pulse, in all three modules.
- **Measurements:** activation time is when v rises through 0.5. APD runs from activation to the moment v falls below 0.1 (close to APD90). Both are measured per beat, the same way in every module.
- **τ_close = 80 ms by default.** The 2003 paper uses 150 ms. In this model APD ≈ τ_close · ln(τ_out / (4·τ_in)), so τ_close is the main APD control. The shorter value shortens the APD, and with it the wavelength, so that reentry fits on the grid of the Arrhythmia tab.
- **Simulations** run in a Web Worker, so the page stays responsive and runs can be cancelled.

## Units

- Time in ms (the model's time constants are in ms).
- Voltage normalized from 0 (rest) to 1 (peak). There are no mV.
- Space in grid cells (spacing 1). D is in grid cells² per ms.

## Limitations

- The model is phenomenological. It has no separate Na+, Ca2+ or K+ currents. Links to real ion channels, drugs and channelopathies are analogies.
- The tissue is isotropic: conduction is equally fast in every direction. Real myocardium conducts faster along the fibres.
- The tissue is a flat 2D sheet with no anatomy and no conduction system.
- Fibrotic cells are fully non-conducting. Fibroblast-myocyte coupling and partial coupling are not modelled.
- Voltage is normalized, so values cannot be compared directly with measured potentials.

## Run, build, deploy

Requires Node.js and npm.

```
npm install      # install dependencies
npm start        # development server at http://localhost:3000
npm run build    # production build in build/
```

`build/` is a static site. Deploy it by copying its contents to the web root served by nginx (or any static file server).

## Project structure

```
src/
├── components/   React components per module (Cell, Tissue, Arrhythmia, Shared)
├── data/         educational texts, tooltips and quiz questions
├── models/       Mitchell-Schaeffer cell, tissue and arrhythmia models
├── workers/      Web Worker that runs the simulations
├── hooks/        simulation hook
└── store/        Redux store and slices
```

Built with React, TypeScript, Redux Toolkit, Tailwind CSS and D3.

## Reference

Mitchell CC, Schaeffer DG. A two-current model for the dynamics of cardiac membrane. *Bulletin of Mathematical Biology* 2003;65:767-793.
