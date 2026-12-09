import { describe, it, expect } from 'vitest';
import { parseTable } from 'src/utils/table';
import { parseAgeBinStats, parseProfile } from 'src/qc/parsers';
import {
  ageMonthsFromName, ageMonthsOfRow, alignToArc, bandsOn, binForAge, binRanges, binStats, chooseBin, deviation, findCase,
  findProfileTable, focusOfRow, isProfileQcTable, overallStats, parseBinLabel, pooledStats, subjectSessionOf,
} from 'src/qc/norm';
import { areaPath } from 'src/qc/chart';
import { dwiViewerLink, tractViewerLink, viewerLink } from 'src/qc/viewerLinks';

// synthetic tables shaped as EXTRACT_Profile (<tract>_<metric>.csv) and profile_qc.write_agebin_stats
const PROFILE = [
  'Arc Length,sub-001_ses-002m_run-1,sub-002_ses-006m_run-1,sub-003_ses-024m_run-1,sub-004_ses-V02_run-1',
  '-2,0.30,0.40,0.50,0.45',
  '0,0.32,0.42,0.52,0.47',
  '2,0.34,0.44,0.54,',
].join('\n');
const AGEBIN = [
  'Arc_Length,0-3m_mean,0-3m_std,0-3m_N,0-3m_p50,4-9m_mean,4-9m_std,4-9m_N,10-60m_mean,10-60m_std,10-60m_N',
  '-2,0.30,0.02,10,0.30,0.40,0.03,20,0.50,0.04,30',
  '0,0.32,0.02,10,0.32,0.42,0.03,20,0.52,0.04,30',
  '2,0.34,0.02,10,0.34,0.44,0.03,20,0.54,0.04,30',
].join('\n');
const profile = parseProfile(parseTable(PROFILE, 'CST_L_FA.csv'));
const stats = parseAgeBinStats(parseTable(AGEBIN, 'CST_L_FA_agebinstats.csv'));

describe('age bins', () => {
  it('parses the bin labels of profile_qc (months, inclusive, oldest open-ended)', () => {
    expect(parseBinLabel('4-9m')).toEqual({ lo: 4, hi: 9 });
    expect(parseBinLabel('adult')).toBeNull();
    expect(binRanges(['10-60m', '0-3m', '4-9m']).map((b) => [b.label, b.lo, b.hi])).toEqual([
      ['0-3m', 0, 3], ['4-9m', 4, 9], ['10-60m', 10, Infinity]]);
    const labels = stats.bins.map((b) => b.label);
    expect([0, 3.5, 4, 9.9, 10, 200].map((a) => binForAge(a, labels))).toEqual(['0-3m', '0-3m', '4-9m', '4-9m', '10-60m', '10-60m']);
    expect(binForAge(null, labels)).toBeNull();
    expect(binForAge(-1, labels)).toBeNull();
  });

  it('reads ages from profile QC rows and column names', () => {
    expect(ageMonthsOfRow({ age_years: '0.5' })).toBeCloseTo(6);
    expect(ageMonthsOfRow({ age_months: '3.0' })).toBe(3);
    expect(ageMonthsOfRow({ age_weeks: '' })).toBeNull();
    expect(ageMonthsFromName('sub-001_ses-012m_acq-x')).toBe(12);
    expect(ageMonthsFromName('sub-001_ses-V02_space-ACPC')).toBeNull();
    expect(ageMonthsFromName('sub-001_ses-12mo')).toBeNull();
  });

  it('chooses the bin of the row, else of the age, else none', () => {
    const labels = stats.bins.map((b) => b.label);
    expect(chooseBin(labels, { bin: '4-9m', ageMonths: 30 })).toMatchObject({ label: '4-9m', how: 'bin' });
    expect(chooseBin(labels, { bin: 'other', ageMonths: 30 })).toMatchObject({ label: '10-60m', how: 'age' });
    expect(chooseBin(labels, { name: 'sub-002_ses-006m_run-1' })).toMatchObject({ label: '4-9m', how: 'age', ageMonths: 6 });
    expect(chooseBin(labels, { name: 'sub-004_ses-V02_run-1' })).toEqual({ label: null, how: 'none', ageMonths: null });
    expect(chooseBin([], { ageMonths: 5 })).toMatchObject({ label: null, how: 'none' });
  });
});

describe('subjects', () => {
  it('finds the profile column of a profile QC subject', () => {
    expect(subjectSessionOf('sub-1_ses-2_run-1')).toBe('sub-1_ses-2');
    expect(findCase(profile.cases, 'sub-002_ses-006m_run-1')?.id).toBe('sub-002_ses-006m_run-1');
    expect(findCase(profile.cases, 'sub-003_ses-024m')?.id).toBe('sub-003_ses-024m_run-1');
    expect(findCase(profile.cases, 'sub-009_ses-001m_run-1')).toBeNull();
    expect(findCase([{ id: 'a_b_1' }, { id: 'a_b_2' }], 'a_b')).toBeNull(); // ambiguous
  });

  it('reads the focus of a profile QC row', () => {
    const row = { tract: 'CST_L', metric: 'fa', subject_session: 'sub-001_ses-002m_run-1', age_years: '0.25', bin: '0-3m',
      is_outlier: 'True' };
    expect(focusOfRow(row)).toEqual({ tract: 'CST_L', metric: 'fa', subject: 'sub-001_ses-002m_run-1', bin: '0-3m', ageMonths: 3,
      flagged: true });
    expect(focusOfRow({ tract: 'x' })).toBeNull();
    expect(isProfileQcTable({ columns: ['tract', 'metric', 'subject_session', 'bin'], rows: [] })).toBe(true);
  });
});

