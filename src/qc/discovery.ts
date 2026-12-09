// Discovery of the QC artifacts in an output folder of DTIPlayground (dmriprep run, dmriprep batch dataset folder,
// dmrifiberprofile run, qc-registration and qc-profiles output folders). Only folder listings are made here
// (bounded breadth-first walk); the files themselves are read by the viewers when a section is opened.
//
// Layouts (backend: dtiplayground/dmri):
//   dmriprep run   <out>/log.txt (preprocessing/app.py), <out>/status.json (api/dmriprep.py),
//                  <out>/<image stem>/NN_<MODULE>/ module folders (common/pipeline.py),
//                  <out>/<base>_<postfix>.<ext> copies of the module output files (common/pipeline.py, addOutputFile)
//   batch dataset  + batch_status.yml, batch_log.txt (preprocessing/batch.py)
//   fiberprofile   <out>/<datasheet stem>/00_EXTRACT_Profile/<metric>/<tract>_<metric>.csv (EXTRACT_Profile.py)
//   qc-registration  registration_qc.csv, batch_shifts.csv, previews/<id>_preview.png, maps/ (registration_qc.py)
//   qc-profiles    Profiles_Stats/{profile_qc_<ref>[_clean].csv, excluded_cases.csv, summary_*.csv, out_of_range.csv,
//                  batch_shifts_<ref>.csv}, StatPlots/Plots/*.png, StatPlots/Plots/excluded/*.png,
//                  StatsPlots_Clean/Plots/*.png, <clean dir>/<metric>/<tract>_<metric>.csv (profile_qc.py)
// Images and fibers are linked to the viewers (/dmriviewer?tab=dwi&file=..., /dmriviewer?tab=tract&folder=...).
import { listDirOrEmpty, DirEntry } from 'src/api/files';
import { QcArtifact, QcDiscovery, SectionId, ArtifactKind } from 'src/qc/types';

export type Lister = (path: string) => Promise<DirEntry[]>;

export interface DiscoverOptions {
  maxDepth?: number; // folder levels below the root that are listed
  maxListings?: number; // folders listed at most
  galleryThreshold?: number; // a folder with more images than this is one gallery
  lister?: Lister;
}

const MODULE_DIR = /^\d{2}_([A-Za-z0-9_]+)$/;
// never entered (dot folders, caches, large intermediate trees)
const SKIP_DIRS = /^(\.|__pycache__$|parameterized_fibers$|subject_profiles$|computations$|protocols$|node_modules$)/;
const FIBERPROFILE_MODULES = /^(EXTRACT_Profile|IDENTITY_Process)$/;
const IMAGE = /\.(png|jpe?g|gif|svg)$/i;
const TABLE = /\.(tsv|csv)$/i;
// DWI images: the preprocessed DWI of dmriprep (<base>_QCed.<ext>) and BIDS-style inputs (<...>_dwi.<ext>)
const DWI_FILE = /(_qced|_dwi)\.(nii\.gz|nii|nrrd|nhdr)$/i;
const FIBER_FILE = /\.(vtk|vtp)$/i;
const FIBER_FILES_LISTED = 20; // fibers of a folder passed to the tract viewer by name, up to this number

interface Rule {
  re: RegExp;
  section: SectionId;
  kind: ArtifactKind;
  role: string;
  label: string;
  primary?: boolean;
}

// Copies at the output root: <base>_<postfix>.<ext> (postfixes of the addOutputFile calls of the modules)
const ROOT_RULES: Rule[] = [
  { re: /_EDDY_QC\.tsv$/, section: 'motion', kind: 'summary', role: 'eddy_qc', label: 'Eddy motion / SNR / CNR summary', primary: true },
  { re: /_EDDY_motion\.tsv$/, section: 'motion', kind: 'motion', role: 'eddy_motion', label: 'Motion per volume', primary: true },
  { re: /_IMAGE_QC\.tsv$/, section: 'image', kind: 'summary', role: 'image_qc', label: 'Image QC summary (raw / preprocessed)', primary: true },
  { re: /_IMAGE_ndc\.tsv$/, section: 'image', kind: 'ndc', role: 'image_ndc', label: 'Neighboring DWI correlation per volume' },
  { re: /_IMAGE_QC_plot\.png$/, section: 'image', kind: 'image', role: 'image_qc_plot', label: 'Image QC plot' },
  { re: /_QC_report\.csv$/, section: 'image', kind: 'summary', role: 'qc_report_csv', label: 'QC report (CSV)' },
  { re: /_QC_report\.pdf$/, section: 'image', kind: 'pdf', role: 'qc_report_pdf', label: 'QC report (PDF)' },
  { re: /_DTI_fit_QC\.tsv$/, section: 'image', kind: 'summary', role: 'fit_qc', label: 'Tensor fit summary' },
  { re: /_DTI_fit\.tsv$/, section: 'image', kind: 'fit', role: 'fit', label: 'Tensor fit per volume' },
  { re: /_DTI_fit_carpet\.png$/, section: 'image', kind: 'image', role: 'fit_carpet', label: 'Tensor fit carpet plot' },
  { re: /_DENOISE_QC\.tsv$/, section: 'image', kind: 'summary', role: 'denoise_qc', label: 'Denoising summary' },
  { re: /_GIBBS_QC\.tsv$/, section: 'image', kind: 'summary', role: 'gibbs_qc', label: 'Gibbs ringing correction summary' },
];

