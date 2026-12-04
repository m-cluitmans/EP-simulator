/**
 * Share links: the active tab and that tab's settings (never results) in the URL hash.
 *
 * Format: #s=<base64url of JSON {v: 1, t: tab, s: {field: value}}>. Only fields that
 * differ from the defaults are written, so a link with few changes stays short.
 * Decoding starts from the defaults, ignores unknown fields and clamps every value
 * to its control's range. A bad, damaged or newer-version link never throws: it
 * gives the defaults with a notice.
 */
import { MsCellParams, MS_CELL_PRESETS } from '../models/MitchellSchaefferModel';
import { DEFAULT_TISSUE_PARAMS, DEFAULT_TISSUE_DURATION, MAX_DIFFUSION, MIN_DIFFUSION } from '../models/TissueModel';
import { CellState, CellStimulusSettings, DEFAULT_CELL_STIMULUS, loadCellSettings } from '../store/slices/cellSlice';
import {
  TissueState,
  TissueStimulusSettings,
  ObstacleSettings,
  RepolarizationGradientSettings,
  DEFAULT_TISSUE_STIMULUS,
  DEFAULT_OBSTACLE,
  DEFAULT_TISSUE_GRADIENT,
  MAX_TISSUE_S2_SIZE,
  loadTissueSettings
} from '../store/slices/tissueSlice';
import { PARAM_SLIDERS } from '../components/Shared/CellModelControls';
import {
  ArrhythmiaState,
  ArrhythmiaType,
  FibrosisPattern,
  S1S2Protocol,
  ArrhythmiaGradientSettings,
  initialS1S2Protocol,
  DEFAULT_ARRHYTHMIA_DURATION,
  DEFAULT_FIBROSIS_SEED,
  DEFAULT_SCAR,
  DEFAULT_ISTHMUS,
  IsthmusSettings,
  DEFAULT_ARRHYTHMIA_GRADIENT,
  DEFAULT_INTERVENTION,
  INTERVENTION_KINDS,
  InterventionSettings,
  SHOCK_DURATION,
  loadArrhythmiaSettings
} from '../store/slices/arrhythmiaSlice';
import { CircleRegion, InterventionKind, MAX_INTERVENTIONS } from '../models/ArrhythmiaModel';
import { DEFAULT_ELECTRODE, ELECTRODE_HEIGHT, Electrode, clampElectrode } from '../models/pseudoEcg';

export const SHARE_VERSION = 1;
export const SHARE_HASH_PREFIX = '#s=';
/** Longest hash payload we try to read (a real link is a few hundred characters). */
const MAX_PAYLOAD = 4000;

export type ShareTab = 'cell' | 'tissue' | 'arrhythmia';

/** The Cell tab settings a link carries. */
export interface CellShare {
  params: MsCellParams;
  stimulus: CellStimulusSettings;
}

/** The Tissue tab settings a link carries. */
export interface TissueShare {
  params: MsCellParams & { diffusionCoefficient: number; rows: number; cols: number };
  simulationDuration: number;
  stimulus: TissueStimulusSettings;
  conductionObstacle: boolean;
  obstacle: ObstacleSettings;
  repolarizationGradient: RepolarizationGradientSettings;
  /** Pseudo-ECG electrode (Advanced mode). */
  electrode: Electrode;
}

/** The Arrhythmia tab settings a link carries (the grid is fixed at 100 x 100 there). */
export interface ArrhythmiaShare {
  selectedArrhythmiaType: ArrhythmiaType;
  cell: MsCellParams;
  s1s2Protocol: S1S2Protocol;
  fibrosisPattern: FibrosisPattern;
  fibrosisDensity: number;
  fibrosisSeed: number;
  scar: CircleRegion;
  isthmus: IsthmusSettings;
  repolarizationGradient: ArrhythmiaGradientSettings;
  simulationDuration: number;
  /** Always MAX_INTERVENTIONS slots (Advanced mode uses them). */
  interventions: InterventionSettings[];
  /** Pseudo-ECG electrode (Advanced mode). */
  electrode: Electrode;
}

/** `advanced`: the link also switches on Advanced mode (field `a`, written only when true). */
export type SharePayload = (
  | { tab: 'cell'; settings: CellShare }
  | { tab: 'tissue'; settings: TissueShare }
  | { tab: 'arrhythmia'; settings: ArrhythmiaShare }
) & { advanced?: boolean };

export interface DecodeResult {
  /** null when the link could not be read at all (then use the defaults). */
  payload: SharePayload | null;
  /** Fields whose value was out of range or of the wrong type and was changed. */
  adjusted: string[];
  /** Why the link could not be read (only when payload is null). */
  error?: string;
}

