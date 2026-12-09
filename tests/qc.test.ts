import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { parseTable } from 'src/utils/table';

// Fake server folder tree for listDir (path -> entries; folders end with '/')
const tree: Record<string, string[]> = {};
vi.mock('src/api/files', () => {
  const list = async (path: string) => {
    const names = tree[path];
    if (!names) throw new Error('missing ' + path);
    return names.map((n) => ({ name: n.replace(/\/$/, ''), path: `${path}/${n.replace(/\/$/, '')}`, is_dir: n.endsWith('/') }));
  };
  return {
    listDir: list,
    listDirOrEmpty: async (p: string) => { try { return await list(p); } catch (e) { return []; } },
  };
});

import { discoverQc, profileTables, finalizeArtifacts } from 'src/qc/discovery';
import {
  parseMotion, motionCharts, ndcCharts, flagColumns, flaggedRows, madOutliers, isTrue, summaryEntries, pairedSummary,
  registrationSummary, profileQcByTract, countBy, parseProfile, parseAgeBinStats, formatValue, compareValues, rowMatches,
  tail, summaryLabel,
} from 'src/qc/parsers';

function fixture(name: string) {
  const path = fileURLToPath(new URL(`./fixtures/qc/${name}`, import.meta.url));
  return parseTable(readFileSync(path, 'utf8'), path);
}

function setTree(t: Record<string, string[]>) {
  Object.keys(tree).forEach((k) => delete tree[k]);
  Object.assign(tree, t);
}

describe('discoverQc: dmriprep run / batch dataset folder', () => {
  beforeEach(() => setTree({
    '/out': ['log.txt', 'status.json', 'batch_status.yml', 'batch_log.txt', 'sub1_QCed.nrrd',
      'sub1_EDDY_QC.tsv', 'sub1_EDDY_motion.tsv', 'sub1_IMAGE_QC.tsv', 'sub1_IMAGE_ndc.tsv', 'sub1_IMAGE_QC_plot.png',
      'sub1_QC_report.csv', 'sub1_DTI_fit_QC.tsv', 'sub1_DTI_fit.tsv', 'sub1_DTI_fit_carpet.png', 'sub1_DENOISE_QC.tsv',
      'extra.tsv', 'sub1/'],
    '/out/sub1': ['01_DWI_Denoise/', '02_EDDYMOTION_Correct/', '03_QC_Report/', '04_UNKNOWN_Module/'],
    '/out/sub1/01_DWI_Denoise': ['denoise_qc.tsv', 'denoise.png', 'report.md', 'result.yml'],
    '/out/sub1/02_EDDYMOTION_Correct': ['eddy_qc.tsv', 'motion.tsv', 'output_eddied.qc/', 'report.md'],
    '/out/sub1/03_QC_Report': ['image_qc.tsv', 'image_ndc.tsv', 'image_qc.png', 'QC_report.csv', 'QC_Report_images/', 'report.md'],
    '/out/sub1/04_UNKNOWN_Module': ['custom_qc.tsv'],
  }));

  it('classifies the root copies, module files and logs into sections', async () => {
    const d = await discoverQc('/out/');
    expect(d.root).toBe('/out');
    expect(d.rootExists).toBe(true);
    expect(d.truncated).toBe(false);
    const by = (name: string) => d.artifacts.find((a) => a.name === name);
    expect(by('sub1_EDDY_QC.tsv')).toMatchObject({ section: 'motion', kind: 'summary', source: 'root' });
    expect(by('sub1_EDDY_motion.tsv')).toMatchObject({ section: 'motion', kind: 'motion' });
    expect(by('sub1_IMAGE_ndc.tsv')).toMatchObject({ section: 'image', kind: 'ndc' });
    expect(by('sub1_IMAGE_QC_plot.png')).toMatchObject({ section: 'image', kind: 'image' });
    expect(by('sub1_DTI_fit.tsv')).toMatchObject({ section: 'image', kind: 'fit' });
    expect(by('sub1_QC_report.csv')).toMatchObject({ section: 'image', kind: 'summary' });
    expect(by('log.txt')).toMatchObject({ section: 'logs', kind: 'log' });
    expect(by('batch_log.txt')).toMatchObject({ section: 'logs', kind: 'log' });
    expect(by('status.json')).toMatchObject({ section: 'logs', kind: 'status' });
    expect(by('batch_status.yml')).toMatchObject({ section: 'logs', kind: 'status' });
    expect(by('extra.tsv')).toMatchObject({ section: 'other', kind: 'table' });
    expect(by('custom_qc.tsv')).toMatchObject({ section: 'other', kind: 'table' });
    // module originals of root copies are dropped; module-only files are kept
    expect(by('eddy_qc.tsv')).toBeUndefined();
    expect(by('motion.tsv')).toBeUndefined();
    expect(by('image_qc.tsv')).toBeUndefined();
    expect(by('denoise_qc.tsv')).toBeUndefined();
    expect(by('denoise.png')).toMatchObject({ section: 'image', kind: 'image', source: 'module' });
    expect(by('QC_Report_images')).toMatchObject({ section: 'image', kind: 'gallery' });
    expect(d.artifacts.find((a) => a.role === 'eddy_quad')).toMatchObject({ kind: 'pdf', path: '/out/sub1/02_EDDYMOTION_Correct/output_eddied.qc/qc.pdf' });
    expect(d.artifacts.filter((a) => a.role === 'module_report')).toHaveLength(3);
    // the image folders are not listed during the discovery
    expect(d.listed).toBe(6);
  });

  it('links the DWI images to the DWI viewer', async () => {
    const d = await discoverQc('/out');
    expect(d.artifacts.filter((a) => a.section === 'viewers').map((a) => [a.kind, a.name, a.label])).toEqual([
      ['dwi', 'sub1_QCed.nrrd', 'Preprocessed DWI']]);
  });

  it('uses the module files when the root copies are missing', async () => {
    tree['/out'] = ['log.txt', 'sub1/'];
    const d = await discoverQc('/out');
    expect(d.artifacts.find((a) => a.name === 'eddy_qc.tsv')).toMatchObject({ section: 'motion', kind: 'summary', source: 'module' });
    expect(d.artifacts.find((a) => a.name === 'motion.tsv')).toMatchObject({ kind: 'motion' });
    expect(d.artifacts.find((a) => a.name === 'image_ndc.tsv')).toMatchObject({ kind: 'ndc' });
  });

  it('stops at the folder budget and reports a missing folder', async () => {
    const d = await discoverQc('/out', { maxListings: 2 });
    expect(d.truncated).toBe(true);
    expect(d.listed).toBe(2);
    const missing = await discoverQc('/nothing');
    expect(missing.rootExists).toBe(false);
    expect(missing.artifacts).toEqual([]);
  });
});

