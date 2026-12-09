// Parsers and derived values of the QC tables of DTIPlayground (pure functions, no Vue).
import { Table, toNumber } from 'src/utils/table';

export type Num = number | null;

// ---------------------------------------------------------------- flags

// Boolean outlier flag columns: is_outlier (registration_qc.py, profile_qc.py), is_value_outlier / is_shape_outlier
// (profile_qc.py detect_group_outliers), and generic outlier / excluded / flagged columns.
const FLAG_COLUMN = /^(is_[a-z_]*outlier|outlier|is_excluded|excluded|flagged|failed)$/i;

export function flagColumns(columns: string[]): string[] {
  return columns.filter((c) => FLAG_COLUMN.test(c));
}

// pandas writes booleans as True/False
export function isTrue(value: unknown): boolean {
  return /^(true|1|yes|y)$/i.test(String(value ?? '').trim());
}

export function flaggedRows(table: Table, columns = flagColumns(table.columns)): Set<number> {
  const out = new Set<number>();
  if (!columns.length) return out;
  table.rows.forEach((r, i) => { if (columns.some((c) => isTrue(r[c]))) out.add(i); });
  return out;
}

// Indexes of the values more than *limit* scaled MADs from the median, on the side given by *side* (0: both,
// 1: high values, -1: low values): the rule of batch_report.mark_outliers (dmriprep cohort report). Needs 5 values.
export function madOutliers(values: Num[], side: -1 | 0 | 1 = 0, limit = 3): number[] {
  const present = values.map((v, i) => [i, v] as [number, Num]).filter(([, v]) => v !== null && Number.isFinite(v)) as [number, number][];
  if (present.length < 5) return [];
  const median = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  };
  const v = present.map(([, x]) => x);
  const med = median(v);
  const mad = 1.4826 * median(v.map((x) => Math.abs(x - med)));
  const dev = (x: number) => (x - med) * (side || 1);
  if (mad === 0) return present.filter(([, x]) => (side ? dev(x) > 0 : x !== med)).map(([i]) => i);
  return present.filter(([, x]) => (side ? dev(x) : Math.abs(dev(x))) > limit * mad).map(([i]) => i);
}

// ---------------------------------------------------------------- columns

export function column(table: Table, name: string): Num[] {
  return table.rows.map((r) => toNumber(r[name]));
}

export function hasColumn(table: Table, name: string): boolean {
  return table.columns.includes(name);
}

// ---------------------------------------------------------------- per volume charts

export interface Series {
  name: string;
  values: Num[];
  marks?: number[]; // indexes drawn as flagged points
  bars?: boolean;
}

export interface ChartSpec {
  title: string;
  yLabel: string;
  x: number[];
  xLabel: string;
  series: Series[];
  note?: string;
}

function volumeAxis(table: Table): number[] {
  const v = column(table, 'volume');
  return v.map((x, i) => (x === null ? i : x));
}

// EDDY_motion.tsv / motion.tsv (qc_metrics.eddy_motion): volume, original_index, bval, trans_x/y/z (mm),
// rot_x/y/z (deg), framewise_displacement, rms_relative_to_first, rms_relative_to_previous, outlier_slices
// (blank without eddy --repol).
export interface MotionSeries {
  volume: number[];
  originalIndex: Num[];
  bval: Num[];
  fd: Num[];
  outlierSlices: Num[];
  hasOutlierSlices: boolean;
  translation: { x: Num[]; y: Num[]; z: Num[] };
  rotation: { x: Num[]; y: Num[]; z: Num[] };
  rmsFirst: Num[];
  rmsPrevious: Num[];
  fdOutliers: number[]; // unusually high FD (3 scaled MADs above the median)
  volumesWithOutlierSlices: number[];
}

