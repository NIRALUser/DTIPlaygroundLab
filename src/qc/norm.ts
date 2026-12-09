// A subject's along-tract profile against the normative model of profile QC (dmrifiberprofile qc-profiles,
// dtiplayground/dmri/fiberprofile/analysis/profile_qc.py): the mean and standard deviation of its age bin
// (<tract>_<metric>_agebinstats.csv), or of the whole cohort when no bin matches. Pure functions.
import { Num, ProfileData } from 'src/qc/parsers';
import { Table, toNumber } from 'src/utils/table';
import { DirEntry } from 'src/api/files';

export interface AgeBinStats {
  arc: number[];
  bins: { label: string; mean: Num[]; std: Num[]; n?: Num[] }[];
}

// ---------------------------------------------------------------- ages and bins

// profile_qc.parse_bins: labels '<lo>-<hi>m' in months, inclusive; a bin holds the ages from lo up to, not including,
// hi + 1 (age_table.in_age_bin); the oldest bin is open-ended.
export interface AgeRange { label: string; lo: number; hi: number }

export function parseBinLabel(label: string): { lo: number; hi: number } | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*m?\s*$/i.exec(label);
  return m ? { lo: Number(m[1]), hi: Number(m[2]) } : null;
}

export function binRanges(labels: string[]): AgeRange[] {
  const out = labels.map((label) => ({ label, r: parseBinLabel(label) }))
    .filter((x) => x.r !== null)
    .map((x) => ({ label: x.label, lo: (x.r as { lo: number }).lo, hi: (x.r as { hi: number }).hi }))
    .sort((a, b) => a.lo - b.lo);
  if (out.length) out[out.length - 1] = { ...out[out.length - 1], hi: Infinity };
  return out;
}

export function binForAge(months: number | null, labels: string[]): string | null {
  if (months === null || !Number.isFinite(months)) return null;
  const hit = binRanges(labels).find((b) => b.lo <= months && months < b.hi + 1);
  return hit ? hit.label : null;
}

// age_table.AGE_UNIT_TO_MONTHS
export const AGE_UNIT_MONTHS: Record<string, number> = { months: 1, years: 12, days: 12 / 365.25, weeks: 12 / 52.1775 };

// Age in months of a row of profile_qc_<ref>.csv / excluded_cases.csv (column age_<units>, profile_qc.age_column).
export function ageMonthsOfRow(row: Record<string, string>): number | null {
  for (const [unit, f] of Object.entries(AGE_UNIT_MONTHS)) {
    const v = toNumber(row[`age_${unit}`]);
    if (v !== null) return v * f;
  }
  const v = toNumber(row.age);
  return v; // profile_qc's internal 'age' column is in months
}

// profile_qc.AGE_RE: the default pattern of the age in a profile column name (ses-<months>m)
export const AGE_PATTERN = /ses-(\d+(?:\.\d+)?)m(?![a-z])/i;

export function ageMonthsFromName(name: string, pattern: RegExp = AGE_PATTERN): number | null {
  const m = pattern.exec(name);
  return m ? Number(m[1]) : null;
}

export interface BinChoice {
  label: string | null; // null: none matches, the overall statistics are used
  how: 'bin' | 'age' | 'none';
  ageMonths: number | null;
}

// The age bin of a subject: the bin of its profile QC row when the stats have it, else the bin of its age (from the
// row, else from its name).
export function chooseBin(labels: string[], ctx: { bin?: string | null; ageMonths?: number | null; name?: string }): BinChoice {
  const age = ctx.ageMonths ?? (ctx.name ? ageMonthsFromName(ctx.name) : null);
  if (ctx.bin && labels.includes(ctx.bin)) return { label: ctx.bin, how: 'bin', ageMonths: age };
  const byAge = binForAge(age, labels);
  if (byAge) return { label: byAge, how: 'age', ageMonths: age };
  return { label: null, how: 'none', ageMonths: age };
}