// Files written in the module folders NN_<MODULE>/ (preprocessing/modules/<MODULE>/<MODULE>.py)
const MODULE_RULES: Record<string, Rule[]> = {
  EDDYMOTION_Correct: [
    { re: /^eddy_qc\.tsv$/, section: 'motion', kind: 'summary', role: 'eddy_qc', label: 'Eddy motion / SNR / CNR summary', primary: true },
    { re: /^motion\.tsv$/, section: 'motion', kind: 'motion', role: 'eddy_motion', label: 'Motion per volume', primary: true },
  ],
  QC_Report: [
    { re: /^image_qc\.tsv$/, section: 'image', kind: 'summary', role: 'image_qc', label: 'Image QC summary (raw / preprocessed)', primary: true },
    { re: /^image_ndc\.tsv$/, section: 'image', kind: 'ndc', role: 'image_ndc', label: 'Neighboring DWI correlation per volume' },
    { re: /^image_qc\.png$/, section: 'image', kind: 'image', role: 'image_qc_plot', label: 'Image QC plot' },
    { re: /^QC_report\.csv$/, section: 'image', kind: 'summary', role: 'qc_report_csv', label: 'QC report (CSV)' },
    { re: /\.pdf$/, section: 'image', kind: 'pdf', role: 'qc_report_pdf', label: 'QC report (PDF)' },
  ],
  DTI_Estimate: [
    { re: /^fit_qc\.tsv$/, section: 'image', kind: 'summary', role: 'fit_qc', label: 'Tensor fit summary' },
    { re: /^fit\.tsv$/, section: 'image', kind: 'fit', role: 'fit', label: 'Tensor fit per volume' },
    { re: /^fit_carpet\.png$/, section: 'image', kind: 'image', role: 'fit_carpet', label: 'Tensor fit carpet plot' },
  ],
  DWI_Denoise: [
    { re: /^denoise_qc\.tsv$/, section: 'image', kind: 'summary', role: 'denoise_qc', label: 'Denoising summary' },
    { re: /^denoise\.png$/, section: 'image', kind: 'image', role: 'denoise_png', label: 'Denoising before / after' },
  ],
  GIBBS_Correct: [
    { re: /^gibbs_qc\.tsv$/, section: 'image', kind: 'summary', role: 'gibbs_qc', label: 'Gibbs ringing correction summary' },
    { re: /^gibbs\.png$/, section: 'image', kind: 'image', role: 'gibbs_png', label: 'Gibbs correction before / after' },
  ],
};

// Tables of qc-profiles / qc-registration (any folder)
const ANALYSIS_RULES: Rule[] = [
  { re: /^registration_qc\.csv$/, section: 'registration', kind: 'regqc', role: 'registration_qc', label: 'Registration QC', primary: true },
  { re: /^profile_qc_.+_clean\.csv$/, section: 'profileqc', kind: 'profileqc', role: 'profile_qc_clean', label: 'Profile QC of the cleaned data' },
  { re: /^profile_qc_.+\.csv$/, section: 'profileqc', kind: 'profileqc', role: 'profile_qc', label: 'Profile QC', primary: true },
  { re: /^excluded_cases\.csv$/, section: 'profileqc', kind: 'excluded', role: 'excluded_cases', label: 'Excluded cases', primary: true },
  { re: /^summary_(mean|median)(_all)?\.csv$/, section: 'profileqc', kind: 'table', role: 'profile_summary', label: 'Whole-tract summary' },
  { re: /^out_of_range\.csv$/, section: 'profileqc', kind: 'table', role: 'out_of_range', label: 'Out-of-range values' },
  { re: /^outliers_.+\.csv$/, section: 'profileqc', kind: 'table', role: 'old_outliers', label: 'Outliers (before 0.8.15)' },
];

