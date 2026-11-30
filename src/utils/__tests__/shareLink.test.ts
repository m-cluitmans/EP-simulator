import {
  SHARE_HASH_PREFIX,
  arrhythmiaShareFromState,
  buildShareUrl,
  cellShareFromState,
  decodeShareHash,
  defaultSettings,
  encodeShareHash,
  shareLoadAction,
  tissueShareFromState
} from '../shareLink';
import cellReducer, { buildCellRequest, updateCellStimulus, updateParameters } from '../../store/slices/cellSlice';
import tissueReducer, {
  buildTissueRequest,
  setObstacle,
  toggleConductionObstacle,
  updateTissueParameters,
  updateTissueStimulus
} from '../../store/slices/tissueSlice';
import arrhythmiaReducer, {
  ArrhythmiaType,
  FibrosisPattern,
  buildArrhythmiaRequest,
  setArrhythmiaType,
  setFibrosisDensity,
  setFibrosisPattern,
  updateS1S2Protocol,
  updateTissueParams
} from '../../store/slices/arrhythmiaSlice';

const init = { type: '@@init' };

/** A hash from a hand-written JSON object (for bad-input tests). */
function rawHash(obj: unknown): string {
  return SHARE_HASH_PREFIX + btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('share links: round trip', () => {
  test('Cell tab: changed settings come back exactly and give the same run request', () => {
    let s = cellReducer(undefined, init);
    s = cellReducer(s, updateParameters({ tau_close: 150, tau_in: 0.45 }));
    s = cellReducer(s, updateCellStimulus({ s2Enabled: true, s2StartTime: 320, timeSpan: 800, amplitude: 0.3 }));
    const hash = encodeShareHash({ tab: 'cell', settings: cellShareFromState(s) });
    const { payload, adjusted } = decodeShareHash(hash);
    expect(adjusted).toEqual([]);
    expect(payload?.tab).toBe('cell');
    const loaded = cellReducer(cellReducer(undefined, init), shareLoadAction(payload!));
    expect(buildCellRequest(loaded)).toEqual(buildCellRequest(s));
  });

  test('Tissue tab: S1-S2, S2 position, obstacle and grid size come back', () => {
    let s = tissueReducer(undefined, init);
    s = tissueReducer(s, updateTissueParameters({ diffusionCoefficient: 0.4, cols: 80 }));
    s = tissueReducer(s, updateTissueStimulus({ protocol: 's1s2', s2StartTime: 385, s2Row: 20, s2Col: 60, s2Size: 30, s2Duration: 5 }));
    s = tissueReducer(s, toggleConductionObstacle());
    s = tissueReducer(s, setObstacle({ row: 70, col: 40, radius: 15 }));
    const { payload, adjusted } = decodeShareHash(encodeShareHash({ tab: 'tissue', settings: tissueShareFromState(s) }));
    expect(adjusted).toEqual([]);
    const loaded = tissueReducer(tissueReducer(undefined, init), shareLoadAction(payload!));
    expect(buildTissueRequest(loaded)).toEqual(buildTissueRequest(s));
  });

  test('Arrhythmia tab: type, protocol and fibrosis come back without loading the type defaults', () => {
    let s = arrhythmiaReducer(undefined, init);
    s = arrhythmiaReducer(s, setArrhythmiaType(ArrhythmiaType.FIBROSIS));
    s = arrhythmiaReducer(s, setFibrosisPattern(FibrosisPattern.COMPACT));
    s = arrhythmiaReducer(s, setFibrosisDensity(0.3));
    s = arrhythmiaReducer(s, updateS1S2Protocol({ couplingInterval: 385, s2Location: { row: 10, col: 50, width: 15, height: 30 } }));
    s = arrhythmiaReducer(s, updateTissueParams({ tau_close: 40 }));
    const { payload, adjusted } = decodeShareHash(encodeShareHash({ tab: 'arrhythmia', settings: arrhythmiaShareFromState(s) }));
    expect(adjusted).toEqual([]);
    const loaded = arrhythmiaReducer(arrhythmiaReducer(undefined, init), shareLoadAction(payload!));
    expect(loaded.selectedArrhythmiaType).toBe(ArrhythmiaType.FIBROSIS);
    expect(buildArrhythmiaRequest(loaded)).toEqual(buildArrhythmiaRequest(s));
  });

  test('the Normal Propagation type (no S2) survives the round trip', () => {
    const s = arrhythmiaReducer(undefined, setArrhythmiaType(ArrhythmiaType.NORMAL));
    const { payload } = decodeShareHash(encodeShareHash({ tab: 'arrhythmia', settings: arrhythmiaShareFromState(s) }));
    const loaded = arrhythmiaReducer(undefined, shareLoadAction(payload!));
    expect(buildArrhythmiaRequest(loaded)).toEqual(buildArrhythmiaRequest(s));
  });

  test('a link with default settings is short; the URL keeps the page path and has a version', () => {
    const hash = encodeShareHash({ tab: 'tissue', settings: defaultSettings('tissue') });
    expect(hash.length).toBeLessThan(40);
    const url = buildShareUrl({ tab: 'cell', settings: defaultSettings('cell') }, { origin: 'https://x.org', pathname: '/EP/', search: '' });
    expect(url.startsWith('https://x.org/EP/#s=')).toBe(true);
    const json = JSON.parse(atob(hash.slice(3).replace(/-/g, '+').replace(/_/g, '/')));
    expect(json.v).toBe(1);
    expect(json.t).toBe('tissue');
  });
});

describe('share links: bad input never throws', () => {
  const bad = [
    '',
    '#',
    '#s=',
    '#s=!!!notbase64',
    '#s=' + 'A'.repeat(5000),
    '#s=bm90IGpzb24', // "not json"
    rawHash([1, 2, 3]),
    rawHash(null),
    rawHash({ v: 2, t: 'cell', s: {} }), // newer version
    rawHash({ t: 'cell', s: {} }), // no version
    rawHash({ v: 1, t: 'home', s: {} }),
    rawHash({ v: 1, t: '__proto__', s: {} })
  ];
  test.each(bad)('%s gives no payload and an error', (hash) => {
    const r = decodeShareHash(hash);
    expect(r.payload).toBeNull();
    expect(typeof r.error).toBe('string');
  });

  test('out-of-range values are clamped to the control ranges and reported', () => {
    const r = decodeShareHash(rawHash({ v: 1, t: 'tissue', s: { D: 50, r: 40, s2r: 99, s2s: 500, tc: -3, dur: 1e9, obR: 2.6 } }));
    const t = r.payload!.settings as any;
    expect(t.params.diffusionCoefficient).toBe(2);
    expect(t.params.rows).toBe(40);
    expect(t.stimulus.s2Row).toBe(39); // inside the 40-row grid
    expect(t.stimulus.s2Size).toBe(30);
    expect(t.params.tau_close).toBe(20);
    expect(t.simulationDuration).toBe(3000);
    expect(t.obstacle.radius).toBe(3); // rounded to whole cells
    expect(r.adjusted).toEqual(expect.arrayContaining(['D', 's2r', 's2s', 'tc', 'dur', 'obR']));
  });

  test('wrong types fall back to the default; unknown fields are ignored', () => {
    const r = decodeShareHash(rawHash({ v: 1, t: 'arrhythmia', s: { ci: 'soon', fp: 'spiral', g: 'yes', a1: null, extra: 7, __proto__x: 1 } }));
    const a = r.payload!.settings as any;
    const d = defaultSettings('arrhythmia');
    expect(a.s1s2Protocol.couplingInterval).toBe(d.s1s2Protocol.couplingInterval);
    expect(a.fibrosisPattern).toBe(FibrosisPattern.NONE);
    expect(a.repolarizationGradient.enabled).toBe(false);
    expect(a.s1s2Protocol.s1Amplitude).toBe(d.s1s2Protocol.s1Amplitude);
    expect(r.adjusted).toEqual(expect.arrayContaining(['ci', 'fp', 'g', 'a1']));
    expect(a.extra).toBeUndefined();
  });

  test('a Cell S2 time beyond the simulated time is pulled inside it', () => {
    const r = decodeShareHash(rawHash({ v: 1, t: 'cell', s: { sp: 300, st2: 900 } }));
    expect((r.payload!.settings as any).stimulus.s2StartTime).toBe(290);
  });
});