describe('discoverQc: dmrifiberprofile outputs', () => {
  beforeEach(() => setTree({
    '/fp': ['log.txt', 'protocols.yml', 'datasheet_detected.csv', 'datasheet_detected/'],
    '/fp/datasheet_detected': ['00_EXTRACT_Profile/'],
    '/fp/datasheet_detected/00_EXTRACT_Profile': ['AD/', 'FA/', 'computations/', 'parameterized_fibers/'],
    '/fp/datasheet_detected/00_EXTRACT_Profile/AD': ['AC_olfactory/', 'AC_olfactory_AD.csv', 'CGC_L_AD.csv'],
    '/fp/datasheet_detected/00_EXTRACT_Profile/FA': ['AC_olfactory_FA.csv', 'AC_olfactory_FA_agebinstats.csv'],
    '/qc': ['ProfilesQC_log.txt', 'Profiles/', 'registrationQC/'],
    '/qc/registrationQC': ['registration_qc.csv', 'batch_shifts.csv', 'RegQC_log.txt', 'csf_roi.nii.gz', 'previews/', 'maps/'],
    '/qc/Profiles': ['Profiles_Stats/', 'StatPlots/', 'Profiles_Clean/'],
    '/qc/Profiles/Profiles_Stats': ['batch_shifts_mean.csv', 'excluded_cases.csv', 'out_of_range.csv', 'profile_qc_mean.csv',
      'profile_qc_mean_clean.csv', 'summary_mean.csv', 'summary_mean_all.csv'],
    '/qc/Profiles/StatPlots': ['Plots/'],
    '/qc/Profiles/Profiles_Clean': ['AD/'],
    '/qc/Profiles/Profiles_Clean/AD': ['AC_olfactory_AD.csv', 'AC_olfactory_AD_agebinstats.csv'],
  }));

  it('finds the EXTRACT_Profile tables without entering the tract and cache folders', async () => {
    const d = await discoverQc('/fp');
    const profiles = d.artifacts.filter((a) => a.section === 'profiles');
    expect(profiles.map((a) => [a.kind, a.tract, a.metric])).toEqual([
      ['profile', 'AC_olfactory', 'AD'], ['profile', 'CGC_L', 'AD'],
      ['profile', 'AC_olfactory', 'FA'], ['agebinstats', 'AC_olfactory', 'FA'],
    ]);
    expect(d.artifacts.find((a) => a.name === 'log.txt')?.section).toBe('logs');
    expect(d.artifacts.find((a) => a.name === 'datasheet_detected.csv')?.section).toBe('other');
    expect(d.listed).toBe(5); // root, stem, 00_EXTRACT_Profile, AD, FA
    // the parameterized fibers are linked to the tract viewer, not listed
    expect(d.artifacts.filter((a) => a.kind === 'fibers').map((a) => [a.path, a.section, a.files])).toEqual([
      ['/fp/datasheet_detected/00_EXTRACT_Profile/parameterized_fibers', 'viewers', undefined]]);
  });

  it('links folders of fibers to the tract viewer, with their names when they are few', async () => {
    tree['/fp'] = ['tracts/', 'sub1_dwi.nii.gz', 'sub1_QCed_FA.nii.gz'];
    tree['/fp/tracts'] = ['CST_L.vtk', 'CST_R.vtp', 'CST_L.json'];
    const d = await discoverQc('/fp');
    expect(d.artifacts.filter((a) => a.section === 'viewers').map((a) => [a.kind, a.path, a.files])).toEqual([
      ['dwi', '/fp/sub1_dwi.nii.gz', undefined], ['fibers', '/fp/tracts', ['CST_L.vtk', 'CST_R.vtp']]]);
    tree['/fp/tracts'] = Array.from({ length: 25 }, (_, i) => `t${i}.vtk`);
    const many = await discoverQc('/fp');
    expect(many.artifacts.find((a) => a.kind === 'fibers')).toMatchObject({ path: '/fp/tracts', files: undefined });
  });

  it('finds the registration and profile QC tables, plots and logs', async () => {
    const d = await discoverQc('/qc');
    const by = (name: string) => d.artifacts.find((a) => a.name === name);
    expect(by('registration_qc.csv')).toMatchObject({ section: 'registration', kind: 'regqc' });
    expect(by('batch_shifts.csv')).toMatchObject({ section: 'registration', kind: 'table' });
    expect(by('previews')).toMatchObject({ section: 'registration', kind: 'gallery' });
    expect(by('maps')).toMatchObject({ section: 'registration', kind: 'gallery' });
    expect(by('RegQC_log.txt')).toMatchObject({ section: 'logs', kind: 'log' });
    expect(by('ProfilesQC_log.txt')).toMatchObject({ section: 'logs', kind: 'log' });
    expect(by('profile_qc_mean.csv')).toMatchObject({ section: 'profileqc', kind: 'profileqc', role: 'profile_qc' });
    expect(by('profile_qc_mean_clean.csv')).toMatchObject({ kind: 'profileqc', role: 'profile_qc_clean' });
    expect(by('excluded_cases.csv')).toMatchObject({ section: 'profileqc', kind: 'excluded' });
    expect(by('summary_mean_all.csv')).toMatchObject({ section: 'profileqc', kind: 'table' });
    expect(by('batch_shifts_mean.csv')).toMatchObject({ section: 'profileqc', kind: 'table' });
    expect(by('Plots')).toMatchObject({ section: 'profileqc', kind: 'gallery', path: '/qc/Profiles/StatPlots/Plots' });
    expect(d.artifacts.filter((a) => a.section === 'profiles').map((a) => a.kind)).toEqual(['profile', 'agebinstats']);
    expect(d.artifacts.some((a) => a.section === 'profiles' && /batch_shifts|summary/.test(a.name))).toBe(false);
  });
});

