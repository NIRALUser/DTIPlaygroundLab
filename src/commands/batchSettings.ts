// "Load settings from batch.yml": the settings of an existing dmriprep batch output folder mapped to the options of
// the dmriprep command that made it (bids or run-batch).
//
// dmriprep writes <out>/batch/batch.yml (bin/dmriprep.py _batch_settings + batch.write_batch):
//   config_dir        --config-dir (option of dmriprep, before the command)
//   command           the dmriprep executable used by the tasks (not an option)
//   source            'bids' (dmriprep bids) or 'datasheet' (dmriprep run-batch)
//   bids_dir          bids: the BIDS dataset
//   datasheet         run-batch: -m/--datasheet
//   dmriprep_version  version that wrote the batch (informational)
//   created           time of writing (informational)
// The protocol of each dataset is in the "protocol" column of <out>/batch/manifest.tsv.
import yaml from 'js-yaml';
import { readTextOrNull } from 'src/api/files';
import { readTableLimited } from 'src/qc/load';
import { manifestPath, settingsPath } from 'src/batch/layout';
import { CommandValues, SchemaFile } from './types';

export interface MappedSetting { key: string; dest: string; value: string; global?: boolean }
export interface UnmappedSetting { key: string; reason: string }

export interface BatchSettingsMapping {
  tool: string;
  command: string | null; // null: the batch kind could not be determined
  values: CommandValues;  // only the options found
  globals: CommandValues;
  mapped: MappedSetting[];
  unmapped: UnmappedSetting[];
  notes: string[];        // settings of the batch command that the batch folder does not record
}

const INFORMATIONAL: Record<string, string> = {
  command: 'the dmriprep executable used by the tasks, not an option',
  dmriprep_version: 'version of dmriprep that wrote the batch (informational)',
  created: 'time the batch was written (informational)',
};

const NOT_RECORDED = 'Not recorded in the batch folder, check them: participant/session labels, threads, jobs, '
  + 'b0 threshold, SLURM options.';

function text(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(String).join(' ');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function under(path: string, folder: string): boolean {
  const f = folder.replace(/\/+$/, '');
  return path === f || path.startsWith(`${f}/`);
}

export function batchCommandOf(settings: Record<string, unknown>): string | null {
  if (settings.source === 'bids') return 'bids';
  if (settings.source === 'datasheet') return 'run-batch';
  if (settings.bids_dir) return 'bids';
  if (settings.datasheet) return 'run-batch';
  return null;
}

// settings: batch.yml; outDir: the batch output folder; protocols: the "protocol" column of the manifest.
export function mapBatchSettings(settings: Record<string, unknown>, outDir: string, protocols: string[],
  schemas: SchemaFile, tool = 'dmriprep'): BatchSettingsMapping {
  const out = outDir.replace(/\/+$/, '') || outDir;
  const command = batchCommandOf(settings);
  const result: BatchSettingsMapping = { tool, command, values: {}, globals: {}, mapped: [], unmapped: [], notes: [] };
  const schema = command ? schemas.tools[tool]?.[command] : undefined;
  const dests = new Set((schema?.options ?? []).map((o) => o.dest));
  const globalDests = new Set((schemas.global_options?.[tool] ?? []).map((o) => o.dest));
  if (!command || !schema) {
    result.unmapped.push({ key: 'source', reason: command ? `${tool} ${command} is not in the command schemas`
      : `unknown batch kind (source: ${text(settings.source) || 'missing'})` });
    return result;
  }
  const set = (key: string, dest: string, value: string) => {
    result.values[dest] = value;
    result.mapped.push({ key, dest, value });
  };

  if (dests.has('output_dir')) set('(batch folder)', 'output_dir', out);
  if (command === 'bids' && dests.has('analysis_level')) set('source', 'analysis_level', 'participant');

  for (const [key, raw] of Object.entries(settings)) {
    const value = text(raw);
    if (key === 'source') {
      if (command !== 'bids') result.mapped.push({ key, dest: '(command)', value: command });
      continue;
    }
    if (key in INFORMATIONAL) { result.unmapped.push({ key, reason: INFORMATIONAL[key] }); continue; }
    if (dests.has(key)) { set(key, key, value); continue; }
    if (globalDests.has(key)) {
      result.globals[key] = value;
      result.mapped.push({ key, dest: key, value, global: true });
      continue;
    }
    result.unmapped.push({ key, reason: `no option ${key} in ${tool} ${command}` });
  }

  // protocols of the datasets (manifest)
  const unique = [...new Set(protocols.map((p) => p.trim()).filter((p) => p))];
  if (dests.has('protocols')) {
    const generated = unique.filter((p) => under(p, `${out}/batch/default_protocols`));
    if (unique.length === 0) {
      result.unmapped.push({ key: 'manifest.tsv protocol', reason: 'no protocol in the manifest' });
    } else if (generated.length > 0) {
      result.unmapped.push({ key: 'manifest.tsv protocol', reason: 'the protocols were generated (-d/--default-protocols): '
        + 'the module list is not recorded' });
    } else if (unique.length === 1) {
      set('manifest.tsv protocol', 'protocols', unique[0]);
    } else {
      result.unmapped.push({ key: 'manifest.tsv protocol', reason: `${unique.length} different protocols: the `
        + 'PATTERN=protocol.yml rules that chose them are not recorded' });
    }
  }
  result.notes.push(NOT_RECORDED);
  return result;
}

// Unique values of the "protocol" column of a manifest table.
export function manifestProtocols(rows: Record<string, string>[]): string[] {
  return [...new Set(rows.map((r) => (r.protocol ?? '').trim()).filter((p) => p))];
}

export class NoBatchSettingsError extends Error {}

// Reads <out>/batch/batch.yml (and the manifest, for the protocols) and maps them.
export async function loadBatchSettings(outDir: string, schemas: SchemaFile): Promise<BatchSettingsMapping> {
  const textYml = await readTextOrNull(settingsPath(outDir));
  if (textYml === null) throw new NoBatchSettingsError(`No batch/batch.yml in ${outDir}`);
  let settings: unknown;
  try { settings = yaml.safeLoad(textYml); } catch (e) { throw new NoBatchSettingsError(`${settingsPath(outDir)} is not valid YAML`); }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new NoBatchSettingsError(`${settingsPath(outDir)} has no settings`);
  }
  let protocols: string[] = [];
  try {
    const { table } = await readTableLimited(manifestPath(outDir));
    protocols = manifestProtocols(table.rows);
  } catch (e) { /* no manifest: the protocols are reported as not found */ }
  return mapBatchSettings(settings as Record<string, unknown>, outDir, protocols, schemas);
}
