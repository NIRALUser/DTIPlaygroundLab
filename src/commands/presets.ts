// Named presets of the command builder: the option values (and the tool's global options) of one command, saved
// under a name in localStorage. Presets are kept per command ("<tool>/<command>").
import { CommandSchema, CommandValues } from './types';
import { initialValues } from './form';

export const PRESETS_STORAGE_KEY = 'dtiplaygroundlab.commandBuilder.presets';

export interface Preset {
  values: CommandValues;
  globals: CommandValues;
  savedAt: string; // ISO time
}

// command key -> preset name -> preset
export type PresetStore = Record<string, Record<string, Preset>>;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const presetKey = (tool: string, command: string) => `${tool}/${command}`;

function isObject(v: unknown): v is Record<string, any> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Saved presets; anything unreadable is ignored.
export function loadPresetStore(storage: KeyValueStorage): PresetStore {
  let raw: unknown;
  try { raw = JSON.parse(storage.getItem(PRESETS_STORAGE_KEY) || '{}'); } catch (e) { return {}; }
  if (!isObject(raw)) return {};
  const store: PresetStore = {};
  for (const [key, presets] of Object.entries(raw)) {
    if (!isObject(presets)) continue;
    for (const [name, p] of Object.entries(presets)) {
      if (!isObject(p) || !isObject(p.values)) continue;
      (store[key] ??= {})[name] = { values: p.values, globals: isObject(p.globals) ? p.globals : {}, savedAt: String(p.savedAt ?? '') };
    }
  }
  return store;
}

// Returns false when the storage refuses (full or disabled).
export function savePresetStore(storage: KeyValueStorage, store: PresetStore): boolean {
  try {
    storage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch (e) {
    return false;
  }
}

export function presetNames(store: PresetStore, key: string): string[] {
  return Object.keys(store[key] ?? {}).sort((a, b) => a.localeCompare(b));
}

export function setPreset(store: PresetStore, key: string, name: string, values: CommandValues, globals: CommandValues,
  now: Date = new Date()): PresetStore {
  return { ...store, [key]: { ...(store[key] ?? {}), [name]: { values: { ...values }, globals: { ...globals }, savedAt: now.toISOString() } } };
}

export function deletePreset(store: PresetStore, key: string, name: string): PresetStore {
  if (!store[key] || !(name in store[key])) return store;
  const presets = { ...store[key] };
  delete presets[name];
  const next = { ...store, [key]: presets };
  if (Object.keys(presets).length === 0) delete next[key];
  return next;
}

// Values of a preset applied to the current options of the command: options the command no longer has are dropped
// (listed in `dropped`), options the preset does not have are at their default.
export function applyPreset(schema: CommandSchema, preset: Preset): { values: CommandValues; dropped: string[] } {
  const values = initialValues(schema);
  const dropped: string[] = [];
  for (const [dest, v] of Object.entries(preset.values)) {
    if (dest in values) values[dest] = v;
    else dropped.push(dest);
  }
  return { values, dropped };
}
