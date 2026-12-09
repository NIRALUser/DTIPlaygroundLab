// Types of src/data/command-schemas.json (written by scripts/generate_command_schemas.py from the argparse parsers
// of the installed dmriprep / dmrifiberprofile).

export type OptionAction =
  | 'store' | 'store_true' | 'store_false' | 'append' | 'append_const' | 'store_const' | 'count'
  | 'boolean_optional' | string;

export interface OptionSchema {
  dest: string;
  flags: string[];          // [] for positionals
  help: string | null;
  type: 'str' | 'int' | 'float' | 'bool' | string;
  choices: (string | number)[] | null;
  default: unknown;
  nargs: number | string | null; // null: one value; '?', '*', '+', or a count
  required: boolean;
  action: OptionAction;
  positional: boolean;
  metavar?: string | string[] | null;
  exclusive_group?: string; // options of the same mutually exclusive group
}

export interface CommandSchema {
  help: string;
  description: string;
  options: OptionSchema[];
}

export interface SchemaFile {
  generated_at: string;
  backend_version: string | null;
  tools: Record<string, Record<string, CommandSchema>>;
  global_options?: Record<string, OptionSchema[]>;
  tool_descriptions?: Record<string, string>;
}

// Value of a form field: text for values and lists, boolean for flags, null/'' for "not given (default)".
// For nargs '*' options, true means "the flag without values".
export type FieldValue = string | number | boolean | null | undefined;
export type CommandValues = Record<string, FieldValue>;