// ---------------------------------------------------------------------------
// Field specs: flat key -> path in the settings object, type and range
// ---------------------------------------------------------------------------

type Bound = number | ((s: any) => number);
type FieldSpec =
  | { key: string; path: string[]; kind: 'num' | 'int'; min: Bound; max: Bound }
  | { key: string; path: string[]; kind: 'bool' }
  | { key: string; path: string[]; kind: 'enum'; values: readonly string[] };

const num = (key: string, path: string[], min: Bound, max: Bound): FieldSpec => ({ key, path, kind: 'num', min, max });
const int = (key: string, path: string[], min: Bound, max: Bound): FieldSpec => ({ key, path, kind: 'int', min, max });
const bool = (key: string, path: string[]): FieldSpec => ({ key, path, kind: 'bool' });
const oneOf = (key: string, path: string[], values: readonly string[]): FieldSpec => ({ key, path, kind: 'enum', values });

const PARAM_KEYS: Record<keyof MsCellParams, string> = { tau_in: 'ti', tau_out: 'to', tau_open: 'top', tau_close: 'tc', v_gate: 'vg' };

/** The five cell model parameters, with the ranges of their sliders (PARAM_SLIDERS). */
function cellParamFields(prefix: string[]): FieldSpec[] {
  return PARAM_SLIDERS.map((p) => num(PARAM_KEYS[p.key], [...prefix, p.key], p.min, p.max));
}

// Ranges below are those of the sliders in CellModule, TissueModule, ArrhythmiaModule and S1S2Controls.
const CELL_FIELDS: FieldSpec[] = [
  ...cellParamFields(['params']),
  num('a', ['stimulus', 'amplitude'], 0.01, 2),
  num('d', ['stimulus', 'duration'], 0.5, 5),
  num('st', ['stimulus', 'startTime'], 0, 50),
  num('sp', ['stimulus', 'timeSpan'], 100, 1000),
  bool('s2', ['stimulus', 's2Enabled']),
  num('a2', ['stimulus', 's2Amplitude'], 0.01, 2),
  num('d2', ['stimulus', 's2Duration'], 0.5, 5),
  num('st2', ['stimulus', 's2StartTime'], 20, (s) => s.stimulus.timeSpan - 10),
  // Advanced mode: S1 train
  bool('tr', ['stimulus', 'trainEnabled']),
  num('bcl', ['stimulus', 'trainBcl'], 100, 1000),
  int('nb', ['stimulus', 'trainBeats'], 2, 30),
];

// rows/cols come first: the S2 and obstacle positions are clamped to the grid
const TISSUE_FIELDS: FieldSpec[] = [
  int('r', ['params', 'rows'], 20, 100),
  int('c', ['params', 'cols'], 20, 100),
  num('D', ['params', 'diffusionCoefficient'], MIN_DIFFUSION, MAX_DIFFUSION),
  ...cellParamFields(['params']),
  num('dur', ['simulationDuration'], 100, 3000),
  oneOf('pr', ['stimulus', 'protocol'], ['planar', 's1s2']),
  num('a1', ['stimulus', 's1Amplitude'], 0.1, 2),
  num('d1', ['stimulus', 's1Duration'], 0.5, 10),
  num('t1', ['stimulus', 's1StartTime'], 0, 100),
  num('a2', ['stimulus', 's2Amplitude'], 0.1, 2),
  num('d2', ['stimulus', 's2Duration'], 0.5, 10),
  num('t2', ['stimulus', 's2StartTime'], 50, 2000),
  int('s2r', ['stimulus', 's2Row'], 0, (s) => s.params.rows - 1),
  int('s2c', ['stimulus', 's2Col'], 0, (s) => s.params.cols - 1),
  int('s2s', ['stimulus', 's2Size'], 2, MAX_TISSUE_S2_SIZE),
  bool('ob', ['conductionObstacle']),
  int('obr', ['obstacle', 'row'], 0, (s) => s.params.rows - 1),
  int('obc', ['obstacle', 'col'], 0, (s) => s.params.cols - 1),
  int('obR', ['obstacle', 'radius'], 2, 30),
  bool('g', ['repolarizationGradient', 'enabled']),
  num('gl', ['repolarizationGradient', 'left'], 20, 200),
  num('gr', ['repolarizationGradient', 'right'], 20, 200),
  int('er', ['electrode', 'row'], 0, (s) => s.params.rows - 1),
  int('ec', ['electrode', 'col'], 0, (s) => s.params.cols - 1),
  num('eh', ['electrode', 'height'], ELECTRODE_HEIGHT.min, ELECTRODE_HEIGHT.max),
];

