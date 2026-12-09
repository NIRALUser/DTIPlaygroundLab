// Query parameters of the viewer page (/dmriviewer), so other pages can link to it:
//   ?tab=dwi&file=<absolute path of a .nii/.nii.gz/.nrrd/.nhdr image>
//   ?tab=tract&folder=<absolute folder>[&files=<comma-separated file names in the folder>]
// Pure functions (no Vue, no server access): DMRIViewer.vue does the listing and loading.
import { GEOMETRY_EXTENSIONS } from 'src/components/legacyVtk';

// Tab names of DMRIViewer.vue
export const TAB_DWI = 'viewer-dwi';
export const TAB_TRACT = 'viewer-vtp';

export const IMAGE_EXTENSIONS = ['.nii', '.nii.gz', '.nrrd', '.nhdr'];

// A folder link opens all its fiber files only up to this many; otherwise the user picks them.
export const MAX_AUTO_OPEN_TRACTS = 10;

export type ViewerRequest =
  | { kind: 'none' }
  | { kind: 'dwi', tab: string, file: string }
  | { kind: 'tract', tab: string, folder: string, files: string[] }
  | { kind: 'error', tab: string | null, message: string };

type QueryValue = string | null | undefined | (string | null)[];

// First value of a (possibly repeated) query parameter, trimmed; '' if absent.
function first(v: QueryValue): string {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === 'string' ? s.trim() : '';
}

function hasExtension(name: string, extensions: string[]): boolean {
  const lower = name.toLowerCase();
  return extensions.some((e) => lower.endsWith(e));
}

// Path without trailing slashes ('/' stays '/').
function trimSlashes(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') || '/' : path;
}

function badPath(path: string): boolean {
  return !path.startsWith('/') || path.split('/').includes('..');
}

export function parseViewerQuery(query: Record<string, QueryValue>): ViewerRequest {
  const tabParam = first(query.tab).toLowerCase();
  const file = first(query.file);
  const folder = first(query.folder);
  const filesParam = first(query.files);
  let tab: 'dwi' | 'tract' | null = null;
  if (tabParam === 'dwi' || tabParam === 'tract') tab = tabParam;
  else if (tabParam) {
    return { kind: 'error', tab: null, message: `Unknown viewer tab "${tabParam}" (use tab=dwi or tab=tract)` };
  } else if (file) tab = 'dwi';
  else if (folder) tab = 'tract';
  if (tab === null) return { kind: 'none' };

  if (tab === 'dwi') {
    if (!file) return { kind: 'dwi', tab: TAB_DWI, file: '' };
    if (badPath(file)) return { kind: 'error', tab: TAB_DWI, message: `Not an absolute file path: ${file}` };
    if (!hasExtension(file, IMAGE_EXTENSIONS)) {
      return { kind: 'error', tab: TAB_DWI, message: `Not a NIfTI/NRRD image (${IMAGE_EXTENSIONS.join(', ')}): ${file}` };
    }
    return { kind: 'dwi', tab: TAB_DWI, file };
  }

  if (!folder) {
    if (filesParam) return { kind: 'error', tab: TAB_TRACT, message: 'files= needs a folder= parameter' };
    return { kind: 'tract', tab: TAB_TRACT, folder: '', files: [] };
  }
  if (badPath(folder)) return { kind: 'error', tab: TAB_TRACT, message: `Not an absolute folder path: ${folder}` };
  const files = filesParam.split(',').map((s) => s.trim()).filter((s) => s !== '');
  const invalid = files.filter((f) => f.includes('/') || f === '.' || f === '..');
  if (invalid.length > 0) {
    return { kind: 'error', tab: TAB_TRACT, message: `files= takes file names in the folder, not paths: ${invalid.join(', ')}` };
  }
  return { kind: 'tract', tab: TAB_TRACT, folder: trimSlashes(folder), files: Array.from(new Set(files)) };
}

// Parent folder and name of an absolute path ("/a/b/c.nii" -> ["/a/b", "c.nii"]).
export function splitPath(path: string): [string, string] {
  const p = trimSlashes(path);
  const i = p.lastIndexOf('/');
  return [i <= 0 ? '/' : p.slice(0, i), p.slice(i + 1)];
}

export interface TractSelection {
  open: string[]; // file names to load
  missing: string[]; // requested names that are not fiber files of the folder
  available: number; // fiber files in the folder
  tooMany: boolean; // no names requested and more than maxAuto fiber files: let the user pick
}

// Which fiber files of a folder to open. names: file names in the folder (directories excluded).
export function selectTractFiles(names: string[], requested: string[], maxAuto = MAX_AUTO_OPEN_TRACTS): TractSelection {
  const fibers = names.filter((n) => hasExtension(n, GEOMETRY_EXTENSIONS)).sort();
  if (requested.length > 0) {
    const present = new Set(fibers);
    return {
      open: requested.filter((n) => present.has(n)),
      missing: requested.filter((n) => !present.has(n)),
      available: fibers.length,
      tooMany: false,
    };
  }
  const tooMany = fibers.length > maxAuto;
  return { open: tooMany ? [] : fibers, missing: [], available: fibers.length, tooMany };
}

// Key identifying the request of a query, so the same link is not re-applied on unrelated changes.
export function requestKey(req: ViewerRequest): string {
  return JSON.stringify(req);
}