describe('profileTables / finalizeArtifacts', () => {
  const e = (name: string) => ({ name, path: `/x/${name}`, is_dir: false });
  it('recognizes metric and tract folders and ignores other tables', () => {
    expect(profileTables('FA', [e('CST_L_FA.csv'), e('notes.csv')])?.map((p) => p.tract)).toEqual(['CST_L']);
    expect(profileTables('CST_L', [e('CST_L_fa.csv'), e('CST_L_md.csv')])?.map((p) => p.metric)).toEqual(['fa', 'md']);
    expect(profileTables('sub1', [e('sub1_QC_report.csv')])).toBeNull();
    expect(profileTables('batch', [e('batch_shifts.csv')])).toBeNull();
  });
  it('drops duplicate paths', () => {
    const a = { section: 'other', kind: 'table', path: '/a.csv', name: 'a.csv', label: '', role: 'x', source: 'other' } as const;
    expect(finalizeArtifacts([a, { ...a }])).toHaveLength(1);
  });
});

describe('EDDY_motion / EDDY_QC (written by qc_metrics.eddy_motion + write_tsv)', () => {
  it('parses the per-volume series', () => {
    const m = parseMotion(fixture('EDDY_motion.tsv'));
    expect(m.volume).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(m.bval).toEqual([0, 1000, 1000, 1000, 0, 2000, 2000, 2000]);
    expect(m.fd[5]).toBeCloseTo(4.6183);
    expect(m.translation.x[5]).toBeCloseTo(1.4331);
    expect(m.rotation.z[7]).toBeCloseTo(-0.0454);
    expect(m.rmsPrevious[0]).toBeCloseTo(0.4782);
    expect(m.outlierSlices).toEqual([0, 0, 0, 0, 0, 2, 1, 0]);
    expect(m.hasOutlierSlices).toBe(true);
    expect(m.volumesWithOutlierSlices).toEqual([5, 6]);
    expect(m.fdOutliers).toEqual([5, 6]);
  });
  it('builds FD / outlier slice / translation / rotation charts', () => {
    const charts = motionCharts(fixture('EDDY_motion.tsv'));
    expect(charts.map((c) => c.title)).toEqual(['Framewise displacement', 'Outlier slices replaced by eddy',
      'Translation (relative to the first volume)', 'Rotation (relative to the first volume)']);
    expect(charts[0].series[0].marks).toEqual([5, 6]);
    expect(charts[1].series[0].bars).toBe(true);
  });
  it('leaves out the outlier slice chart without eddy --repol (blank column)', () => {
    const t = parseTable('volume\tframewise_displacement\toutlier_slices\n0\t0.0\t\n1\t0.2\t\n', 'm.tsv');
    expect(parseMotion(t).hasOutlierSlices).toBe(false);
    expect(motionCharts(t).map((c) => c.title)).not.toContain('Outlier slices replaced by eddy');
  });
  it('labels the summary values', () => {
    const entries = summaryEntries(fixture('EDDY_QC.tsv'));
    expect(entries.map((x) => x.key)).toEqual(['mean_fd', 'max_fd', 'max_translation', 'max_rotation', 'max_rel_translation',
      'max_rel_rotation', 'outlier_slices', 'outlier_slices_percent', 'snr_b0', 'cnr_b1000', 'cnr_b2000']);
    expect(entries[0]).toMatchObject({ label: 'Mean framewise displacement (mm)', value: '1.459' });
    expect(summaryLabel('cnr_b1000')).toBe('CNR b=1000 (eddy)');
  });
});

