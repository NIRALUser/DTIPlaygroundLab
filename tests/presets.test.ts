import { describe, it, expect } from 'vitest';
import schemas from 'src/data/command-schemas.json';
import { SchemaFile } from 'src/commands/types';
import { initialValues } from 'src/commands/form';
import {
  applyPreset, deletePreset, KeyValueStorage, loadPresetStore, presetKey, presetNames, PRESETS_STORAGE_KEY, savePresetStore,
  setPreset,
} from 'src/commands/presets';
import { batchCommandOf, manifestProtocols, mapBatchSettings } from 'src/commands/batchSettings';

const S = schemas as unknown as SchemaFile;

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
}

describe('command presets', () => {
  const key = presetKey('dmriprep', 'bids');
  it('saves, lists, loads and deletes presets per command', () => {
    const storage = memoryStorage();
    let store = loadPresetStore(storage);
    expect(store).toEqual({});
    store = setPreset(store, key, 'cluster', { num_threads: '8', dry_run: true }, { config_dir: '/cfg' }, new Date('2026-01-02T03:04:05Z'));
    store = setPreset(store, key, 'Alpha', { num_threads: '2' }, {});
    store = setPreset(store, presetKey('dmriprep', 'run-batch'), 'other', {}, {});
    expect(presetNames(store, key)).toEqual(['Alpha', 'cluster']);
    expect(savePresetStore(storage, store)).toBe(true);
    const reloaded = loadPresetStore(storage);
    expect(reloaded[key].cluster).toEqual({ values: { num_threads: '8', dry_run: true }, globals: { config_dir: '/cfg' },
      savedAt: '2026-01-02T03:04:05.000Z' });
    let next = deletePreset(reloaded, key, 'cluster');
    expect(presetNames(next, key)).toEqual(['Alpha']);
    next = deletePreset(next, key, 'Alpha');
    expect(key in next).toBe(false);
    expect(deletePreset(next, key, 'missing')).toBe(next);
  });
  it('overwrites a preset of the same name and copies the values', () => {
    const values = { num_threads: '1' };
    let store = setPreset({}, key, 'p', values, {});
    values.num_threads = '9';
    expect(store[key].p.values.num_threads).toBe('1');
    store = setPreset(store, key, 'p', { num_threads: '3' }, {});
    expect(presetNames(store, key)).toEqual(['p']);
    expect(store[key].p.values.num_threads).toBe('3');
  });
  it('ignores unreadable storage', () => {
    expect(loadPresetStore(memoryStorage({ [PRESETS_STORAGE_KEY]: 'not json' }))).toEqual({});
    expect(loadPresetStore(memoryStorage({ [PRESETS_STORAGE_KEY]: '[1]' }))).toEqual({});
    const s = loadPresetStore(memoryStorage({ [PRESETS_STORAGE_KEY]: JSON.stringify({ k: { ok: { values: {} }, bad: 3 }, x: 5 }) }));
    expect(Object.keys(s)).toEqual(['k']);
    expect(s.k.ok.globals).toEqual({});
  });
  it('reports a full storage', () => {
    const failing: KeyValueStorage = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    expect(savePresetStore(failing, {})).toBe(false);
  });
  it('applies a preset to the current options of the command', () => {
    const schema = S.tools.dmriprep.bids;
    const { values, dropped } = applyPreset(schema, { values: { num_threads: '4', removed_option: 'x' }, globals: {}, savedAt: '' });
    expect(values.num_threads).toBe('4');
    expect(values.dry_run).toBe(initialValues(schema).dry_run);
    expect(dropped).toEqual(['removed_option']);
  });
});

// keys as written by dmriprep (bin/dmriprep.py _batch_settings + batch.write_batch); synthetic paths
const BIDS_SETTINGS = {
  config_dir: '/home/user/.niral-dti',
  command: ['/opt/env/bin/python3', '/opt/env/bin/dmriprep.py'],
  source: 'bids',
  bids_dir: '/data/study/BIDS',
  dmriprep_version: '0.9.0',
  created: '2026-01-01T00:00:00',
};

describe('batch.yml -> command options', () => {
  it('maps a bids batch', () => {
    const m = mapBatchSettings(BIDS_SETTINGS, '/data/out/', ['/data/protocols/p.yml'], S);
    expect(m.command).toBe('bids');
    expect(m.values).toEqual({ output_dir: '/data/out', analysis_level: 'participant', bids_dir: '/data/study/BIDS',
      protocols: '/data/protocols/p.yml' });
    expect(m.globals).toEqual({ config_dir: '/home/user/.niral-dti' });
    expect(m.unmapped.map((u) => u.key).sort()).toEqual(['command', 'created', 'dmriprep_version']);
    expect(m.notes.length).toBe(1);
    // every mapped option exists in the schema
    const dests = new Set(S.tools.dmriprep.bids.options.map((o) => o.dest));
    for (const d of Object.keys(m.values)) expect(dests.has(d)).toBe(true);
  });
  it('maps a datasheet batch to run-batch', () => {
    const m = mapBatchSettings({ config_dir: '/c', source: 'datasheet', datasheet: '/d/sheet.csv', command: ['x'] }, '/o', [], S);
    expect(m.command).toBe('run-batch');
    expect(m.values).toEqual({ output_dir: '/o', datasheet: '/d/sheet.csv' });
    expect(m.mapped.find((x) => x.key === 'source')?.dest).toBe('(command)');
    expect(m.unmapped.find((u) => u.key === 'manifest.tsv protocol')?.reason).toMatch(/no protocol/);
  });
  it('does not guess the protocols of several or generated protocols', () => {
    const several = mapBatchSettings(BIDS_SETTINGS, '/o', ['/p/a.yml', '/p/b.yml'], S);
    expect(several.values.protocols).toBeUndefined();
    expect(several.unmapped.find((u) => u.key === 'manifest.tsv protocol')?.reason).toMatch(/2 different/);
    const generated = mapBatchSettings(BIDS_SETTINGS, '/o', ['/o/batch/default_protocols/protocol_1.yml'], S);
    expect(generated.values.protocols).toBeUndefined();
    expect(generated.unmapped.find((u) => u.key === 'manifest.tsv protocol')?.reason).toMatch(/default-protocols/);
  });
  it('reports unknown keys and unknown batch kinds', () => {
    const m = mapBatchSettings({ ...BIDS_SETTINGS, future_key: 1 }, '/o', [], S);
    expect(m.unmapped.find((u) => u.key === 'future_key')).toBeTruthy();
    const unknown = mapBatchSettings({ config_dir: '/c' }, '/o', [], S);
    expect(unknown.command).toBeNull();
    expect(unknown.unmapped[0].key).toBe('source');
    expect(batchCommandOf({ bids_dir: '/b' })).toBe('bids');
    expect(batchCommandOf({ datasheet: '/b' })).toBe('run-batch');
  });
  it('takes the unique protocols of the manifest', () => {
    expect(manifestProtocols([{ protocol: '/a.yml' }, { protocol: ' /a.yml ' }, { protocol: '' }, { protocol: '/b.yml' }]))
      .toEqual(['/a.yml', '/b.yml']);
  });
});
