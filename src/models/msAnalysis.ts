/**
 * Analysis of the Mitchell-Schaeffer model for the Model tab: the v-nullcline, the
 * threshold and plateau voltages, the fold of the plateau, and the APD estimate.
 *
 * With h held fixed, dv/dt = h v^2 (1 - v) / tau_in - v / tau_out has the fixed points
 *   v = 0 (rest), and v(1 - v) = tau_in / (h tau_out)
 * The second gives two more: the threshold (lower root) and the plateau (upper root).
 * They exist while h >= 4 tau_in / tau_out (the fold, where v = 1/2). Below the fold
 * only rest is left, so the cell must repolarize. During the plateau h falls as
 * exp(-t / tau_close), which reaches the fold after tau_close ln(tau_out / (4 tau_in)):
 * the APD estimate of Mitchell and Schaeffer (2003).
 */
import { MsCellParams } from './MitchellSchaefferModel';

/** h on the v-nullcline at voltage v: J_in = |J_out| there. */
export function vNullclineGate(p: MsCellParams, v: number): number {
  return p.tau_in / (p.tau_out * v * (1 - v));
}

/** Points (v, h) of the v-nullcline with h <= hMax, ordered by v. */
export function vNullcline(p: MsCellParams, n = 400, hMax = 1): { v: number; h: number }[] {
  const out: { v: number; h: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const v = 0.0005 + (i * 0.999) / n;
    const h = vNullclineGate(p, v);
    if (h <= hMax + 1e-9) out.push({ v, h });
  }
  return out;
}

/** The gate value at the fold of the nullcline: below it there is no plateau. */
export function foldGate(p: MsCellParams): number {
  return (4 * p.tau_in) / p.tau_out;
}

/** Lower (threshold) and upper (plateau) fixed points at gate h, or null when h is below the fold. */
export function fixedPoints(p: MsCellParams, h: number): { threshold: number; plateau: number } | null {
  const disc = 1 - (4 * p.tau_in) / (h * p.tau_out);
  if (disc < 0) return null;
  const r = Math.sqrt(disc);
  return { threshold: (1 - r) / 2, plateau: (1 + r) / 2 };
}

/** APD estimate tau_close ln(tau_out / (4 tau_in)): the time h needs to close from 1 to the fold. */
export function apdEstimate(p: MsCellParams): number | null {
  const ratio = p.tau_out / (4 * p.tau_in);
  return ratio > 1 ? p.tau_close * Math.log(ratio) : null;
}
