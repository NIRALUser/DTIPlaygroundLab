// Geometry helpers of the SVG charts (no Vue).
import { Num } from 'src/qc/parsers';

// Categorical series colors, used in this fixed order (dataviz reference palette, light mode)
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const FLAG_COLOR = '#dc3c3d'; // status: critical
export const MUTED_COLOR = '#8c8c8c';

export function extent(values: Num[][], includeZero = false): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const vs of values) for (const v of vs) if (v !== null && Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (includeZero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (!Number.isFinite(lo)) return [0, 1];
  if (lo === hi) { const d = Math.abs(lo) * 0.1 || 1; return [lo - d, hi + d]; }
  return [lo, hi];
}

// About *count* round tick values covering [lo, hi]; the domain is widened to the outer ticks.
export function niceTicks(lo: number, hi: number, count = 5): { ticks: number[]; lo: number; hi: number } {
  const span = hi - lo || 1;
  const raw = span / Math.max(count, 1);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) as number;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = start; t <= end + step * 1e-9; t += step) ticks.push(Number(t.toPrecision(12)));
  return { ticks, lo: start, hi: end };
}

// SVG path of a line, with a gap at every missing value.
export function linePath(xs: number[], ys: Num[], sx: (x: number) => number, sy: (y: number) => number): string {
  let d = '';
  let pen = false;
  for (let i = 0; i < xs.length; i += 1) {
    const y = ys[i];
    if (y === null || y === undefined || !Number.isFinite(y)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(y).toFixed(1)}`;
    pen = true;
  }
  return d;
}

// Index of the x value closest to *x*.
export function nearestIndex(xs: number[], x: number): number {
  let best = -1;
  let dist = Infinity;
  xs.forEach((v, i) => { const d = Math.abs(v - x); if (d < dist) { dist = d; best = i; } });
  return best;
}

export function formatTick(v: number): string {
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(1);
  return String(Number(v.toPrecision(6)));
}

// SVG path of the band between *lower* and *upper* (e.g. mean -/+ 2 SD), one closed shape per run of positions where
// both are present.
export function areaPath(xs: number[], lower: Num[], upper: Num[], sx: (x: number) => number, sy: (y: number) => number): string {
  let d = '';
  let run: number[] = [];
  const ok = (v: Num | undefined) => v !== null && v !== undefined && Number.isFinite(v);
  const flush = () => {
    if (run.length) {
      const top = run.map((i, k) => `${k ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(upper[i] as number).toFixed(1)}`).join('');
      const bottom = [...run].reverse().map((i) => `L${sx(xs[i]).toFixed(1)},${sy(lower[i] as number).toFixed(1)}`).join('');
      d += `${top}${bottom}Z`;
    }
    run = [];
  };
  for (let i = 0; i < xs.length; i += 1) {
    if (ok(lower[i]) && ok(upper[i])) run.push(i); else flush();
  }
  flush();
  return d;
}

// Offsets across the value axis of the points of a strip plot (beeswarm): the points at the pixel positions *pos*
// (along the value axis) are moved apart so that dots of radius *r* don't overlap, alternating on both sides of the
// center line, at most *maxOffset* away (they overlap beyond). Same order as *pos*.
export function swarmOffsets(pos: number[], r: number, maxOffset = Infinity): number[] {
  const order = pos.map((p, i) => i).sort((a, b) => pos[a] - pos[b]);
  const out = new Array<number>(pos.length).fill(0);
  const placed: { p: number; o: number }[] = [];
  const d = 2 * r;
  for (const i of order) {
    const p = pos[i];
    const near = placed.filter((q) => p - q.p < d);
    let chosen = 0;
    for (let k = 0; ; k += 1) {
      const o = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * d * 0.55;
      if (Math.abs(o) > maxOffset) { chosen = (k % 2 ? 1 : -1) * maxOffset * ((i * 0.618034) % 1); break; } // full: overlap
      if (near.every((q) => (p - q.p) ** 2 + (o - q.o) ** 2 >= d * d * 0.98)) { chosen = o; break; }
    }
    out[i] = chosen;
    placed.push({ p, o: chosen });
    // keep only the points that can still collide
    while (placed.length && p - placed[0].p >= d) placed.shift();
  }
  return out;
}