export function parseMotion(table: Table): MotionSeries {
  const outlierSlices = column(table, 'outlier_slices');
  const fd = column(table, 'framewise_displacement');
  return {
    volume: volumeAxis(table),
    originalIndex: column(table, 'original_index'),
    bval: column(table, 'bval'),
    fd,
    outlierSlices,
    hasOutlierSlices: outlierSlices.some((v) => v !== null),
    translation: { x: column(table, 'trans_x'), y: column(table, 'trans_y'), z: column(table, 'trans_z') },
    rotation: { x: column(table, 'rot_x'), y: column(table, 'rot_y'), z: column(table, 'rot_z') },
    rmsFirst: column(table, 'rms_relative_to_first'),
    rmsPrevious: column(table, 'rms_relative_to_previous'),
    // the first volume has FD 0 by definition (the mean of the backend skips it too)
    fdOutliers: madOutliers(fd.map((v, i) => (i === 0 ? null : v)), 1),
    volumesWithOutlierSlices: outlierSlices.map((v, i) => [v, i] as [Num, number]).filter(([v]) => (v ?? 0) > 0).map(([, i]) => i),
  };
}

export function motionCharts(table: Table): ChartSpec[] {
  const m = parseMotion(table);
  const charts: ChartSpec[] = [{
    title: 'Framewise displacement', yLabel: 'FD (mm)', x: m.volume, xLabel: 'Volume',
    series: [{ name: 'FD', values: m.fd, marks: m.fdOutliers }],
    note: m.fdOutliers.length ? `${m.fdOutliers.length} volume(s) with unusually high FD (> 3 scaled MADs above the median)` : undefined,
  }];
  if (m.hasOutlierSlices) {
    charts.push({ title: 'Outlier slices replaced by eddy', yLabel: 'Slices', x: m.volume, xLabel: 'Volume',
      series: [{ name: 'Outlier slices', values: m.outlierSlices, bars: true, marks: m.volumesWithOutlierSlices }],
      note: `${m.volumesWithOutlierSlices.length} volume(s) with outlier slices` });
  }
  charts.push({ title: 'Translation (relative to the first volume)', yLabel: 'mm', x: m.volume, xLabel: 'Volume',
    series: [{ name: 'x', values: m.translation.x }, { name: 'y', values: m.translation.y }, { name: 'z', values: m.translation.z }] });
  charts.push({ title: 'Rotation (relative to the first volume)', yLabel: 'deg', x: m.volume, xLabel: 'Volume',
    series: [{ name: 'x', values: m.rotation.x }, { name: 'y', values: m.rotation.y }, { name: 'z', values: m.rotation.z }] });
  return charts;
}

// IMAGE_ndc.tsv / image_ndc.tsv (QC_Report.imageQC): stage (raw | preprocessed), volume, original_index, bval,
// neighbor, ndc, bad_slices. One series per stage.
export function ndcCharts(table: Table): ChartSpec[] {
  const stages: string[] = [];
  table.rows.forEach((r) => { const s = r.stage || ''; if (!stages.includes(s)) stages.push(s); });
  const byStage = stages.map((s) => table.rows.filter((r) => (r.stage || '') === s));
  // the stages are aligned on the original gradient index (the preprocessed image has fewer volumes)
  const idx = hasColumn(table, 'original_index') ? 'original_index' : 'volume';
  const xOf = (r: Record<string, string>, i: number) => toNumber(r[idx]) ?? toNumber(r.volume) ?? i;
  const xs = Array.from(new Set(table.rows.map(xOf))).sort((a, b) => a - b);
  const at = (rows: Record<string, string>[], key: string) => {
    const map = new Map<number, Num>();
    rows.forEach((r, i) => map.set(xOf(r, i), toNumber(r[key])));
    return xs.map((x) => (map.has(x) ? (map.get(x) as Num) : null));
  };
  const ndc = byStage.map((rows, i) => {
    const values = at(rows, 'ndc');
    return { name: stages[i] || 'ndc', values, marks: madOutliers(values, -1) };
  });
  const bad = byStage.map((rows, i) => ({ name: stages[i] || 'bad slices', values: at(rows, 'bad_slices') }));
  const xLabel = idx === 'original_index' ? 'Original volume index' : 'Volume';
  const flagged = ndc.reduce((n, s) => n + (s.marks?.length || 0), 0);
  return [
    { title: 'Neighboring DWI correlation', yLabel: 'NDC', x: xs, xLabel: xLabel, series: ndc,
      note: flagged ? `${flagged} unusually low value(s) (> 3 scaled MADs below the median of the stage)` : undefined },
    { title: 'Bad slices per volume', yLabel: 'Slices', x: xs, xLabel: xLabel, series: bad },
  ];
}