// ---------------------------------------------------------------- subjects

// profile_qc.subject_session_of: '<subject>_<session>' of a column name '<subject>_<session>_<prefix>'
export function subjectSessionOf(name: string): string {
  const t = name.split('_');
  return t.length >= 2 ? `${t[0]}_${t[1]}` : name;
}

// The case of a profile table for a subject_session of profile QC (the full column name there; older tables may give
// only <subject>_<session>): exact name, else the same subject and session when that is unique.
export function findCase<T extends { id: string }>(cases: T[], subject: string): T | null {
  const exact = cases.find((c) => c.id === subject);
  if (exact) return exact;
  const key = subjectSessionOf(subject);
  const same = cases.filter((c) => subjectSessionOf(c.id) === key);
  return same.length === 1 ? same[0] : null;
}

// ---------------------------------------------------------------- statistics

// *values* given at *fromArc*, at the positions *toArc* (same arc length values; by index when the tables have the
// same length but other arc values; missing elsewhere).
export function alignToArc(toArc: number[], fromArc: number[], values: Num[]): Num[] {
  const key = (x: number) => x.toFixed(6);
  const map = new Map<string, Num>();
  fromArc.forEach((a, i) => map.set(key(a), values[i] ?? null));
  const hits = toArc.filter((a) => map.has(key(a))).length;
  if (hits === 0 && toArc.length === fromArc.length) return toArc.map((_, i) => values[i] ?? null);
  return toArc.map((a) => (map.has(key(a)) ? (map.get(key(a)) as Num) : null));
}

export interface NormStats {
  arc: number[];
  mean: Num[];
  std: Num[];
  n: number | null; // profiles of the reference (largest count over the positions)
  source: string; // where the statistics come from (for the caption)
}

// Mean and std (ddof 1, as profile_qc's default) of the cases at each position, without *exclude*.
export function overallStats(p: ProfileData, exclude?: string): NormStats {
  const cases = p.cases.filter((c) => c.id !== exclude);
  let nMax = 0;
  const mean: Num[] = [];
  const std: Num[] = [];
  p.arc.forEach((_, i) => {
    const v = cases.map((c) => c.values[i]).filter((x): x is number => x !== null && Number.isFinite(x));
    nMax = Math.max(nMax, v.length);
    if (!v.length) { mean.push(null); std.push(null); return; }
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    mean.push(m);
    std.push(v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) : null);
  });
  return { arc: p.arc, mean, std, n: nMax, source: 'profile table' };
}

// All the age bins together, from their means, stds and counts (<bin>_N): the statistics of the whole reference.
export function pooledStats(stats: AgeBinStats): NormStats | null {
  if (!stats.bins.length || stats.bins.some((b) => !b.n)) return null;
  let nMax = 0;
  const mean: Num[] = [];
  const std: Num[] = [];
  stats.arc.forEach((_, i) => {
    const parts = stats.bins.map((b) => ({ m: b.mean[i], s: b.std[i], n: (b.n as Num[])[i] }))
      .filter((x) => x.m !== null && x.n !== null && (x.n as number) > 0) as { m: number; s: Num; n: number }[];
    const N = parts.reduce((a, x) => a + x.n, 0);
    nMax = Math.max(nMax, N);
    if (!N) { mean.push(null); std.push(null); return; }
    const m = parts.reduce((a, x) => a + x.n * x.m, 0) / N;
    const ss = parts.reduce((a, x) => a + (x.n - 1) * (x.s ?? 0) ** 2 + x.n * (x.m - m) ** 2, 0);
    mean.push(m);
    std.push(N > 1 ? Math.sqrt(ss / (N - 1)) : null);
  });
  return { arc: stats.arc, mean, std, n: nMax, source: 'all age bins' };
}

