/**
 * Builds src/models/simdKernel.ts: a small WebAssembly module (SIMD, two cells at
 * a time) for the interior of the tissue solver (stepRuns in TissueModel.ts).
 *
 *   node scripts/build-simd-kernel.js
 *
 * The module does exactly the same floating-point operations, in the same order,
 * as the JavaScript stepRuns, so the results are bit-for-bit identical (checked by
 * src/models/__tests__/tissue.test.ts). If you change the equations in
 * TissueModel.ts, change them here too and run this script again.
 */
'use strict';
const fs = require('fs');
const path = require('path');
function uleb(n) { const out = []; do { let b = n & 0x7f; n >>>= 7; if (n !== 0) b |= 0x80; out.push(b); } while (n !== 0); return out; }
function sleb(n) { const out = []; let more = true; while (more) { let b = n & 0x7f; n >>= 7; if ((n === 0 && (b & 0x40) === 0) || (n === -1 && (b & 0x40) !== 0)) more = false; else b |= 0x80; out.push(b); } return out; }
function str(s) { const b = Buffer.from(s, 'utf8'); return [...uleb(b.length), ...b]; }
function section(id, bytes) { return [id, ...uleb(bytes.length), ...bytes]; }

function buildStepRuns() {
  const I32 = 0x7f, F64 = 0x7c, V128 = 0x7b;
  // stepRuns(vOff, vnOff, hOff, isOff, itcOff, itiOff, runsOff, nRuns, colsB, D, dt, invTauOut, invTauOpen, vGate)
  // itcOff / itiOff: per-cell 1/tau_close and 1/tau_in
  const params = [I32, I32, I32, I32, I32, I32, I32, I32, I32, F64, F64, F64, F64, F64];
  const P = { vOff: 0, vnOff: 1, hOff: 2, isOff: 3, itcOff: 4, itiOff: 5, runsOff: 6, nRuns: 7, colsB: 8, D: 9, dt: 10, invOut: 11, invOpen: 12, vGate: 13 };
  let nl = params.length;
  const L = {};
  const locals = [];
  const local = (name, type) => { L[name] = nl++; locals.push(type); };
  ['r', 'c', 'end', 'a', 'p'].forEach((n) => local(n, I32));
  ['sD', 'sdt', 'sOut', 'sOpen', 'sGate', 'one', 'zero', 'four', 'vc', 'hc', 'vn', 'hn'].forEach((n) => local(n, V128));
  ['fvc', 'fhc', 'fvn', 'fhn'].forEach((n) => local(n, F64));

  const code = [];
  const e = (...b) => code.push(...b);
  const get = (i) => e(0x20, ...uleb(i));
  const set = (i) => e(0x21, ...uleb(i));
  const i32c = (n) => e(0x41, ...sleb(n));
  const f64c = (x) => { const b = Buffer.alloc(8); b.writeDoubleLE(x); e(0x44, ...b); };
  const simd = (op) => e(0xfd, ...uleb(op));
  const vload = () => { simd(0x00); e(3, 0); };
  const vstore = () => { simd(0x0b); e(3, 0); };
  const fload = () => e(0x2b, 3, 0);
  const fstore = () => e(0x39, 3, 0);
  const iload = (off) => e(0x28, 2, ...uleb(off));
  const vadd = () => simd(0xf0), vsub = () => simd(0xf1), vmul = () => simd(0xf2), vlt = () => simd(0x49);
  const vpmin = () => simd(0xf6), vpmax = () => simd(0xf7), bitsel = () => simd(0x52), splat = () => simd(0x14);
  const fadd = () => e(0xa0), fsub = () => e(0xa1), fmul = () => e(0xa2), flt = () => e(0x63), fgt = () => e(0x64);
  const iadd = () => e(0x6a), isub = () => e(0x6b), ishl = () => e(0x74), iges = () => e(0x4e), igts = () => e(0x4a);
  const select = () => e(0x1b);
  const blockLoop = () => e(0x02, 0x40, 0x03, 0x40);
  const endBlockLoop = () => e(0x0c, 0, 0x0b, 0x0b); // br loop; end loop; end block
  const exitIf = () => e(0x0d, 1);
  // push address base + c (+ extra)
  const addr = (base, extra) => { get(base); get(L.c); iadd(); if (extra === 'up') { get(P.colsB); isub(); } else if (extra === 'down') { get(P.colsB); iadd(); } else if (extra === 'left') { i32c(8); isub(); } else if (extra === 'right') { i32c(8); iadd(); } };

  [[P.D, 'sD'], [P.dt, 'sdt'], [P.invOut, 'sOut'], [P.invOpen, 'sOpen'], [P.vGate, 'sGate']].forEach(([p, l]) => { get(p); splat(); set(L[l]); });
  f64c(1); splat(); set(L.one);
  f64c(0); splat(); set(L.zero);
  f64c(4); splat(); set(L.four);

  i32c(0); set(L.r);
  blockLoop();
  get(L.r); get(P.nRuns); iges(); exitIf();
  get(P.runsOff); get(L.r); i32c(3); ishl(); iadd(); set(L.a);
  get(L.a); iload(0); i32c(3); ishl(); set(L.c);
  get(L.a); iload(4); i32c(3); ishl(); set(L.end);

  // Two cells at a time
  blockLoop();
  get(L.c); i32c(16); iadd(); get(L.end); igts(); exitIf();
  addr(P.vOff); vload(); set(L.vc);
  addr(P.hOff); vload(); set(L.hc);
  // lap = v[up] + v[down] + v[left] + v[right] - 4 vc
  addr(P.vOff, 'up'); vload(); addr(P.vOff, 'down'); vload(); vadd(); addr(P.vOff, 'left'); vload(); vadd(); addr(P.vOff, 'right'); vload(); vadd();
  get(L.four); get(L.vc); vmul(); vsub();
  // dv = D*lap + h v v (1-v) invIn - v invOut + istim
  set(L.vn); get(L.sD); get(L.vn); vmul();
  get(L.hc); get(L.vc); vmul(); get(L.vc); vmul(); get(L.one); get(L.vc); vsub(); vmul(); addr(P.itiOff); vload(); vmul(); vadd();
  get(L.vc); get(L.sOut); vmul(); vsub();
  addr(P.isOff); vload(); vadd();
  // vn = vc + dt*dv, clamped
  set(L.vn); get(L.vc); get(L.sdt); get(L.vn); vmul(); vadd();
  get(L.one); vpmin(); get(L.zero); vpmax(); set(L.vn);
  addr(P.vnOff); get(L.vn); vstore();
  // h
  get(L.hc); get(L.sdt); get(L.one); get(L.hc); vsub(); vmul(); get(L.sOpen); vmul(); vadd();
  get(L.hc); get(L.sdt); get(L.hc); vmul(); addr(P.itcOff); vload(); vmul(); vsub();
  get(L.vc); get(L.sGate); vlt(); bitsel();
  get(L.one); vpmin(); get(L.zero); vpmax(); set(L.hn);
  addr(P.hOff); get(L.hn); vstore();
  get(L.c); i32c(16); iadd(); set(L.c);
  endBlockLoop();

  // Last odd cell (scalar, same operations)
  blockLoop();
  get(L.c); get(L.end); iges(); exitIf();
  addr(P.vOff); fload(); set(L.fvc);
  addr(P.hOff); fload(); set(L.fhc);
  addr(P.vOff, 'up'); fload(); addr(P.vOff, 'down'); fload(); fadd(); addr(P.vOff, 'left'); fload(); fadd(); addr(P.vOff, 'right'); fload(); fadd();
  f64c(4); get(L.fvc); fmul(); fsub();
  set(L.fvn); get(P.D); get(L.fvn); fmul();
  get(L.fhc); get(L.fvc); fmul(); get(L.fvc); fmul(); f64c(1); get(L.fvc); fsub(); fmul(); addr(P.itiOff); fload(); fmul(); fadd();
  get(L.fvc); get(P.invOut); fmul(); fsub();
  addr(P.isOff); fload(); fadd();
  set(L.fvn); get(L.fvc); get(P.dt); get(L.fvn); fmul(); fadd(); set(L.fvn);
  // vn < 0 ? 0 : vn > 1 ? 1 : vn
  addr(P.vnOff);
  f64c(0); f64c(1); get(L.fvn); get(L.fvn); f64c(1); fgt(); select(); get(L.fvn); f64c(0); flt(); select();
  fstore();
  // h
  get(L.fvc); get(P.vGate); flt();
  set(L.p);
  get(L.fhc); get(P.dt); f64c(1); get(L.fhc); fsub(); fmul(); get(P.invOpen); fmul(); fadd();
  get(L.fhc); get(P.dt); get(L.fhc); fmul(); addr(P.itcOff); fload(); fmul(); fsub();
  get(L.p); select(); set(L.fhn);
  addr(P.hOff);
  f64c(0); f64c(1); get(L.fhn); get(L.fhn); f64c(1); fgt(); select(); get(L.fhn); f64c(0); flt(); select();
  fstore();
  get(L.c); i32c(8); iadd(); set(L.c);
  endBlockLoop();

  get(L.r); i32c(1); iadd(); set(L.r);
  endBlockLoop();
  e(0x0b); // end function

  // group locals by runs of the same type
  const groups = [];
  for (const t of locals) {
    if (groups.length && groups[groups.length - 1][1] === t) groups[groups.length - 1][0]++;
    else groups.push([1, t]);
  }
  const localBytes = [...uleb(groups.length), ...groups.flatMap(([n, t]) => [...uleb(n), t])];
  return { name: 'stepRuns', params, results: [], body: [...localBytes, ...code] };
}