// DTI_fit.tsv / fit.tsv (DTI_Estimate.fitQC): volume, original_index, bval, fit_r2, fit_corr, poor_fit_slices
export function fitCharts(table: Table): ChartSpec[] {
  const x = volumeAxis(table);
  const r2 = column(table, 'fit_r2');
  const marks = madOutliers(r2, -1);
  return [
    { title: 'Tensor fit R²', yLabel: 'R²', x, xLabel: 'Volume', series: [{ name: 'R²', values: r2, marks }],
      note: marks.length ? `${marks.length} volume(s) with unusually low R² (> 3 scaled MADs below the median)` : undefined },
    { title: 'Poorly fitted slices', yLabel: 'Slices', x, xLabel: 'Volume',
      series: [{ name: 'Poorly fitted slices', values: column(table, 'poor_fit_slices'), bars: true }] },
  ];
}

export function perVolumeCharts(kind: string, table: Table): ChartSpec[] {
  if (kind === 'motion') return motionCharts(table);
  if (kind === 'ndc') return ndcCharts(table);
  if (kind === 'fit') return fitCharts(table);
  return [];
}

// ---------------------------------------------------------------- summaries

// Descriptions of the summary columns (qc_metrics.py, DWI_Denoise.py, GIBBS_Correct.py, QC_Report.CreateCSV)
export const SUMMARY_LABELS: Record<string, string> = {
  mean_fd: 'Mean framewise displacement (mm)',
  max_fd: 'Max framewise displacement (mm)',
  max_translation: 'Max translation from the first volume (mm)',
  max_rotation: 'Max rotation from the first volume (deg)',
  max_rel_translation: 'Max translation between volumes (mm)',
  max_rel_rotation: 'Max rotation between volumes (deg)',
  outlier_slices: 'Outlier slices replaced by eddy',
  outlier_slices_percent: 'Outlier slices (%)',
  snr_b0: 'b=0 SNR (eddy)',
  volumes: 'Volumes',
  ndc: 'Neighboring DWI correlation',
  bad_slices: 'Bad slices',
  bad_slices_percent: 'Bad slices (%)',
  bad_slice_volumes: 'Volumes with bad slices',
  coherence: 'b-table fiber coherence index',
  coherence_best: 'Best coherence index (flipped axis)',
  coherence_best_flip: 'Flip with the best coherence',
  fit_r2_mean: 'Mean tensor fit R²',
  fit_r2_min: 'Min tensor fit R²',
  fit_corr_mean: 'Mean fit correlation',
  fit_corr_min: 'Min fit correlation',
  poor_fit_slices: 'Poorly fitted slices',
  fit_excluded_voxels_percent: 'Voxels excluded from the fit (%)',
  denoise_method: 'Denoising method',
  removed_std_b0: 'Std of the removed signal, b=0',
  removed_std_dwi: 'Std of the removed signal, DWI',
  noise_residual_rms: 'Noise residual RMS (median)',
  noise_sigma: 'Noise sigma (median)',
  snr_b0_mppca: 'b=0 SNR (MP-PCA sigma)',
  gibbs_mean_abs_change_percent: 'Mean absolute change (%)',
  image_name: 'Image',
  original_number_of_gradients: 'Input gradients',
  remaining_number_of_gradients: 'Remaining gradients',
  number_of_excluded_gradients: 'Excluded gradients',
  number_of_stripped_gradients: 'Stripped gradients (baseline-only image)',
  rms_larger_than_1: 'Volumes with RMS movement > 1 mm',
  rms_larger_than_2: 'Volumes with RMS movement > 2 mm',
  rms_larger_than_3: 'Volumes with RMS movement > 3 mm',
};

export function summaryLabel(key: string): string {
  if (SUMMARY_LABELS[key]) return SUMMARY_LABELS[key];
  const cnr = /^cnr_b(\d+)$/.exec(key);
  if (cnr) return `CNR b=${cnr[1]} (eddy)`;
  const ndcShell = /^ndc_b(\d+)$/.exec(key);
  if (ndcShell) return `Neighboring DWI correlation b=${ndcShell[1]}`;
  const map = /^cnr_map(\d+)$/.exec(key);
  if (map) return `CNR map ${map[1]} (eddy)`;
  return key.replace(/_/g, ' ');
}