const LOG_RULES: Rule[] = [
  { re: /^log\.txt$/, section: 'logs', kind: 'log', role: 'log', label: 'Pipeline log', primary: true },
  { re: /^batch_log\.txt$/, section: 'logs', kind: 'log', role: 'batch_log', label: 'Batch log' },
  { re: /^status\.json$/, section: 'logs', kind: 'status', role: 'status', label: 'Run status', primary: true },
  { re: /^batch_status\.yml$/, section: 'logs', kind: 'status', role: 'batch_status', label: 'Batch status', primary: true },
  { re: /(^|[_\-.])log\.txt$/i, section: 'logs', kind: 'log', role: 'log_other', label: 'Log' },
];

// dmriprep module of a folder NN_<MODULE> (other modules, e.g. 00_EXTRACT_Profile, are plain folders)
export function moduleOf(dirName: string): string | undefined {
  const m = MODULE_DIR.exec(dirName);
  return m && !FIBERPROFILE_MODULES.test(m[1]) ? m[1] : undefined;
}

function join(a: string, b: string): string {
  return `${a.replace(/\/+$/, '')}/${b}`;
}

function rel(root: string, path: string): string {
  const r = root.replace(/\/+$/, '');
  return path.startsWith(r + '/') ? path.slice(r.length + 1) : path;
}

function baseName(path: string): string {
  return path.replace(/\/+$/, '').split('/').pop() || path;
}

function fromRule(rule: Rule, e: DirEntry, source: QcArtifact['source'], group: string, labelSuffix = ''): QcArtifact {
  return { section: rule.section, kind: rule.kind, path: e.path, name: e.name, label: rule.label + labelSuffix,
    role: rule.role, source, group, primary: rule.primary };
}

// tables that are never profile tables (a folder named like the base of a dmriprep output, 'batch', ...)
const NOT_PROFILE: RegExp[] = [/^batch_shifts/, /_QC_report\.csv$/];

// tract/metric of the profile tables of a folder: a metric folder (<tract>_<metric>.csv, EXTRACT_Profile and clean
// output) or a tract folder (<tract>_<metric>.csv, gathered tables). null if the folder holds no such tables.
export function profileTables(dirName: string, files: DirEntry[]): { entry: DirEntry; tract: string; metric: string; agebin: boolean }[] | null {
  const out: { entry: DirEntry; tract: string; metric: string; agebin: boolean }[] = [];
  for (const f of files) {
    if (!/\.csv$/i.test(f.name) || NOT_PROFILE.some((re) => re.test(f.name))) continue;
    const agebin = /_agebinstats\.csv$/i.test(f.name);
    const stem = f.name.replace(/(_agebinstats)?\.csv$/i, '');
    if (stem.endsWith('_' + dirName) && stem.length > dirName.length + 1) {
      out.push({ entry: f, tract: stem.slice(0, -(dirName.length + 1)), metric: dirName, agebin });
    } else if (stem.startsWith(dirName + '_') && stem.length > dirName.length + 1) {
      out.push({ entry: f, tract: dirName, metric: stem.slice(dirName.length + 1), agebin });
    }
  }
  return out.length ? out : null;
}

interface Ctx {
  path: string;
  depth: number;
  module?: string; // module name when the folder is NN_<MODULE>
}