describe('normative statistics', () => {
  it('reads the counts of the age bins', () => {
    expect(stats.bins[0].n).toEqual([10, 10, 10]);
    expect(binStats(stats, '4-9m')).toMatchObject({ mean: [0.4, 0.42, 0.44], n: 20, source: 'age bin 4-9m' });
    expect(binStats(stats, 'none')).toBeNull();
  });

  it('pools the age bins into the overall statistics', () => {
    const p = pooledStats(stats);
    expect(p?.n).toBe(60);
    expect(p?.mean[0]).toBeCloseTo((10 * 0.3 + 20 * 0.4 + 30 * 0.5) / 60);
    // pooled variance: within-bin + between-bin
    const m = (10 * 0.3 + 20 * 0.4 + 30 * 0.5) / 60;
    const ss = 9 * 0.02 ** 2 + 19 * 0.03 ** 2 + 29 * 0.04 ** 2 + 10 * (0.3 - m) ** 2 + 20 * (0.4 - m) ** 2 + 30 * (0.5 - m) ** 2;
    expect(p?.std[0]).toBeCloseTo(Math.sqrt(ss / 59));
    expect(pooledStats({ arc: [0], bins: [{ label: 'x', mean: [1], std: [1] }] })).toBeNull(); // no counts
  });

  it('falls back to the other profiles of the table', () => {
    const o = overallStats(profile, 'sub-001_ses-002m_run-1');
    expect(o.n).toBe(3);
    expect(o.mean[0]).toBeCloseTo((0.4 + 0.5 + 0.45) / 3);
    expect(o.mean[2]).toBeCloseTo((0.44 + 0.54) / 2);
    expect(o.std[0]).toBeCloseTo(0.05);
  });

  it('aligns the reference on the arc positions of the profile', () => {
    expect(alignToArc([-2, 0, 2], [0, 2, 4], [1, 2, 3])).toEqual([null, 1, 2]);
    expect(alignToArc([0, 1], [10, 11], [5, 6])).toEqual([5, 6]); // same length, other arc values: by index
    expect(alignToArc([0, 1, 2], [10, 11], [5, 6])).toEqual([null, null, null]);
  });

  it('draws mean -/+ 1 and 2 SD and counts the positions outside', () => {
    const b = bandsOn(profile.arc, binStats(stats, '0-3m')!);
    expect(b.sd1.lower[0]).toBeCloseTo(0.28);
    expect(b.sd2.upper[2]).toBeCloseTo(0.38);
    const d = deviation([0.30, 0.355, 0.45], b);
    expect(d).toMatchObject({ positions: 3, outside1: 2, outside2: 1 });
    expect(d.meanZ).toBeCloseTo((0 + 1.75 + 5.5) / 3);
    expect(deviation([null, null, null], b).meanZ).toBeNull();
  });

  it('builds closed band paths with gaps', () => {
    const id = (v: number) => v;
    expect(areaPath([0, 1, 2], [0, null, 0], [1, 1, 1], id, id)).toBe('M0.0,1.0L0.0,0.0ZM2.0,1.0L2.0,0.0Z');
    expect(areaPath([0, 1], [0, 0], [1, 2], id, id)).toBe('M0.0,1.0L1.0,2.0L1.0,0.0L0.0,0.0Z');
  });
});

describe('findProfileTable', () => {
  const tree: Record<string, string[]> = {
    '/p': ['FA/', 'MD/', 'notes.txt'],
    '/p/FA': ['CST_L_FA.csv', 'CST_R_FA.csv'],
    '/g': ['CST_L/'],
    '/g/CST_L': ['CST_L_fa.csv'],
  };
  const lister = async (path: string) => (tree[path] ?? []).map((n) => ({
    name: n.replace(/\/$/, ''), path: `${path}/${n.replace(/\/$/, '')}`, is_dir: n.endsWith('/') }));

  it('finds the table in a metric or tract folder, metric case ignored', async () => {
    expect(await findProfileTable('/p', 'CST_L', 'fa', lister as any)).toBe('/p/FA/CST_L_FA.csv');
    expect(await findProfileTable('/g', 'CST_L', 'FA', lister as any)).toBe('/g/CST_L/CST_L_fa.csv');
    expect(await findProfileTable('/p', 'UF_L', 'fa', lister as any)).toBeNull();
  });
});

describe('viewer links', () => {
  it('links DWI images and fiber folders to /dmriviewer', () => {
    expect(dwiViewerLink('/o/a_QCed.nrrd')).toEqual({ path: '/dmriviewer', query: { tab: 'dwi', file: '/o/a_QCed.nrrd' } });
    expect(tractViewerLink('/o/f', ['a.vtk', 'b.vtp'])).toEqual({ path: '/dmriviewer', query: { tab: 'tract', folder: '/o/f', files: 'a.vtk,b.vtp' } });
    expect(tractViewerLink('/o/f', ['a,b.vtk']).query.files).toBeUndefined();
    expect(viewerLink({ section: 'viewers', kind: 'fibers', path: '/o/pf', name: 'pf', label: '', role: 'fibers', source: 'other' }))
      .toEqual({ path: '/dmriviewer', query: { tab: 'tract', folder: '/o/pf' } });
    expect(viewerLink({ section: 'logs', kind: 'log', path: '/o/log.txt', name: 'log.txt', label: '', role: 'log', source: 'other' })).toBeNull();
  });
});