export interface SummaryEntry { key: string; label: string; value: string }
export interface PairedEntry { key: string; label: string; raw: string; qced: string }

// Values of a one-row summary table.
export function summaryEntries(table: Table, row = 0): SummaryEntry[] {
  const r = table.rows[row];
  if (!r) return [];
  return table.columns.map((key) => ({ key, label: summaryLabel(key), value: r[key] ?? '' }));
}

// IMAGE_QC.tsv has every value twice, raw_<name> (input) and qced_<name> (preprocessed): one row per name.
export function pairedSummary(entries: SummaryEntry[], prefixes: [string, string] = ['raw_', 'qced_']):
  { paired: PairedEntry[]; rest: SummaryEntry[] } {
  const paired: PairedEntry[] = [];
  const byName = new Map<string, PairedEntry>();
  const rest: SummaryEntry[] = [];
  for (const e of entries) {
    const p = prefixes.findIndex((x) => e.key.startsWith(x));
    if (p < 0) { rest.push(e); continue; }
    const name = e.key.slice(prefixes[p].length);
    let pe = byName.get(name);
    if (!pe) { pe = { key: name, label: summaryLabel(name), raw: '', qced: '' }; byName.set(name, pe); paired.push(pe); }
    if (p === 0) pe.raw = e.value; else pe.qced = e.value;
  }
  return { paired, rest };
}

// ---------------------------------------------------------------- registration / profile QC

// registration_qc.csv (registration_qc.py): id, subject, session, ..., combined_score, combined_robust_z,
// mahalanobis_d/_p, mahal_top_contrib, is_outlier, outlier_rule
export function registrationSummary(table: Table) {
  const flagged = table.rows.filter((r) => isTrue(r.is_outlier));
  const contrib: Record<string, number> = {};
  flagged.forEach((r) => { if (r.mahal_top_contrib) contrib[r.mahal_top_contrib] = (contrib[r.mahal_top_contrib] || 0) + 1; });
  return {
    total: table.rows.length,
    flagged: flagged.length,
    flaggedIds: flagged.map((r) => r.id || `${r.subject}_${r.session}`),
    rule: table.rows[0]?.outlier_rule || '',
    topContributors: Object.entries(contrib).sort((a, b) => b[1] - a[1]),
  };
}

// profile_qc_<ref>.csv (profile_qc.py): one row per (tract, metric, subject_session) with the decision of its
// (tract, subject_session): is_value_outlier, is_shape_outlier, is_outlier. Counts per tract of the decisions.
export interface TractQc { tract: string; profiles: number; value: number; shape: number; outliers: number }

export function profileQcByTract(table: Table): TractQc[] {
  const groups = new Map<string, Record<string, string>>();
  for (const r of table.rows) {
    const key = `${r.tract}\u0000${r.subject_session}`;
    if (!groups.has(key)) groups.set(key, r);
  }
  const tracts = new Map<string, TractQc>();
  for (const r of groups.values()) {
    let t = tracts.get(r.tract);
    if (!t) { t = { tract: r.tract, profiles: 0, value: 0, shape: 0, outliers: 0 }; tracts.set(r.tract, t); }
    t.profiles += 1;
    if (isTrue(r.is_value_outlier)) t.value += 1;
    if (isTrue(r.is_shape_outlier)) t.shape += 1;
    if (isTrue(r.is_outlier)) t.outliers += 1;
  }
  return Array.from(tracts.values()).sort((a, b) => a.tract.localeCompare(b.tract));
}

// excluded_cases.csv (profile_qc.write_excluded_cases): sub, ses, prefix, age_<units>, tract, reason
export function countBy(table: Table, columnName: string): [string, number][] {
  const out: Record<string, number> = {};
  table.rows.forEach((r) => { const k = r[columnName] ?? ''; out[k] = (out[k] || 0) + 1; });
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}

// ---------------------------------------------------------------- profiles

export interface ProfileData {
  arc: number[];
  cases: { id: string; values: Num[] }[];
}

const ARC_COLUMN = /^arc[ _]?length$/i;

