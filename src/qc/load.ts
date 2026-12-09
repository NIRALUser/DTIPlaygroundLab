// Reading QC tables with a size limit: small files whole, large files only their first rows (byte range).
import { fileSize, readText, readHead } from 'src/api/files';
import { parseTable, Table } from 'src/utils/table';
import { SMALL_TABLE_BYTES, PREVIEW_BYTES } from 'src/qc/summarize';

export interface LimitedTable {
  table: Table;
  preview: boolean; // only the first rows of the file
  totalBytes: number | null;
}

export async function readTableLimited(path: string, maxWhole = SMALL_TABLE_BYTES, previewBytes = PREVIEW_BYTES): Promise<LimitedTable> {
  const size = await fileSize(path);
  if (size === null) throw new Error(`${path} not found`);
  if (size <= maxWhole) return { table: parseTable(await readText(path), path), preview: false, totalBytes: size };
  const head = await readHead(path, previewBytes);
  return { table: parseTable(head.text, path), preview: head.truncated, totalBytes: head.totalBytes ?? size };
}