/**
 * crossings(oldOff, newOff, n, eventsOff, act, rep) -> count
 * Writes the indices of cells that may have crossed a measurement level during the
 * step (v up through act, or down through rep), two cells at a time: when either
 * cell of a pair may have crossed, both indices are written. This is only a
 * pre-filter; GridBeatTracker.checkCells applies the exact rule to these cells.
 */
function buildCrossings() {
  const I32 = 0x7f, F64 = 0x7c, V128 = 0x7b;
  const params = [I32, I32, I32, I32, F64, F64];
  const P = { oldOff: 0, newOff: 1, n: 2, evOff: 3, act: 4, rep: 5 };
  let nl = params.length;
  const L = {};
  const locals = [];
  const local = (name, type) => { L[name] = nl++; locals.push(type); };
  ['c', 'cnt', 'b'].forEach((n) => local(n, I32));
  ['sAct', 'sRep', 'v0', 'v1'].forEach((n) => local(n, V128));

  const code = [];
  const e = (...b) => code.push(...b);
  const get = (i) => e(0x20, ...uleb(i));
  const set = (i) => e(0x21, ...uleb(i));
  const i32c = (n) => e(0x41, ...sleb(n));
  const simd = (op) => e(0xfd, ...uleb(op));
  const vload = () => { simd(0x00); e(3, 0); };
  const istore = (off) => e(0x36, 2, ...uleb(off));
  const iadd = () => e(0x6a), ishl = () => e(0x74), igts = () => e(0x4a);
  const blockLoop = () => e(0x02, 0x40, 0x03, 0x40);
  const endBlockLoop = () => e(0x0c, 0, 0x0b, 0x0b);
  const exitIf = () => e(0x0d, 1);

  get(P.act); simd(0x14); set(L.sAct);
  get(P.rep); simd(0x14); set(L.sRep);
  i32c(0); set(L.c);
  i32c(0); set(L.cnt);
  blockLoop();
  get(L.c); i32c(2); iadd(); get(P.n); igts(); exitIf();
  get(L.c); i32c(3); ishl(); set(L.b);
  get(P.oldOff); get(L.b); iadd(); vload(); set(L.v0);
  get(P.newOff); get(L.b); iadd(); vload(); set(L.v1);
  // (v1 >= act & v0 < act) | (v0 > rep & v1 <= rep)
  get(L.v1); get(L.sAct); simd(0x4c); get(L.v0); get(L.sAct); simd(0x49); simd(0x4e);
  get(L.v0); get(L.sRep); simd(0x4a); get(L.v1); get(L.sRep); simd(0x4b); simd(0x4e);
  simd(0x50);
  simd(0x53); // v128.any_true
  e(0x04, 0x40); // if
  get(P.evOff); get(L.cnt); i32c(2); ishl(); iadd(); get(L.c); istore(0);
  get(P.evOff); get(L.cnt); i32c(2); ishl(); iadd(); get(L.c); i32c(1); iadd(); istore(4);
  get(L.cnt); i32c(2); iadd(); set(L.cnt);
  e(0x0b); // end if
  get(L.c); i32c(2); iadd(); set(L.c);
  endBlockLoop();
  // an odd last cell is always passed on
  get(L.c); get(P.n); e(0x48); // c < n
  e(0x04, 0x40);
  get(P.evOff); get(L.cnt); i32c(2); ishl(); iadd(); get(L.c); istore(0);
  get(L.cnt); i32c(1); iadd(); set(L.cnt);
  e(0x0b);
  get(L.cnt);
  e(0x0b); // end function


  const groups = [];
  for (const t of locals) {
    if (groups.length && groups[groups.length - 1][1] === t) groups[groups.length - 1][0]++;
    else groups.push([1, t]);
  }
  const localBytes = [...uleb(groups.length), ...groups.flatMap(([n, t]) => [...uleb(n), t])];
  return { name: 'crossings', params, results: [I32], body: [...localBytes, ...code] };
}