const ARR_ROWS = DEFAULT_TISSUE_PARAMS.rows;
const ARR_COLS = DEFAULT_TISSUE_PARAMS.cols;

function rectFields(key: string, path: string[]): FieldSpec[] {
  return [
    int(`${key}r`, [...path, 'row'], 0, ARR_ROWS - 1),
    int(`${key}c`, [...path, 'col'], 0, ARR_COLS - 1),
    int(`${key}w`, [...path, 'width'], 1, ARR_COLS),
    int(`${key}h`, [...path, 'height'], 1, ARR_ROWS),
  ];
}

/** One intervention slot; the kind comes before the value, whose range depends on it. */
function interventionFields(i: number): FieldSpec[] {
  const path = ['interventions', String(i)];
  const kindOf = (s: any): InterventionKind => s.interventions[i].kind;
  return [
    bool(`x${i}e`, [...path, 'enabled']),
    oneOf(`x${i}k`, [...path, 'kind'], Object.keys(INTERVENTION_KINDS)),
    num(`x${i}t`, [...path, 'time'], 0, 3000),
    num(`x${i}v`, [...path, 'value'], (s) => INTERVENTION_KINDS[kindOf(s)].min, (s) => INTERVENTION_KINDS[kindOf(s)].max),
    num(`x${i}d`, [...path, 'duration'], SHOCK_DURATION.min, SHOCK_DURATION.max),
    bool(`x${i}a`, [...path, 'everywhere']),
    ...rectFields(`x${i}`, [...path, 'region']),
  ];
}

const ARRHYTHMIA_FIELDS: FieldSpec[] = [
  oneOf('ty', ['selectedArrhythmiaType'], Object.values(ArrhythmiaType)),
  ...cellParamFields(['cell']),
  num('a1', ['s1s2Protocol', 's1Amplitude'], 0.1, 2),
  num('d1', ['s1s2Protocol', 's1Duration'], 0.5, 10),
  ...rectFields('s1', ['s1s2Protocol', 's1Location']),
  num('a2', ['s1s2Protocol', 's2Amplitude'], 0, 2),
  num('d2', ['s1s2Protocol', 's2Duration'], 0.5, 10),
  ...rectFields('s2', ['s1s2Protocol', 's2Location']),
  num('ci', ['s1s2Protocol', 'couplingInterval'], 100, 800),
  oneOf('fp', ['fibrosisPattern'], Object.values(FibrosisPattern)),
  num('fd', ['fibrosisDensity'], 0, 0.5),
  int('fs', ['fibrosisSeed'], 0, 2147483646),
  int('scr', ['scar', 'row'], 0, ARR_ROWS - 1),
  int('scc', ['scar', 'col'], 0, ARR_COLS - 1),
  int('scR', ['scar', 'radius'], 2, 40),
  int('ig', ['isthmus', 'gap'], 1, 20),
  int('ic', ['isthmus', 'col'], 0, ARR_COLS - 1),
  int('iR', ['isthmus', 'radius'], 2, 60),
  bool('ie', ['isthmus', 'toEdges']),
  bool('g', ['repolarizationGradient', 'enabled']),
  num('gl', ['repolarizationGradient', 'left'], 20, 200),
  num('gr', ['repolarizationGradient', 'right'], 20, 200),
  num('dur', ['simulationDuration'], 500, 3000),
  int('er', ['electrode', 'row'], 0, ARR_ROWS - 1),
  int('ec', ['electrode', 'col'], 0, ARR_COLS - 1),
  num('eh', ['electrode', 'height'], ELECTRODE_HEIGHT.min, ELECTRODE_HEIGHT.max),
  ...Array.from({ length: MAX_INTERVENTIONS }, (_, i) => interventionFields(i)).flat(),
];

const FIELDS: Record<ShareTab, FieldSpec[]> = { cell: CELL_FIELDS, tissue: TISSUE_FIELDS, arrhythmia: ARRHYTHMIA_FIELDS };

// ---------------------------------------------------------------------------
// Defaults and state -> settings
// ---------------------------------------------------------------------------

const NORMAL_CELL: MsCellParams = MS_CELL_PRESETS['Normal Cell'];

function pickCell(p: MsCellParams): MsCellParams {
  return { tau_in: p.tau_in, tau_out: p.tau_out, tau_open: p.tau_open, tau_close: p.tau_close, v_gate: p.v_gate };
}