describe('Image QC (QC_Report.imageQC)', () => {
  it('pairs the raw_ and qced_ values', () => {
    const { paired, rest } = pairedSummary(summaryEntries(fixture('IMAGE_QC.tsv')));
    expect(rest).toEqual([]);
    expect(paired.find((p) => p.key === 'ndc')).toMatchObject({ raw: '0.8123', qced: '0.8541' });
    expect(paired.find((p) => p.key === 'ndc_b1000')?.label).toBe('Neighboring DWI correlation b=1000');
    expect(paired.find((p) => p.key === 'coherence_best_flip')).toMatchObject({ raw: 'none', qced: 'none' });
  });
  it('aligns the stages of IMAGE_ndc on the original index and marks low correlations', () => {
    const [ndc, bad] = ndcCharts(fixture('IMAGE_ndc.tsv'));
    expect(ndc.x).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(ndc.series.map((s) => s.name)).toEqual(['raw', 'preprocessed']);
    expect(ndc.series[1].values[5]).toBeNull(); // volume 5 was excluded
    expect(ndc.series[1].values[6]).toBeCloseTo(0.86);
    expect(ndc.series[0].marks).toEqual([5]);
    expect(bad.series[0].values[5]).toBe(3);
  });
});

describe('flags and outliers', () => {
  it('finds the flag columns of profile_qc and highlights flagged rows', () => {
    const t = fixture('profile_qc_mean.csv');
    expect(flagColumns(t.columns)).toEqual(['is_value_outlier', 'is_shape_outlier', 'is_outlier']);
    expect(Array.from(flaggedRows(t))).toEqual([5, 6, 7]);
  });
  it('summarizes registration_qc.csv', () => {
    const t = fixture('registration_qc.csv');
    expect(flagColumns(t.columns)).toEqual(['is_outlier']);
    const s = registrationSummary(t);
    expect(s.total).toBe(6);
    expect(s.flagged).toBe(2);
    expect(s.rule).toBe('mahalanobis');
    expect(s.flaggedIds).toEqual(t.rows.slice(4).map((r) => r.id));
  });
  it('counts the profile QC decisions per tract and the exclusions per reason', () => {
    const tracts = profileQcByTract(fixture('profile_qc_mean.csv'));
    const ac = tracts.find((x) => x.tract === 'AC_olfactory');
    expect(ac).toMatchObject({ value: 2, shape: 1, outliers: 3 });
    expect(countBy(fixture('excluded_cases.csv'), 'reason')).toEqual([['registration', 3]]);
  });
  it('isTrue / madOutliers follow pandas booleans and batch_report.mark_outliers', () => {
    expect(['True', 'true', '1', 'False', '', 'nan'].map(isTrue)).toEqual([true, true, true, false, false, false]);
    expect(madOutliers([1, 1.1, 0.9, 1, 1.05, 5])).toEqual([5]);
    expect(madOutliers([1, 1.1, 0.9, 1, 1.05, -5], 1)).toEqual([]);
    expect(madOutliers([1, 1.1, 0.9, 1, 1.05, -5], -1)).toEqual([5]);
    expect(madOutliers([1, 1, 1, 1, 2], 1)).toEqual([4]); // MAD 0
    expect(madOutliers([1, 2, 30])).toEqual([]); // fewer than 5 values
  });
});