export function binStats(stats: AgeBinStats, label: string): NormStats | null {
  const b = stats.bins.find((x) => x.label === label);
  if (!b) return null;
  const n = b.n ? Math.max(0, ...b.n.filter((x): x is number => x !== null)) : null;
  return { arc: stats.arc, mean: b.mean, std: b.std, n, source: `age bin ${label}` };
}

export interface NormBands {
  mean: Num[];
  sd1: { lower: Num[]; upper: Num[] };
  sd2: { lower: Num[]; upper: Num[] };
}

// mean -/+ 1 and 2 SD on the positions *arc*
export function bandsOn(arc: number[], s: NormStats): NormBands {
  const mean = alignToArc(arc, s.arc, s.mean);
  const std = alignToArc(arc, s.arc, s.std);
  const at = (k: number) => mean.map((m, i) => (m === null || std[i] === null ? null : m + k * (std[i] as number)));
  return { mean, sd1: { lower: at(-1), upper: at(1) }, sd2: { lower: at(-2), upper: at(2) } };
}

export interface Deviation {
  positions: number; // positions with a value and a reference
  outside1: number; // beyond 1 SD
  outside2: number; // beyond 2 SD
  meanZ: number | null; // mean signed z
}

export function deviation(values: Num[], bands: NormBands): Deviation {
  let positions = 0; let outside1 = 0; let outside2 = 0; let zSum = 0;
  values.forEach((v, i) => {
    const m = bands.mean[i];
    const hi = bands.sd1.upper[i];
    if (v === null || m === null || hi === null) return;
    const sd = hi - m;
    if (!(sd > 0)) return;
    const z = (v - m) / sd;
    positions += 1; zSum += z;
    if (Math.abs(z) > 1) outside1 += 1;
    if (Math.abs(z) > 2) outside2 += 1;
  });
  return { positions, outside1, outside2, meanZ: positions ? zSum / positions : null };
}

// ---------------------------------------------------------------- profile QC rows

export interface NormFocus {
  tract: string;
  metric: string;
  subject: string; // subject_session of profile QC (a profile column name)
  bin?: string | null;
  ageMonths?: number | null;
  flagged?: boolean;
}

// The subject of a row of profile_qc_<ref>.csv (tract, metric, subject_session, age_<units>, bin, ...); null when the
// row lacks them.
export function focusOfRow(row: Record<string, string>): NormFocus | null {
  if (!row.tract || !row.metric || !row.subject_session) return null;
  return {
    tract: row.tract, metric: row.metric, subject: row.subject_session, bin: row.bin || null,
    ageMonths: ageMonthsOfRow(row), flagged: /^(true|1)$/i.test(String(row.is_outlier ?? '').trim()),
  };
}

export function isProfileQcTable(t: Table): boolean {
  return ['tract', 'metric', 'subject_session'].every((c) => t.columns.includes(c));
}

// The profile table of a tract and metric under a profiles folder, either layout (<dir>/<metric>/<tract>_<metric>.csv
// of EXTRACT_Profile and of the cleaned profiles, or <dir>/<tract>/<tract>_<metric>.csv of gathered tables); the metric
// is matched without case (profile QC writes it in lower case). null if not there.
export async function findProfileTable(dir: string, tract: string, metric: string,
  lister: (path: string) => Promise<DirEntry[]>): Promise<string | null> {
  const lower = (s: string) => s.toLowerCase();
  const top = await lister(dir);
  const fileIn = async (folder: DirEntry) => {
    const files = await lister(folder.path);
    return files.find((f) => !f.is_dir && lower(f.name) === lower(`${tract}_${metric}.csv`))?.path ?? null;
  };
  for (const d of top.filter((e) => e.is_dir && (lower(e.name) === lower(metric) || e.name === tract))) {
    const hit = await fileIn(d);
    if (hit) return hit;
  }
  return top.find((f) => !f.is_dir && lower(f.name) === lower(`${tract}_${metric}.csv`))?.path ?? null;
}