export function defaultSettings(tab: 'cell'): CellShare;
export function defaultSettings(tab: 'tissue'): TissueShare;
export function defaultSettings(tab: 'arrhythmia'): ArrhythmiaShare;
export function defaultSettings(tab: ShareTab): CellShare | TissueShare | ArrhythmiaShare;
export function defaultSettings(tab: ShareTab): CellShare | TissueShare | ArrhythmiaShare {
  switch (tab) {
    case 'cell':
      return { params: pickCell(NORMAL_CELL), stimulus: { ...DEFAULT_CELL_STIMULUS } };
    case 'tissue':
      return {
        params: {
          ...pickCell(DEFAULT_TISSUE_PARAMS),
          diffusionCoefficient: DEFAULT_TISSUE_PARAMS.diffusionCoefficient,
          rows: DEFAULT_TISSUE_PARAMS.rows,
          cols: DEFAULT_TISSUE_PARAMS.cols,
        },
        simulationDuration: DEFAULT_TISSUE_DURATION,
        stimulus: { ...DEFAULT_TISSUE_STIMULUS },
        conductionObstacle: false,
        obstacle: { ...DEFAULT_OBSTACLE },
        repolarizationGradient: { ...DEFAULT_TISSUE_GRADIENT },
        electrode: { ...DEFAULT_ELECTRODE },
      };
    case 'arrhythmia':
      // The Reentry preset: the usual reason to share an Arrhythmia setup
      return {
        selectedArrhythmiaType: ArrhythmiaType.REENTRY,
        cell: pickCell(DEFAULT_TISSUE_PARAMS),
        s1s2Protocol: {
          ...initialS1S2Protocol,
          s1Location: { ...initialS1S2Protocol.s1Location },
          s2Location: { ...initialS1S2Protocol.s2Location },
        },
        fibrosisPattern: FibrosisPattern.NONE,
        fibrosisDensity: 0,
        fibrosisSeed: DEFAULT_FIBROSIS_SEED,
        scar: { ...DEFAULT_SCAR },
        isthmus: { ...DEFAULT_ISTHMUS },
        repolarizationGradient: { ...DEFAULT_ARRHYTHMIA_GRADIENT },
        simulationDuration: DEFAULT_ARRHYTHMIA_DURATION,
        interventions: Array.from({ length: MAX_INTERVENTIONS }, () => ({
          ...DEFAULT_INTERVENTION,
          region: { ...DEFAULT_INTERVENTION.region },
        })),
        electrode: { ...DEFAULT_ELECTRODE },
      };
  }
}

export function cellShareFromState(s: CellState): CellShare {
  return { params: pickCell(s.params), stimulus: { ...s.stimulus } };
}

export function tissueShareFromState(s: TissueState): TissueShare {
  return {
    params: {
      ...pickCell(s.params),
      diffusionCoefficient: s.params.diffusionCoefficient,
      rows: s.params.rows,
      cols: s.params.cols,
    },
    simulationDuration: s.simulationDuration,
    stimulus: { ...s.stimulus },
    conductionObstacle: s.conductionObstacle,
    obstacle: { ...s.obstacle },
    repolarizationGradient: { ...s.repolarizationGradient },
    // As shown: inside the grid (the default column 99 is outside a smaller grid)
    electrode: clampElectrode(s.electrode, s.params.rows, s.params.cols),
  };
}

export function arrhythmiaShareFromState(s: ArrhythmiaState): ArrhythmiaShare {
  return {
    selectedArrhythmiaType: s.selectedArrhythmiaType,
    cell: pickCell(s.tissueParams),
    s1s2Protocol: { ...s.s1s2Protocol, s1Location: { ...s.s1s2Protocol.s1Location }, s2Location: { ...s.s1s2Protocol.s2Location } },
    fibrosisPattern: s.fibrosisPattern,
    fibrosisDensity: s.fibrosisDensity,
    fibrosisSeed: s.fibrosisSeed,
    scar: { ...s.scar },
    isthmus: { ...s.isthmus },
    repolarizationGradient: { ...s.repolarizationGradient },
    simulationDuration: s.simulationDuration,
    interventions: s.interventions.map((iv) => ({ ...iv, region: { ...iv.region } })),
    electrode: { ...s.electrode },
  };
}

// ---------------------------------------------------------------------------
// Encode / decode
// ---------------------------------------------------------------------------

