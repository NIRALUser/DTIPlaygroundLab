// Links from the run pages (dmriprep, dmrifiberprofile) to the pages that show their output.
import { DirEntry, listDirOrEmpty } from 'src/api/files';

export const PARAMETERIZED_FIBERS_DIR = 'parameterized_fibers';

// QC results page of an output folder (src/pages/qc/QcResults.vue reads ?dir=).
export function qcResultsLocation(dir: string) {
  return { path: '/qc', query: { dir } };
}

// Tract tab of the viewer, opened on a folder of fibers.
export function tractViewerLocation(folder: string) {
  return { path: '/dmriviewer', query: { tab: 'tract', folder } };
}

// Output folder of the current execution parameters ('' when not set).
export function outputDirOf(io: any): string {
  const d = io && typeof io.output_directory === 'string' ? io.output_directory.trim() : '';
  return d.replace(/\/+$/, '') || (d ? '/' : '');
}

// Folders named parameterized_fibers below the output folder of a dmrifiberprofile run. EXTRACT_Profile writes them
// to <output>/<datasheet name>/<NN>_EXTRACT_Profile/parameterized_fibers, so the search goes maxDepth levels deep.
export async function findParameterizedFiberDirs(
  outDir: string,
  list: (path: string) => Promise<DirEntry[]> = listDirOrEmpty,
  maxDepth = 3,
): Promise<string[]> {
  const found: string[] = [];
  async function walk(dir: string, depth: number) {
    const entries = (await list(dir)).filter((e) => e.is_dir && !e.name.startsWith('.'));
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      if (e.name === PARAMETERIZED_FIBERS_DIR) found.push(e.path);
      else if (depth < maxDepth) await walk(e.path, depth + 1);
    }
  }
  if (outDir) await walk(outDir, 1);
  return found;
}