function build() {
  const fns = [buildStepRuns(), buildCrossings()];
  const typeSec = section(1, [...uleb(fns.length), ...fns.flatMap((f) => [0x60, ...uleb(f.params.length), ...f.params, ...uleb(f.results.length), ...f.results])]);
  const importSec = section(2, [1, ...str('env'), ...str('mem'), 0x02, 0x00, 0x01]); // memory, min 1 page
  const funcSec = section(3, [...uleb(fns.length), ...fns.map((_, i) => i)]);
  const exportSec = section(7, [...uleb(fns.length), ...fns.flatMap((f, i) => [...str(f.name), 0x00, i])]);
  const codeSec = section(10, [...uleb(fns.length), ...fns.flatMap((f) => [...uleb(f.body.length), ...f.body])]);
  return Uint8Array.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...typeSec, ...importSec, ...funcSec, ...exportSec, ...codeSec]);
}

module.exports = { build };
if (require.main === module) {
  const bytes = build();
  if (!WebAssembly.validate(bytes)) throw new Error('generated module does not validate');
  const lines = [];
  for (let i = 0; i < bytes.length; i += 24) lines.push('  ' + Array.from(bytes.slice(i, i + 24)).join(', '));
  const out = `/* eslint-disable */
// Generated by scripts/build-simd-kernel.js. Do not edit by hand.
// WebAssembly module (${bytes.length} bytes) exporting stepRuns; see TissueModel.ts.
export const SIMD_KERNEL_BYTES = new Uint8Array([
${lines.join(',\n')}
]);
`;
  const target = path.join(__dirname, '..', 'src', 'models', 'simdKernel.ts');
  fs.writeFileSync(target, out);
  console.log(`wrote ${target} (${bytes.length} bytes)`);
}
