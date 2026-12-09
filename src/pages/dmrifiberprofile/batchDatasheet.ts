// Finding the dmrifiberprofile datasheet written by a dmriprep batch.
import { listDir, joinPath, DirEntry } from 'src/api/files';
import { BATCH_SUBDIR, BATCH_DATASHEET } from './config';

// Path of <folder>/batch/fiberprofile_datasheet.csv if it exists. The batch folder itself
// (<out>/batch) is accepted too. Returns null when there is no such file.
export async function findBatchDatasheet(
  folder: string,
  list: (path: string) => Promise<DirEntry[]> = listDir,
): Promise<string | null> {
  const dir = (folder || '').replace(/\/+$/, '');
  if (!dir) return null;
  const candidates = [joinPath(dir, BATCH_SUBDIR)];
  if (dir.split('/').pop() === BATCH_SUBDIR) candidates.push(dir);
  for (const d of candidates) {
    let entries: DirEntry[];
    try {
      entries = await list(d);
    } catch (e) {
      continue; // folder missing or not readable
    }
    if (entries.some((e) => !e.is_dir && e.name === BATCH_DATASHEET)) return joinPath(d, BATCH_DATASHEET);
  }
  return null;
}

// Command that writes the datasheet, for the message when it is missing.
export function batchReportCommand(folder: string): string {
  return `dmriprep batch-report ${folder}`;
}
