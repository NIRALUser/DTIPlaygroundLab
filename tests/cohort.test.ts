import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parseTable, Table } from 'src/utils/table';
import {
  cohortOf, defaultMetrics, mainCnrColumn, metricLabel, metricSide, numericColumns, quantile, reportMarks, rowId,
} from 'src/batch/cohort';
import { swarmOffsets } from 'src/qc/chart';

// qc_table.tsv of batch_report.write_report (5 datasets, synthetic ids)
const real = parseTable(readFileSync(join(__dirname, 'fixtures', 'batch', 'real', 'batch', 'qc_table.tsv'), 'utf8'), 'qc_table.tsv');

function table(columns: string[], rows: (string | number)[][]): Table {
  return { columns, rows: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, String(r[i] ?? '')]))) };
}

describe('cohort QC columns', () => {
  it('offers the numeric columns, without ids, state, folder and text values', () => {
    const cols = numericColumns(real);
    expect(cols).toContain('mean_fd');
    expect(cols).toContain('minutes');
    for (const c of ['id', 'subject', 'session', 'state', 'output_dir', 'qced_coherence_best_flip', 'mask_ml', 'mean_fa']) {
      expect(cols).not.toContain(c); // mask_ml / mean_fa are empty in this batch
    }
  });

  it('picks the default metrics present with enough values', () => {
    expect(mainCnrColumn(real)).toBe('cnr_b1000');
    expect(defaultMetrics(real)).toEqual(['mean_fd', 'max_fd', 'outlier_slices_percent', 'snr_b0', 'cnr_b1000', 'fit_r2_mean',
      'poor_fit_slices', 'excluded_volumes']); // qced_ndc has 2 values only
    expect(defaultMetrics(real, 2)).toContain('qced_ndc');
    const small = table(['id', 'mean_fd', 'snr_b0', 'mean_fa'], [['a', 0.1, '', 0.5], ['b', 0.2, 20, 0.4]]);
    expect(defaultMetrics(small)).toEqual(['mean_fd', 'mean_fa']); // fewer datasets than 5: a value for each needed
  });

  it('knows the direction of the unusual values', () => {
    expect([metricSide('mean_fd'), metricSide('fit_r2_mean'), metricSide('excluded_volumes')]).toEqual([1, -1, 0]);
    expect([metricSide('snr_b0'), metricSide('cnr_b2000'), metricSide('max_rotation'), metricSide('mask_ml')]).toEqual([-1, -1, 1, 0]);
    expect(reportMarks('mean_fd')).toBe(true);
    expect(reportMarks('snr_b0')).toBe(false);
    expect(metricLabel('mean_fd')).toBe('Mean framewise displacement (mm)');
    expect(metricLabel('cnr_b1000')).toBe('CNR b=1000 (eddy)');
    expect(metricLabel('mask_ml')).toBe('Brain mask volume (ml)');
  });
});

describe('cohortOf', () => {
  const t = table(['id', 'subject', 'session', 'mean_fd', 'snr_b0'], [
    ['s1', '1', 'a', 0.30, 20], ['s2', '2', 'a', 0.32, 21], ['s3', '3', 'a', 0.29, 19], ['s4', '4', 'a', 0.31, 20.5],
    ['s5', '5', 'a', 0.33, 19.5], ['s6', '6', 'a', 1.50, 5], ['', '7', 'b', '', 20],
  ]);

  it('marks the datasets far from the median on the side of the metric', () => {
    const c = cohortOf(t, 'mean_fd');
    expect(c.points.map((p) => p.id)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6']);
    expect(c.outliers.map((p) => [p.id, p.row])).toEqual([['s6', 5]]);
    expect(c.stats).toMatchObject({ n: 6, missing: 1, min: 0.29, max: 1.5 });
    expect(c.stats?.median).toBeCloseTo(0.315);
    expect(c.stats?.lower).toBeNull();
    expect(c.stats?.upper).toBeGreaterThan(0.33);
    // high FD only: low values are not marked
    expect(cohortOf(table(['id', 'mean_fd'], [['a', 1], ['b', 1.1], ['c', 0.9], ['d', 1], ['e', 1.05], ['f', -5]]), 'mean_fd').outliers).toEqual([]);
  });

  it('follows the side chosen, or marks nothing', () => {
    expect(cohortOf(t, 'snr_b0').outliers.map((p) => p.id)).toEqual(['s6']); // low SNR
    expect(cohortOf(t, 'snr_b0', 1).outliers).toEqual([]);
    expect(cohortOf(t, 'mean_fd', null).outliers).toEqual([]);
    expect(cohortOf(t, 'mean_fd', null).stats?.upper).toBeNull();
    expect(cohortOf(t, 'snr_b0').points.find((p) => p.row === 6)?.id).toBe('7_b'); // no id: subject_session
  });

  it('matches batch-report on the real table', () => {
    const c = cohortOf(real, 'mean_fd');
    expect(c.points).toHaveLength(5);
    expect(c.outliers.every((p) => p.value > (c.stats?.median ?? 0))).toBe(true);
    expect(cohortOf(real, 'qced_ndc').outliers).toEqual([]); // fewer than 5 values
  });

  it('computes numpy-style quantiles and row ids', () => {
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75);
    expect(quantile([5], 0.5)).toBe(5);
    expect(rowId({ subject: 'x' }, 0)).toBe('x');
    expect(rowId({}, 2)).toBe('row 3');
  });
});

describe('swarmOffsets', () => {
  it('spreads overlapping dots without overlap', () => {
    const pos = [10, 10, 10, 11, 50];
    const off = swarmOffsets(pos, 4);
    expect(off[4]).toBe(0);
    for (let i = 0; i < pos.length; i += 1) {
      for (let j = i + 1; j < pos.length; j += 1) {
        expect(Math.hypot(pos[i] - pos[j], off[i] - off[j])).toBeGreaterThanOrEqual(8 * 0.98 ** 0.5 - 1e-9);
      }
    }
  });

  it('keeps the dots within the limit', () => {
    const off = swarmOffsets(Array(50).fill(5), 3, 10);
    expect(off.every((o) => Math.abs(o) <= 10)).toBe(true);
  });
});
