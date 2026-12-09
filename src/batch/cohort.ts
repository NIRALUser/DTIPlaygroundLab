// Cohort QC of a dmriprep batch: the distribution of one value of batch/qc_table.tsv across the datasets
// (dmriprep batch-report / bids ... group, dtiplayground/dmri/preprocessing/batch_report.py). Pure functions.
import { Table, toNumber } from 'src/utils/table';
import { madOutliers, summaryLabel } from 'src/qc/parsers';

export type Side = -1 | 0 | 1;

// Columns batch-report marks in qc_report.html, with the side of the unusual values (batch_report.OUTLIER_COLUMNS):
// 0 both sides, 1 high values, -1 low values.
export const REPORT_MARKED: Record<string, Side> = {
  excluded_volumes: 0, mean_fd: 1, outlier_slices_percent: 1, fit_r2_mean: -1, poor_fit_slices: 1, qced_ndc: -1,
  qced_bad_slices: 1,
};

// Side of the bad values of the other columns. batch-report does not mark them: mask volume, FA, SNR and CNR change
// with age and acquisition, so a marked value there is a hint, not a QC failure.
const SIDES: [RegExp, Side][] = [
  [/^(max_fd|max_translation|max_rotation|max_rel_translation|max_rel_rotation)$/, 1],
  [/^(qced_bad_slices_percent|raw_bad_slices|raw_bad_slices_percent|bad_slices(_percent)?|outlier_slices)$/, 1],
  [/^(snr_|cnr_)/, -1],
  [/^(fit_r2_min|fit_corr_mean|fit_corr_min|raw_ndc|ndc(_b\d+)?|raw_coherence|qced_coherence)$/, -1],
  [/^(fit_excluded_voxels_percent|rms_larger_than_\d)$/, 1],
];

// Columns that are not values of a dataset
const NOT_METRIC = /^(id|subject|session|state|output_dir|qced_coherence_best_flip|coherence_best_flip|denoise_method)$/;

const EXTRA_LABELS: Record<string, string> = {
  minutes: 'Run time (min)',
  input_volumes: 'Input volumes',
  output_volumes: 'Output volumes',
  stripped_volumes: 'Volumes stripped after eddy',
  excluded_volumes: 'Excluded volumes',
  mask_ml: 'Brain mask volume (ml)',
  mean_fa: 'Mean FA in the mask',
  raw_ndc: 'Neighboring DWI correlation (raw)',
  qced_ndc: 'Neighboring DWI correlation (preprocessed)',
  raw_bad_slices: 'Bad slices (raw)',
  qced_bad_slices: 'Bad slices (preprocessed)',
  qced_bad_slices_percent: 'Bad slices (preprocessed, %)',
  raw_coherence: 'b-table coherence index (raw)',
  qced_coherence: 'b-table coherence index (preprocessed)',
};

export function metricLabel(column: string): string {
  return EXTRA_LABELS[column] ?? summaryLabel(column);
}

export function metricSide(column: string): Side {
  if (column in REPORT_MARKED) return REPORT_MARKED[column];
  const hit = SIDES.find(([re]) => re.test(column));
  return hit ? hit[1] : 0;
}

export function reportMarks(column: string): boolean {
  return column in REPORT_MARKED;
}

function numericCount(table: Table, column: string): number {
  return table.rows.reduce((n, r) => n + (toNumber(r[column]) !== null ? 1 : 0), 0);
}

// Columns with at least one numeric value, in the order of the table.
export function numericColumns(table: Table): string[] {
  return table.columns.filter((c) => !NOT_METRIC.test(c) && numericCount(table, c) > 0);
}

// Values shown by default (mini-charts), in this order, when the table has them: motion, eddy outlier slices, SNR, the
// CNR shell with the most values, tensor fit, image QC, excluded volumes, mean FA and mask volume.
export const DEFAULT_METRICS = ['mean_fd', 'max_fd', 'outlier_slices_percent', 'snr_b0', 'snr_b0_mppca', '<cnr>',
  'fit_r2_mean', 'poor_fit_slices', 'qced_ndc', 'qced_bad_slices_percent', 'excluded_volumes', 'mean_fa', 'mask_ml'];