describe('profiles', () => {
  it('parses an EXTRACT_Profile table (cases as columns)', () => {
    const p = parseProfile(fixture('AC_olfactory_AD.csv'));
    expect(p.arc).toEqual([-28, -27, -26, -25, -24]);
    expect(p.cases).toHaveLength(3);
    expect(p.cases[0].id).toBe('sub-900005_ses-017m_acq-dir79select_dir_run-004');
    expect(p.cases[0].values[0]).toBeCloseTo(0.00143088);
  });
  it('parses cases as rows (resultCaseColumnwise false) and gathered tables', () => {
    const rows = parseProfile(parseTable('case_id,-1,0,1\ns1,0.1,0.2,0.3\n', 'x.csv'));
    expect(rows.arc).toEqual([-1, 0, 1]);
    expect(rows.cases[0]).toEqual({ id: 's1', values: [0.1, 0.2, 0.3] });
    const gathered = parseProfile(parseTable('Arc_Length,a,b\n0,1,\n1,2,3\n', 'x.csv'));
    expect(gathered.cases[1].values).toEqual([null, 3]);
  });
  it('parses the age-bin stats', () => {
    const s = parseAgeBinStats(parseTable('Arc_Length,0-3m_mean,0-3m_std,0-3m_N,4-9m_mean,4-9m_std\n-1,1,0.1,5,2,0.2\n', 'x.csv'));
    expect(s.bins.map((b) => b.label)).toEqual(['0-3m', '4-9m']);
    expect(s.bins[1]).toMatchObject({ mean: [2], std: [0.2] });
  });
});

describe('table display helpers', () => {
  it('formats numbers', () => {
    expect(formatValue('0.123456789')).toBe('0.1235');
    expect(formatValue('12')).toBe('12');
    expect(formatValue('1.2653620200000083e-05')).toBe('1.265e-5');
    expect(formatValue('True')).toBe('True');
    expect(formatValue('')).toBe('');
  });
  it('sorts numbers before text', () => {
    expect(['b', '10', '2', 'a', ''].sort(compareValues)).toEqual(['2', '10', '', 'a', 'b']);
  });
  it('filters with comparisons or text', () => {
    const r = { fd: '0.6', id: 'sub-01', is_outlier: 'True' };
    expect(rowMatches(r, 'fd', '>0.5')).toBe(true);
    expect(rowMatches(r, 'fd', '<= 0.5')).toBe(false);
    expect(rowMatches(r, 'is_outlier', '=true')).toBe(true);
    expect(rowMatches(r, 'id', '!=sub-01')).toBe(false);
    expect(rowMatches(r, null, 'SUB-0')).toBe(true);
    expect(rowMatches(r, 'id', 'xyz')).toBe(false);
  });
  it('tails a text', () => {
    expect(tail('a\nb\nc\n', 2)).toEqual({ text: 'b\nc', total: 3, shown: 2 });
  });
});
