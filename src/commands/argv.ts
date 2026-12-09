// Form values -> command line (argv) of a dmriprep / dmrifiberprofile command, and validation of the values.
import { CommandSchema, CommandValues, FieldValue, OptionSchema } from './types';
import { splitList, splitLines } from './shell';

export function isFlagAction(o: OptionSchema): boolean {
  return ['store_true', 'store_false', 'store_const', 'append_const'].includes(o.action);
}

export function isListOption(o: OptionSchema): boolean {
  return o.nargs === '+' || o.nargs === '*' || (typeof o.nargs === 'number' && o.nargs > 1);
}

// Flag written on the command line: the first long flag (--name), else the first one.
export function preferredFlag(o: OptionSchema): string {
  return o.flags.find((f) => f.startsWith('--')) ?? o.flags[0] ?? '';
}

// --x / --no-x of a BooleanOptionalAction.
function booleanOptionalFlags(o: OptionSchema): [string, string] {
  const neg = o.flags.find((f) => f.startsWith('--no-'));
  const pos = o.flags.find((f) => f.startsWith('--') && !f.startsWith('--no-'));
  return [pos ?? (neg ? '--' + neg.slice(5) : preferredFlag(o)), neg ?? '--no-' + preferredFlag(o).replace(/^-+/, '')];
}

export function isEmpty(v: FieldValue): boolean {
  return v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
}

function defaultList(o: OptionSchema): string[] | null {
  if (o.default === null || o.default === undefined) return null;
  return Array.isArray(o.default) ? o.default.map(String) : [String(o.default)];
}

function sameScalar(o: OptionSchema, value: string): boolean {
  if (o.default === null || o.default === undefined) return false;
  if (o.type === 'int' || o.type === 'float' || typeof o.default === 'number') {
    const n = Number(value);
    return value.trim() !== '' && Number.isFinite(n) && n === Number(o.default);
  }
  return value === String(o.default);
}

// Items of a list option (nargs '+', '*', N) or of a positional with several values.
export function listItems(v: FieldValue): string[] {
  if (typeof v !== 'string') return v === null || v === undefined || typeof v === 'boolean' ? [] : [String(v)];
  return splitList(v);
}

// Arguments of one option ([] when not given or equal to the default).
export function optionArgs(o: OptionSchema, v: FieldValue): string[] {
  if (o.positional) {
    if (isEmpty(v)) return [];
    return isListOption(o) ? listItems(v) : [String(v).trim()];
  }
  const flag = preferredFlag(o);
  switch (o.action) {
    case 'store_true':
    case 'store_false':
    case 'store_const':
    case 'append_const':
      // checkbox: checked = the flag is given (store_false flags are 'no-...' switches)
      return v === true ? [flag] : [];
    case 'boolean_optional': {
      const [pos, neg] = booleanOptionalFlags(o);
      if (v === true || v === 'true') return [pos];
      if (v === false || v === 'false') return [neg];
      return [];
    }
    case 'count': {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Array(Math.floor(n)).fill(flag) : [];
    }
    case 'append': {
      // one value per line; each is given with its own flag
      const values = typeof v === 'string' ? splitLines(v) : [];
      const args: string[] = [];
      for (const item of values) {
        if (isListOption(o)) args.push(flag, ...splitList(item)); else args.push(flag, item);
      }
      return args;
    }
    default: {
      if (isListOption(o)) {
        if (v === true && o.nargs === '*') return [flag]; // flag without values (e.g. -d: default pipeline)
        if (isEmpty(v) || typeof v === 'boolean') return [];
        const items = listItems(v);
        const def = defaultList(o);
        if (def && def.length === items.length && def.every((d, i) => d === items[i])) return [];
        return [flag, ...items];
      }
      if (isEmpty(v) || typeof v === 'boolean') return [];
      const s = String(v).trim();
      if (sameScalar(o, s)) return [];
      return [flag, s];
    }
  }
}

export interface BuildOptions {
  // insert <dest> for missing required positionals, so the preview keeps the order of the arguments
  placeholders?: boolean;
  globalOptions?: OptionSchema[];
  globalValues?: CommandValues;
}

// argv of `<tool> [global options] <command> <positionals...> <options...>`.
// Positionals come first, in order: an option with nargs '+'/'*' would otherwise take them as its values.
export function buildArgv(tool: string, command: string, schema: CommandSchema, values: CommandValues,
  opts: BuildOptions = {}): string[] {
  const argv = [tool];
  for (const o of opts.globalOptions ?? []) argv.push(...optionArgs(o, (opts.globalValues ?? {})[o.dest]));
  argv.push(command);
  for (const o of schema.options.filter((x) => x.positional)) {
    const args = optionArgs(o, values[o.dest]);
    if (args.length === 0 && opts.placeholders && o.required) argv.push(`<${o.dest}>`); else argv.push(...args);
  }
  for (const o of schema.options.filter((x) => !x.positional)) argv.push(...optionArgs(o, values[o.dest]));
  return argv;
}

export interface ValidationError { dest: string; message: string }

function hasValue(o: OptionSchema, v: FieldValue): boolean {
  if (isFlagAction(o)) return v === true;
  if (o.action === 'boolean_optional') return v === true || v === false || v === 'true' || v === 'false';
  if (v === true && o.nargs === '*') return true;
  return !isEmpty(v) && typeof v !== 'boolean';
}

// Required options and positionals, numbers, choices, number of values, mutually exclusive groups.
export function validate(schema: CommandSchema, values: CommandValues): ValidationError[] {
  const errors: ValidationError[] = [];
  const label = (o: OptionSchema) => (o.positional ? o.dest : preferredFlag(o));
  const groups: Record<string, OptionSchema[]> = {};
  for (const o of schema.options) {
    const v = values[o.dest];
    const given = hasValue(o, v);
    if (o.exclusive_group && given) (groups[o.exclusive_group] ||= []).push(o);
    if (!given) {
      if (o.required) errors.push({ dest: o.dest, message: `${label(o)} is required` });
      continue;
    }
    if (isFlagAction(o) || o.action === 'boolean_optional' || v === true) continue;
    const items = o.action === 'append' ? splitLines(String(v))
      : (isListOption(o) ? listItems(v) : [String(v).trim()]);
    if (o.nargs === '+' && items.length === 0) errors.push({ dest: o.dest, message: `${label(o)} needs at least one value` });
    if (typeof o.nargs === 'number' && o.nargs > 1 && items.length !== o.nargs) {
      errors.push({ dest: o.dest, message: `${label(o)} needs ${o.nargs} values` });
    }
    for (const item of items) {
      if (o.type === 'int' && !/^[-+]?\d+$/.test(item)) {
        errors.push({ dest: o.dest, message: `${label(o)}: '${item}' is not an integer` }); break;
      }
      if (o.type === 'float' && (item === '' || !Number.isFinite(Number(item)))) {
        errors.push({ dest: o.dest, message: `${label(o)}: '${item}' is not a number` }); break;
      }
      if (o.choices && !o.choices.map(String).includes(item)) {
        errors.push({ dest: o.dest, message: `${label(o)}: '${item}' is not one of ${o.choices.join(', ')}` }); break;
      }
    }
  }
  for (const members of Object.values(groups)) {
    if (members.length > 1) {
      const names = members.map(label).join(', ');
      for (const m of members) errors.push({ dest: m.dest, message: `${names} can't be used together` });
    }
  }
  return errors;
}