// The CNR column of qc_table with the most values (ties: the shell closest to b=1000).
export function mainCnrColumn(table: Table): string | null {
  const cnr = table.columns.filter((c) => /^cnr_b\d+$/.test(c))
    .map((c) => ({ c, n: numericCount(table, c), b: Number(c.slice(5)) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || Math.abs(a.b - 1000) - Math.abs(b.b - 1000) || a.b - b.b);
  return cnr.length ? cnr[0].c : null;
}

// Default metrics present in the table with values for at least *minValues* datasets (all of them when fewer).
export function defaultMetrics(table: Table, minValues = 5): string[] {
  const need = Math.max(1, Math.min(minValues, table.rows.length));
  const cnr = mainCnrColumn(table);
  return DEFAULT_METRICS.map((m) => (m === '<cnr>' ? cnr : m))
    .filter((m): m is string => !!m && table.columns.includes(m) && numericCount(table, m) >= need);
}

export interface CohortPoint {
  row: number; // row of qc_table
  id: string;
  value: number;
  outlier: boolean;
}

export interface CohortStats {
  n: number;
  missing: number; // datasets without a value
  min: number;
  max: number;
  q1: number;
  median: number;
  q3: number;
  mad: number; // scaled MAD (1.4826 x median absolute deviation)
  lower: number | null; // outlier limits (median -/+ limit x MAD) on the side(s) used
  upper: number | null;
}

export interface Cohort {
  column: string;
  label: string;
  side: Side | null; // null: no outlier marking
  points: CohortPoint[];
  stats: CohortStats | null;
  outliers: CohortPoint[]; // highest deviation first
}

// numpy.percentile (linear interpolation) of sorted values
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function rowId(row: Record<string, string>, index: number): string {
  return row.id || [row.subject, row.session].filter((x) => x).join('_') || `row ${index + 1}`;
}

// Values of *column*, the datasets more than *limit* scaled MADs from the median on *side* (madOutliers, the rule of
// batch-report; null: none marked) and the box statistics.
export function cohortOf(table: Table, column: string, side: Side | null = metricSide(column), limit = 3): Cohort {
  const values = table.rows.map((r) => toNumber(r[column]));
  const flagged = new Set(side === null ? [] : madOutliers(values, side, limit));
  const points: CohortPoint[] = [];
  values.forEach((v, i) => {
    if (v !== null && Number.isFinite(v)) points.push({ row: i, id: rowId(table.rows[i], i), value: v, outlier: flagged.has(i) });
  });
  let stats: CohortStats | null = null;
  if (points.length) {
    const s = points.map((p) => p.value).sort((a, b) => a - b);
    const median = quantile(s, 0.5);
    const mad = 1.4826 * quantile(s.map((x) => Math.abs(x - median)).sort((a, b) => a - b), 0.5);
    const limits = side !== null && points.length >= 5 && mad > 0;
    stats = {
      n: s.length, missing: values.length - s.length, min: s[0], max: s[s.length - 1],
      q1: quantile(s, 0.25), median, q3: quantile(s, 0.75), mad,
      lower: limits && side !== 1 ? median - limit * mad : null,
      upper: limits && side !== -1 ? median + limit * mad : null,
    };
  }
  const med = stats?.median ?? 0;
  const outliers = points.filter((p) => p.outlier).sort((a, b) => Math.abs(b.value - med) - Math.abs(a.value - med));
  return { column, label: metricLabel(column), side, points, stats, outliers };
}

export function sideLabel(side: Side | null): string {
  if (side === null) return 'not marked';
  return side === 1 ? 'high values' : side === -1 ? 'low values' : 'both sides';
}