function getPath(obj: any, path: string[]): any {
  return path.reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function setPath(obj: any, path: string[], value: any): void {
  let o = obj;
  for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
  o[path[path.length - 1]] = value;
}

function bound(b: Bound, s: any): number {
  return typeof b === 'function' ? b(s) : b;
}

function toBase64Url(text: string): string {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): string {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  return atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}

/** Round to 6 significant digits so float noise (0.30000000000000004) does not lengthen the link. */
function tidy(x: number): number {
  return Number(x.toPrecision(6));
}

/** The hash part (#s=...) for a tab and its settings. */
export function encodeShareHash(payload: SharePayload): string {
  const defaults = defaultSettings(payload.tab);
  const diff: Record<string, number | boolean | string> = {};
  for (const f of FIELDS[payload.tab]) {
    const value = getPath(payload.settings, f.path);
    if (value === undefined || value === getPath(defaults, f.path)) continue;
    diff[f.key] = typeof value === 'number' ? tidy(value) : value;
  }
  const json = JSON.stringify(
    payload.advanced ? { v: SHARE_VERSION, t: payload.tab, a: true, s: diff } : { v: SHARE_VERSION, t: payload.tab, s: diff }
  );
  return SHARE_HASH_PREFIX + toBase64Url(json);
}

/** A full link to the current page with the settings in the hash. */
export function buildShareUrl(payload: SharePayload, location: { origin: string; pathname: string; search: string } = window.location): string {
  return `${location.origin}${location.pathname}${location.search}${encodeShareHash(payload)}`;
}

/** True if the hash looks like a share link (#s=...). */
export function isShareHash(hash: string): boolean {
  return typeof hash === 'string' && hash.startsWith(SHARE_HASH_PREFIX);
}

const fail = (error: string): DecodeResult => ({ payload: null, adjusted: [], error });

/**
 * Read a share hash. Never throws. Unknown fields are ignored; values of the wrong
 * type fall back to the default and out-of-range values are clamped (both listed in
 * `adjusted`).
 */
export function decodeShareHash(hash: string): DecodeResult {
  try {
    if (!isShareHash(hash)) return fail('not a share link');
    const body = hash.slice(SHARE_HASH_PREFIX.length);
    if (body.length === 0 || body.length > MAX_PAYLOAD || !/^[A-Za-z0-9_-]+$/.test(body)) return fail('damaged link');
    let data: any;
    try {
      data = JSON.parse(fromBase64Url(body));
    } catch {
      return fail('damaged link');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('damaged link');
    if (data.v !== SHARE_VERSION) return fail(`unsupported link version (${String(data.v).slice(0, 10)})`);
    const tab = data.t;
    if (tab !== 'cell' && tab !== 'tissue' && tab !== 'arrhythmia') return fail('unknown tab');
    const values = data.s && typeof data.s === 'object' && !Array.isArray(data.s) ? data.s : {};

    const settings: any = defaultSettings(tab);
    const adjusted: string[] = [];
    for (const f of FIELDS[tab as ShareTab]) {
      if (!Object.prototype.hasOwnProperty.call(values, f.key)) continue;
      const raw = values[f.key];
      if (f.kind === 'bool') {
        if (typeof raw === 'boolean') setPath(settings, f.path, raw);
        else adjusted.push(f.key);
      } else if (f.kind === 'enum') {
        if (typeof raw === 'string' && f.values.includes(raw)) setPath(settings, f.path, raw);
        else adjusted.push(f.key);
      } else {
        if (typeof raw !== 'number' || !isFinite(raw)) {
          adjusted.push(f.key);
          continue;
        }
        let x = f.kind === 'int' ? Math.round(raw) : raw;
        const lo = bound(f.min, settings);
        const hi = Math.max(lo, bound(f.max, settings));
        if (x < lo) x = lo;
        if (x > hi) x = hi;
        if (x !== raw) adjusted.push(f.key);
        setPath(settings, f.path, x);
      }
    }
    // Defaults that depend on other values (S2 inside the simulated time, positions inside the grid)
    for (const f of FIELDS[tab as ShareTab]) {
      if (f.kind !== 'num' && f.kind !== 'int') continue;
      const x = getPath(settings, f.path);
      const lo = bound(f.min, settings);
      const hi = Math.max(lo, bound(f.max, settings));
      if (x < lo || x > hi) {
        setPath(settings, f.path, Math.min(hi, Math.max(lo, x)));
        if (!adjusted.includes(f.key)) adjusted.push(f.key);
      }
    }
    const payload = { tab, settings } as SharePayload;
    if (data.a === true) payload.advanced = true;
    return { payload, adjusted };
  } catch {
    return fail('damaged link');
  }
}

/** The Redux action that loads a decoded link's settings into its tab. */
export function shareLoadAction(payload: SharePayload) {
  switch (payload.tab) {
    case 'cell':
      return loadCellSettings(payload.settings);
    case 'tissue':
      return loadTissueSettings(payload.settings);
    case 'arrhythmia':
      return loadArrhythmiaSettings(payload.settings);
  }
}