// Classify one folder listing. Returns the artifacts and the subfolders to enter.
export function classifyListing(root: string, ctx: Ctx, entries: DirEntry[], galleryThreshold = 6):
  { artifacts: QcArtifact[]; descend: Ctx[] } {
  const artifacts: QcArtifact[] = [];
  const descend: Ctx[] = [];
  const files = entries.filter((e) => !e.is_dir);
  const dirs = entries.filter((e) => e.is_dir);
  const group = rel(root, ctx.path) === ctx.path ? '' : rel(root, ctx.path);
  const dirName = baseName(ctx.path);
  const isRegQc = files.some((f) => f.name === 'registration_qc.csv');
  const profiles = ctx.module ? null : profileTables(dirName, files.filter((f) => !ANALYSIS_RULES.some((r) => r.re.test(f.name))));
  const used = new Set<string>();

  // profile tables
  if (profiles) {
    for (const p of profiles) {
      used.add(p.entry.path);
      artifacts.push({ section: 'profiles', kind: p.agebin ? 'agebinstats' : 'profile', path: p.entry.path, name: p.entry.name,
        label: `${p.tract} ${p.metric}${p.agebin ? ' age-bin stats' : ''}`, role: p.agebin ? 'agebinstats' : 'profile',
        source: 'other', group, tract: p.tract, metric: p.metric });
    }
  }

  // known files
  const rules: { rules: Rule[]; source: QcArtifact['source'] }[] = [];
  if (ctx.module && MODULE_RULES[ctx.module]) rules.push({ rules: MODULE_RULES[ctx.module], source: 'module' });
  if (!ctx.module) rules.push({ rules: ROOT_RULES, source: 'root' });
  rules.push({ rules: ANALYSIS_RULES, source: 'other' });
  if (ctx.depth <= 1 || !ctx.module) rules.push({ rules: LOG_RULES, source: 'other' });
  for (const f of files) {
    if (used.has(f.path)) continue;
    for (const r of rules) {
      const rule = r.rules.find((x) => x.re.test(f.name));
      if (rule) {
        artifacts.push(fromRule(rule, f, r.source, group, ctx.module ? ` (${ctx.module})` : ''));
        used.add(f.path);
        break;
      }
    }
  }
  // module report.md: shown with the logs
  if (ctx.module) {
    const md = files.find((f) => f.name === 'report.md');
    if (md) {
      used.add(md.path);
      artifacts.push({ section: 'logs', kind: 'log', path: md.path, name: md.name, label: `Module report (${ctx.module})`,
        role: 'module_report', source: 'module', group });
    }
  }
  // tables of qc-registration that are only known in its folder
  if (isRegQc) {
    for (const f of files) {
      if (!used.has(f.path) && /^batch_shifts.*\.csv$/.test(f.name)) {
        used.add(f.path);
        artifacts.push({ section: 'registration', kind: 'table', path: f.path, name: f.name, label: 'Batch shifts',
          role: 'reg_batch_shifts', source: 'other', group });
      }
    }
  }
  for (const f of files) {
    if (!used.has(f.path) && /^batch_shifts.*\.csv$/.test(f.name)) {
      used.add(f.path);
      artifacts.push({ section: 'profileqc', kind: 'table', path: f.path, name: f.name, label: 'Batch shifts',
        role: 'batch_shifts', source: 'other', group });
    }
  }

  // DWI images (output root and one level below) and folders of fibers: links to the viewers
  if (!ctx.module && ctx.depth <= 1) {
    for (const f of files.filter((x) => !used.has(x.path) && DWI_FILE.test(x.name))) {
      used.add(f.path);
      artifacts.push({ section: 'viewers', kind: 'dwi', path: f.path, name: f.name,
        label: /_qced\./i.test(f.name) ? 'Preprocessed DWI' : 'DWI', role: 'dwi', source: 'other', group, primary: true });
    }
  }
  const fibers = files.filter((f) => !used.has(f.path) && FIBER_FILE.test(f.name));
  if (fibers.length && !ctx.module) {
    fibers.forEach((f) => used.add(f.path));
    artifacts.push({ section: 'viewers', kind: 'fibers', path: ctx.path, name: dirName,
      label: `Fiber tracts in ${group || dirName} (${fibers.length} file(s))`, role: 'fibers', source: 'other', group, primary: true,
      files: fibers.length <= FIBER_FILES_LISTED ? fibers.map((f) => f.name) : undefined });
  }

  // other tables and images (shallow levels and module folders)
  const rest = files.filter((f) => !used.has(f.path));
  const images = rest.filter((f) => IMAGE.test(f.name));
  const isPlotDir = /plots?$/i.test(dirName);
  if (images.length > galleryThreshold || (isPlotDir && images.length)) {
    artifacts.push({ section: isPlotDir ? 'profileqc' : 'other', kind: 'gallery', path: ctx.path, name: dirName,
      label: `Images in ${group || dirName}`, role: 'gallery', source: 'other', group });
  } else if (ctx.depth <= 1 || ctx.module) {
    for (const f of images) {
      artifacts.push({ section: 'other', kind: 'image', path: f.path, name: f.name, label: f.name, role: 'other_image',
        source: 'other', group });
    }
  }
  if (ctx.depth <= 1 || ctx.module) {
    for (const f of rest.filter((x) => TABLE.test(x.name))) {
      artifacts.push({ section: 'other', kind: 'table', path: f.path, name: f.name, label: f.name, role: 'other_table',
        source: 'other', group });
    }
  }

  // subfolders
  for (const d of dirs) {
    if (d.name === 'parameterized_fibers' && !ctx.module) {
      // not listed (one .vtk per tract, large): opened as a folder in the tract viewer
      artifacts.push({ section: 'viewers', kind: 'fibers', path: d.path, name: d.name,
        label: `Parameterized fibers (${rel(root, d.path)})`, role: 'fibers', source: 'other', group: rel(root, d.path), primary: true });
      continue;
    }
    if (SKIP_DIRS.test(d.name)) continue;
    const dGroup = rel(root, d.path);
    if (ctx.module) {
      // inside a module folder: only the eddy QUAD report and the QC_Report images
      if (d.name === 'QC_Report_images') {
        artifacts.push({ section: 'image', kind: 'gallery', path: d.path, name: d.name, label: 'DWI images (QC_Report)',
          role: 'qc_report_images', source: 'module', group: dGroup });
      } else if (/\.qc$/.test(d.name)) {
        artifacts.push({ section: 'motion', kind: 'pdf', path: join(d.path, 'qc.pdf'), name: 'qc.pdf',
          label: `eddy QUAD report (${d.name}/qc.pdf)`, role: 'eddy_quad', source: 'module', group: dGroup });
      }
      continue;
    }
    if (d.name === 'previews' && isRegQc) {
      artifacts.push({ section: 'registration', kind: 'gallery', path: d.path, name: d.name,
        label: 'Previews of the flagged sessions', role: 'reg_previews', source: 'other', group: dGroup, primary: true });
      continue;
    }
    if (d.name === 'maps' && isRegQc) {
      artifacts.push({ section: 'registration', kind: 'gallery', path: d.path, name: d.name,
        label: 'Disagreement maps (NIfTI)', role: 'reg_maps', source: 'other', group: dGroup });
      continue;
    }
    if (d.name === 'Plots' || d.name === 'previews' || d.name === 'excluded') {
      artifacts.push({ section: d.name === 'previews' ? 'other' : 'profileqc', kind: 'gallery', path: d.path,
        name: d.name, label: `Plots: ${dGroup}`, role: 'plots', source: 'other', group: dGroup });
      continue;
    }
    if (profiles) continue; // the subfolders of a profile table folder hold the .fvp files of each tract
    descend.push({ path: d.path, depth: ctx.depth + 1, module: moduleOf(d.name) });
  }
  return { artifacts, descend };
}

