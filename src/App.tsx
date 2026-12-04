import React, { useEffect, useMemo, useState } from 'react';
import { Provider } from 'react-redux';
import { store } from './store';
import './App.css';

// Import models for simulation
import { 
  applyStimulus, 
  DEFAULT_MS_PARAMS 
} from './models/MitchellSchaefferModel';

// Import components
import ActionPotentialPlot from './components/Cell/ActionPotentialPlot';
import CellModule from './components/Cell/CellModule';
import TissueModule from './components/Tissue/TissueModule';
import ArrhythmiaModule from './components/Arrhythmia/ArrhythmiaModule';
import ModelModule from './components/Model/ModelModule';
import { decodeShareHash, isShareHash, shareLoadAction } from './utils/shareLink';
import AdvancedToggle from './components/common/AdvancedToggle';
import { setAdvanced } from './store/slices/uiSlice';

// Application tabs
enum AppTab {
  HOME = 'home',
  MODEL = 'model',
  CELL = 'cell',
  TISSUE = 'tissue',
  ARRHYTHMIA = 'arrhythmia',
  ABOUT = 'about',
}

function App() {
  // State for tab navigation
  const [activeTab, setActiveTab] = useState<AppTab>(AppTab.HOME);
  const [shareNotice, setShareNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Open a shared link (#s=...): load its settings into its tab, then remove the hash,
  // so the address bar does not keep showing settings that may change later
  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash;
      // #model opens the Model tab (used by the class slides)
      if (hash === '#model') {
        setActiveTab(AppTab.MODEL);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        return;
      }
      // #adv switches on Advanced mode (#model-adv also opens the Model tab)
      if (hash === '#adv' || hash === '#model-adv') {
        store.dispatch(setAdvanced(true));
        if (hash === '#model-adv') setActiveTab(AppTab.MODEL);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        return;
      }
      if (!isShareHash(hash)) return;
      const { payload, adjusted } = decodeShareHash(hash);
      if (payload) {
        store.dispatch(shareLoadAction(payload));
        if (payload.advanced) store.dispatch(setAdvanced(true));
        setActiveTab(payload.tab as AppTab);
        setShareNotice({
          ok: true,
          text:
            'Settings loaded from a shared link. Press Run Simulation to see the results.' +
            (adjusted.length > 0 ? ' Some values were outside the allowed range and were adjusted.' : '')
        });
      } else {
        setShareNotice({
          ok: false,
          text: 'This link could not be read (it may be damaged or made by another version of the app), so its settings were not loaded.'
        });
      }
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);
  
  // Run a simple simulation for initial display
  const initialSimulation = useMemo(() => applyStimulus(
    DEFAULT_MS_PARAMS,
    1.0,    // stimulus amplitude (normalized voltage per ms)
    1.0,    // stimulus duration (ms)
    5.0,    // stimulus start time (ms)
    400     // simulated time (ms): long enough for a full action potential
  ), []);
  
  // Render appropriate content based on active tab
  const renderContent = () => {
    switch(activeTab) {
      case AppTab.HOME:
        return (
          <div className="flex flex-col items-center p-8">
            <h2 className="text-2xl font-bold mb-4">Welcome to the Cardiac Electrophysiology Learning Platform</h2>
            <p className="text-lg mb-6">
              This interactive application helps you understand cardiac electrophysiology concepts through
              visualization and simulation.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 w-full max-w-6xl">
              {/* Module cards */}
              <div 
                className="bg-white rounded-lg shadow-lg p-6 cursor-pointer hover:shadow-xl transition-shadow"
                onClick={() => setActiveTab(AppTab.MODEL)}
              >
                <h3 className="text-xl font-semibold text-primary mb-2">The Model</h3>
                <p>The two equations behind every simulation, term by term, with an interactive phase plane.</p>
              </div>
              <div 
                className="bg-white rounded-lg shadow-lg p-6 cursor-pointer hover:shadow-xl transition-shadow"
                onClick={() => setActiveTab(AppTab.CELL)}
              >
                <h3 className="text-xl font-semibold text-primary mb-2">Single Cell Electrophysiology</h3>
                <p>See how a single cardiac cell produces an action potential and how each model parameter shapes it.</p>
              </div>
              <div 
                className="bg-white rounded-lg shadow-lg p-6 cursor-pointer hover:shadow-xl transition-shadow"
                onClick={() => setActiveTab(AppTab.TISSUE)}
              >
                <h3 className="text-xl font-semibold text-primary mb-2">Tissue Propagation</h3>
                <p>Visualize how electrical signals propagate through cardiac tissue.</p>
              </div>
              <div 
                className="bg-white rounded-lg shadow-lg p-6 cursor-pointer hover:shadow-xl transition-shadow"
                onClick={() => setActiveTab(AppTab.ARRHYTHMIA)}
              >
                <h3 className="text-xl font-semibold text-primary mb-2">Arrhythmia Mechanisms</h3>
                <p>Investigate mechanisms behind cardiac arrhythmias like conduction block and reentry.</p>
              </div>
            </div>
            <div className="mt-8 w-full max-w-5xl">
              <h3 className="text-xl font-semibold mb-4">Preview:</h3>
              <div className="bg-white rounded-lg shadow-lg p-4">
                <ActionPotentialPlot 
                  data={initialSimulation}
                  width={800}
                  height={400}
                  highlightPhases={true}
                />
              </div>
            </div>
          </div>
        );
        
      case AppTab.MODEL:
        return <ModelModule />;

      case AppTab.CELL:
        return <CellModule />;
        
      case AppTab.TISSUE:
        return <TissueModule />;
        
      case AppTab.ARRHYTHMIA:
        return <ArrhythmiaModule />;
        
      case AppTab.ABOUT:
        return (
          <div className="p-4">
            <h2 className="text-2xl font-bold mb-4">About This Platform</h2>
            <div className="bg-white rounded-lg shadow-lg p-6">
              <h3 className="text-xl font-semibold mb-3">Purpose</h3>
              <p className="mb-4">
                This app helps students learn cardiac electrophysiology by running small simulations
                of a single cell, a 2D sheet of tissue, and reentry. Change a parameter and see what happens.
              </p>

              <h3 className="text-xl font-semibold mb-3">Models</h3>
              <ul className="list-disc pl-6 mb-4">
                <li>
                  Cell: the Mitchell-Schaeffer model (2003), with two variables: the normalized voltage v
                  and the gate h of the inward current. The Model tab shows its equations term by term.
                </li>
                <li>
                  Tissue and arrhythmia: a 2D monodomain reaction-diffusion model, solved with forward Euler
                  time steps and a 5-point Laplacian. No current flows across the tissue edges or into
                  non-conducting cells (fibrosis, obstacle).
                </li>
                <li>
                  τ_close is 80 ms by default (150 ms in the paper). It is the main control of action
                  potential duration, and the shorter value lets reentry fit on the grid.
                </li>
                <li>Presets change the model parameters to mimic conditions such as a long or short APD.</li>
              </ul>

              <h3 className="text-xl font-semibold mb-3">Advanced mode</h3>
              <p className="mb-4">
                The Advanced switch in the header adds tools for a master-level course: in the Cell tab a
                train of S1 pulses and a restitution tool (APD against diastolic interval, with the slope and
                the effective refractory period), and in the Model tab the gate as a two-state channel, a
                comparison with Hodgkin–Huxley, which measurement tells you which parameter, and how the
                app's quantities translate to openCARP. With the switch off, the app is unchanged.
              </p>

              <h3 className="text-xl font-semibold mb-3">Units and limitations</h3>
              <ul className="list-disc pl-6 mb-4">
                <li>Time is in ms. Voltage is normalized from 0 (rest) to 1 (peak). Space is in grid cells.</li>
                <li>
                  The model is phenomenological: it has no separate Na+, Ca2+ or K+ currents. Links to real
                  ion channels, drugs and channelopathies are analogies.
                </li>
                <li>The tissue is an isotropic, flat 2D sheet: no fibre direction and no anatomy.</li>
              </ul>

              <h3 className="text-xl font-semibold mb-3">Educational Context</h3>
              <p className="mb-4">
                This app is a simple alternative to research tools such as openCARP. It aims at clear
                concepts, not at biophysical detail.
              </p>

              <h3 className="text-xl font-semibold mb-3">Technical Details</h3>
              <p className="mb-4">
                Built with React, TypeScript and D3. The simulations run in your browser, in a Web Worker,
                so the page stays responsive.
              </p>

              <h3 className="text-xl font-semibold mb-3">Reference</h3>
              <p className="mb-4">
                Mitchell CC, Schaeffer DG. A two-current model for the dynamics of cardiac membrane.
                Bulletin of Mathematical Biology 2003;65:767-793.
              </p>

              <h3 className="text-xl font-semibold mb-3">Source</h3>
              <p className="mb-4">
                The source code for this application is available on GitHub at <a href="https://github.com/m-cluitmans/EP-simulator">https://github.com/m-cluitmans/EP-simulator</a>.
              </p>
            </div>
          </div>
        );
        
      default:
        return <div>Select a module to begin exploring</div>;
    }
  };
  
  return (
    <Provider store={store}>
      <div className="min-h-screen bg-background">
        {/* Header */}
        <header className="bg-primary text-white p-4 shadow-md">
          <div className="container mx-auto flex flex-col md:flex-row justify-between items-center">
            <div className="flex flex-col">
              <h1 
                className="text-2xl font-bold cursor-pointer"
                onClick={() => setActiveTab(AppTab.HOME)}
              >
                Cardiac Electrophysiology Platform
              </h1>
            </div>
            
            {/* Navigation */}
            <nav className="flex space-x-4 mt-4 md:mt-0">
              <button 
                className={`px-4 py-2 rounded transition-colors ${activeTab === AppTab.MODEL ? 'bg-white text-primary' : 'text-white hover:bg-blue-700'}`}
                onClick={() => setActiveTab(AppTab.MODEL)}
              >
                Model
              </button>
              <button 
                className={`px-4 py-2 rounded transition-colors ${activeTab === AppTab.CELL ? 'bg-white text-primary' : 'text-white hover:bg-blue-700'}`}
                onClick={() => setActiveTab(AppTab.CELL)}
              >
                Cell
              </button>
              <button 
                className={`px-4 py-2 rounded transition-colors ${activeTab === AppTab.TISSUE ? 'bg-white text-primary' : 'text-white hover:bg-blue-700'}`}
                onClick={() => setActiveTab(AppTab.TISSUE)}
              >
                Tissue
              </button>
              <button 
                className={`px-4 py-2 rounded transition-colors ${activeTab === AppTab.ARRHYTHMIA ? 'bg-white text-primary' : 'text-white hover:bg-blue-700'}`}
                onClick={() => setActiveTab(AppTab.ARRHYTHMIA)}
              >
                Arrhythmia
              </button>
              <button 
                className={`px-4 py-2 rounded transition-colors ${activeTab === AppTab.ABOUT ? 'bg-white text-primary' : 'text-white hover:bg-blue-700'}`}
                onClick={() => setActiveTab(AppTab.ABOUT)}
              >
                About
              </button>
              <div className="flex items-center pl-2 border-l border-white/40">
                <AdvancedToggle />
              </div>
            </nav>
          </div>
        </header>
        
        {/* Main content */}
        <main className="container mx-auto py-4">
          {shareNotice && (
            <div
              role="status"
              className={`mx-4 mb-2 px-3 py-2 rounded text-sm flex justify-between items-start gap-3 ${
                shareNotice.ok ? 'bg-blue-50 text-blue-800 border border-blue-200' : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              <span>{shareNotice.text}</span>
              <button type="button" aria-label="Close" className="font-bold" onClick={() => setShareNotice(null)}>
                ×
              </button>
            </div>
          )}
          {renderContent()}
        </main>
        
        {/* Footer */}
        <footer className="bg-gray-100 p-4 border-t">
          <div className="container mx-auto text-center text-gray-600">
            <p>Cardiac Electrophysiology Learning Platform &copy; {new Date().getFullYear()}</p>
            <p className="text-sm mt-1">
              Created for educational purposes in biomedical engineering and medical sciences.
            </p>
            <p className="text-sm font-semibold mt-2 text-yellow-600">
              Warning: This app is fully AI-generated, not human-verified, and may contain mistakes
            </p>
          </div>
        </footer>
      </div>
    </Provider>
  );
}

export default App;