// <tract>_<metric>.csv of EXTRACT_Profile ("Arc Length" + one column per case, or "case_id" + one column per arc
// length with resultCaseColumnwise false) or of gather ("Arc_Length" + one column per dataset).
export function parseProfile(table: Table): ProfileData {
  if (!table.columns.length) return { arc: [], cases: [] };
  const first = table.columns[0];
  if (first === 'case_id') {
    const cols = table.columns.slice(1);
    return {
      arc: cols.map((c, i) => toNumber(c) ?? i),
      cases: table.rows.map((r) => ({ id: r.case_id, values: cols.map((c) => toNumber(r[c])) })),
    };
  }
  const arcCol = table.columns.find((c) => ARC_COLUMN.test(c)) ?? first;
  return {
    arc: table.rows.map((r, i) => toNumber(r[arcCol]) ?? i),
    cases: table.columns.filter((c) => c !== arcCol).map((c) => ({ id: c, values: table.rows.map((r) => toNumber(r[c])) })),
  };
}

// Mean over the cases at each arc length position.
export function profileMean(p: ProfileData): Num[] {
  return p.arc.map((_, i) => {
    const v = p.cases.map((c) => c.values[i]).filter((x) => x !== null) as number[];
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
}

// <tract>_<metric>_agebinstats.csv (profile_qc.write_agebin_stats): Arc_Length + <bin>_mean / <bin>_std / <bin>_N /
// <bin>_p<percentile>: the mean and std of each age bin.
// <bin>_N is the number of profiles at each position (n: undefined without that column).
export function parseAgeBinStats(table: Table): { arc: number[]; bins: { label: string; mean: Num[]; std: Num[]; n?: Num[] }[] } {
  const arcCol = table.columns.find((c) => ARC_COLUMN.test(c)) ?? table.columns[0];
  const arc = table.rows.map((r, i) => toNumber(r[arcCol]) ?? i);
  const bins = table.columns.filter((c) => c.endsWith('_mean')).map((c) => {
    const label = c.slice(0, -'_mean'.length);
    const n = hasColumn(table, `${label}_N`) ? column(table, `${label}_N`) : undefined;
    return { label, mean: column(table, c), std: column(table, `${label}_std`), ...(n ? { n } : {}) };
  });
  return { arc, bins };
}

// ---------------------------------------------------------------- table display

// Numbers with up to 4 decimals (exponent notation for very small/large values); other text as is.
export function formatValue(value: unknown): string {
  const s = String(value ?? '');
  const n = toNumber(s);
  if (n === null || /^-?\d+$/.test(s.trim())) return s;
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e6 || a < 1e-3) return n.toExponential(3);
  return String(Number(n.toFixed(4)));
}

// Numbers before text, numbers by value, text alphabetically.
export function compareValues(a: unknown, b: unknown): number {
  const x = toNumber(a);
  const y = toNumber(b);
  if (x !== null && y !== null) return x - y;
  if (x !== null) return -1;
  if (y !== null) return 1;
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true });
}

// Filter expression on a column: '>0.5', '<= 2', '=True', '!=x', or text the value contains (case-insensitive).
// Without a column the text is searched in every column.
export function rowMatches(row: Record<string, string>, columnName: string | null, expr: string): boolean {
  const e = expr.trim();
  if (!e) return true;
  const values = columnName ? [row[columnName] ?? ''] : Object.values(row);
  const m = /^(>=|<=|!=|>|<|=)\s*(.*)$/.exec(e);
  if (m && columnName) {
    const [, op, rhs] = m;
    const v = values[0];
    const x = toNumber(v);
    const y = toNumber(rhs);
    if (op === '=' || op === '!=') {
      const eq = x !== null && y !== null ? x === y : v.trim().toLowerCase() === rhs.trim().toLowerCase();
      return op === '=' ? eq : !eq;
    }
    if (x === null || y === null) return false;
    return op === '>' ? x > y : op === '<' ? x < y : op === '>=' ? x >= y : x <= y;
  }
  const needle = e.toLowerCase();
  return values.some((v) => String(v).toLowerCase().includes(needle));
}

// Last *lines* lines of a text.
export function tail(text: string, lines: number): { text: string; total: number; shown: number } {
  const all = text.replace(/\n$/, '').split(/\r?\n/);
  const shown = Math.min(lines, all.length);
  return { text: all.slice(all.length - shown).join('\n'), total: all.length, shown };
}
