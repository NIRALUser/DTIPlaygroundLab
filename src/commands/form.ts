// Schema options -> form fields of the command builder.
import { CommandSchema, CommandValues, OptionSchema } from './types';
import { CommandUi, PathKind } from 'src/data/command-ui';
import { isFlagAction, isListOption, preferredFlag } from './argv';

export type FieldKind = 'flag' | 'tristate' | 'select' | 'number' | 'text' | 'list' | 'lines' | 'file' | 'dir';

export interface FormField {
  option: OptionSchema;
  dest: string;
  label: string;       // flag (--name) or positional name
  kind: FieldKind;
  multiple: boolean;   // several values (nargs '+', '*', N; comma/space separated)
  basic: boolean;
  required: boolean;
  allowBareFlag: boolean; // nargs '*': the flag may be given without values
  hint: string;        // default and input format
  help: string;
}

const DIR_NAME = /(^|_)(dir|dirs|folder|directory)$/;
const FILE_NAME = /(file|files|csv|tsv|datasheet|protocols?|_path|image|images|image_list|input|inputs|^output$|^reference$|transform|model)$/;

// Kind of path of an option: overlay first, then the name.
export function pathKind(o: OptionSchema, ui: CommandUi = {}): PathKind {
  const overlay = ui.paths?.[o.dest];
  if (overlay) return overlay;
  if (o.choices || (o.type !== 'str' && o.type !== undefined)) return 'none';
  if (isFlagAction(o) || o.action === 'boolean_optional' || o.action === 'count') return 'none';
  if (DIR_NAME.test(o.dest)) return 'dir';
  if (FILE_NAME.test(o.dest)) return 'file';
  return 'none';
}

function formatDefault(v: unknown): string {
  if (Array.isArray(v)) return v.join(' ');
  return String(v);
}

export function fieldFor(o: OptionSchema, ui: CommandUi = {}): FormField {
  const multiple = isListOption(o);
  let kind: FieldKind;
  if (isFlagAction(o)) kind = 'flag';
  else if (o.action === 'boolean_optional') kind = 'tristate';
  else if (o.action === 'append') kind = 'lines';
  else if (o.choices && !multiple) kind = 'select';
  else {
    const p = pathKind(o, ui);
    if (p !== 'none') kind = p;
    else if (multiple) kind = 'list';
    else if (o.type === 'int' || o.type === 'float' || o.action === 'count') kind = 'number';
    else kind = 'text';
  }
  const hints: string[] = [];
  const hasDefault = o.default !== null && o.default !== undefined && !isFlagAction(o) && o.action !== 'boolean_optional';
  if (hasDefault && !(Array.isArray(o.default) && o.default.length === 0)) hints.push(`default: ${formatDefault(o.default)}`);
  if (multiple) hints.push(o.nargs === '+' ? 'one or more values, separated by spaces or commas' : 'values separated by spaces or commas');
  if (kind === 'lines') hints.push('one value per line');
  if (o.choices && multiple) hints.push(`among ${o.choices.join(', ')}`);
  const basicList = ui.basic;
  const basic = basicList ? (basicList.includes(o.dest) || o.required) : (o.positional || o.required);
  return {
    option: o,
    dest: o.dest,
    label: o.positional ? o.dest : preferredFlag(o),
    kind,
    multiple,
    basic,
    required: o.required,
    allowBareFlag: o.nargs === '*' && !o.positional && o.action === 'store',
    hint: hints.join('; '),
    help: o.help ?? '',
  };
}

export function formFields(schema: CommandSchema, ui: CommandUi = {}): FormField[] {
  const fields = schema.options.map((o) => fieldFor(o, ui));
  if (!ui.basic) return fields;
  // basic options in the order of the overlay, then the others in the order of the parser
  const order = (f: FormField) => {
    const i = ui.basic!.indexOf(f.dest);
    return i < 0 ? 1000 : i;
  };
  return fields.map((f, i) => ({ f, i })).sort((a, b) => (order(a.f) - order(b.f)) || (a.i - b.i)).map((x) => x.f);
}

// Initial values: nothing given (every option at its default).
export function initialValues(schema: CommandSchema): CommandValues {
  const values: CommandValues = {};
  for (const o of schema.options) values[o.dest] = (isFlagAction(o)) ? false : (o.action === 'boolean_optional' ? null : '');
  return values;
}