// Drop module-folder originals whose output-root copy was found, and sort.
export function finalizeArtifacts(artifacts: QcArtifact[]): QcArtifact[] {
  const rootRoles = new Set(artifacts.filter((a) => a.source === 'root').map((a) => a.role));
  const seen = new Set<string>();
  return artifacts.filter((a) => {
    if (seen.has(a.path)) return false;
    seen.add(a.path);
    return !(a.source === 'module' && rootRoles.has(a.role));
  });
}

export async function discoverQc(root: string, options: DiscoverOptions = {}): Promise<QcDiscovery> {
  const maxDepth = options.maxDepth ?? 3;
  const maxListings = options.maxListings ?? 60;
  const lister = options.lister ?? listDirOrEmpty;
  const rootPath = root.length > 1 ? root.replace(/\/+$/, '') : root;
  const queue: Ctx[] = [{ path: rootPath, depth: 0, module: moduleOf(baseName(rootPath)) }];
  const artifacts: QcArtifact[] = [];
  let listed = 0;
  let truncated = false;
  let rootExists = false;
  while (queue.length) {
    const ctx = queue.shift() as Ctx;
    if (listed >= maxListings) { truncated = true; break; }
    const entries = await lister(ctx.path);
    listed += 1;
    if (ctx.depth === 0) rootExists = entries.length > 0;
    const res = classifyListing(rootPath, ctx, entries, options.galleryThreshold);
    artifacts.push(...res.artifacts);
    for (const d of res.descend) if (d.depth <= maxDepth) queue.push(d);
  }
  return { root: rootPath, artifacts: finalizeArtifacts(artifacts), listed, truncated, rootExists };
}
