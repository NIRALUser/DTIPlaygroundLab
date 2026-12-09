import { describe, it, expect } from 'vitest';
import schemas from 'src/data/command-schemas.json';
import { shellQuote, shellJoin, splitList, splitLines } from 'src/commands/shell';
import { buildArgv, optionArgs, validate } from 'src/commands/argv';
import { fieldFor, formFields, initialValues, pathKind } from 'src/commands/form';
import { hasNativeSlurm, nativeSlurmDests, sbatchArgv, sbatchCommand } from 'src/commands/slurm';
import { commandUi } from 'src/data/command-ui';
import { CommandSchema, OptionSchema, SchemaFile } from 'src/commands/types';

const S = schemas as unknown as SchemaFile;
const opt = (o: Partial<OptionSchema>): OptionSchema => ({
  dest: 'x', flags: ['--x'], help: '', type: 'str', choices: null, default: null, nargs: null, required: false,
  action: 'store', positional: false, ...o,
});

describe('shell quoting', () => {
  it('leaves safe words alone and single-quotes the rest', () => {
    expect(shellQuote('/data/sub-01_dwi.nii.gz')).toBe('/data/sub-01_dwi.nii.gz');
    expect(shellQuote('--gres=gpu:1')).toBe('--gres=gpu:1');
    expect(shellQuote('')).toBe("''");
    expect(shellQuote('a b')).toBe("'a b'");
    expect(shellQuote('*acq-dir79*=dir79.yml')).toBe("'*acq-dir79*=dir79.yml'");
    expect(shellQuote("it's")).toBe("'it'\\''s'");
    expect(shellQuote('$HOME')).toBe("'$HOME'");
    expect(shellQuote('ses-(\\d+)m')).toBe("'ses-(\\d+)m'");
  });
  it('joins argv', () => {
    expect(shellJoin(['echo', 'a b', "c'd"])).toBe("echo 'a b' 'c'\\''d'");
  });
  it('splits lists on commas and whitespace, honouring quotes', () => {
    expect(splitList('a, b  c\nd')).toEqual(['a', 'b', 'c', 'd']);
    expect(splitList('"a b",c')).toEqual(['a b', 'c']);
    expect(splitList('')).toEqual([]);
    expect(splitLines('--a=1,2\n\n  --b \n')).toEqual(['--a=1,2', '--b']);
  });
});

describe('option arguments', () => {
  it('store_true / store_false emit the flag when checked', () => {
    expect(optionArgs(opt({ action: 'store_true', default: false }), true)).toEqual(['--x']);
    expect(optionArgs(opt({ action: 'store_true', default: false }), false)).toEqual([]);
    expect(optionArgs(opt({ flags: ['--no-clip'], dest: 'clip', action: 'store_false', default: true }), true)).toEqual(['--no-clip']);
  });
  it('boolean_optional emits --x or --no-x', () => {
    const o = opt({ flags: ['--rel', '--no-rel'], action: 'boolean_optional' });
    expect(optionArgs(o, true)).toEqual(['--rel']);
    expect(optionArgs(o, false)).toEqual(['--no-rel']);
    expect(optionArgs(o, null)).toEqual([]);
  });
  it('omits values equal to the default', () => {
    expect(optionArgs(opt({ type: 'int', default: 1, flags: ['-j', '--jobs'] }), '1')).toEqual([]);
    expect(optionArgs(opt({ type: 'int', default: 1, flags: ['-j', '--jobs'] }), '4')).toEqual(['--jobs', '4']);
    expect(optionArgs(opt({ type: 'float', default: 10 }), '10.0')).toEqual([]);
    expect(optionArgs(opt({ default: '24:00:00' }), '24:00:00')).toEqual([]);
    expect(optionArgs(opt({ default: '24:00:00' }), '')).toEqual([]);
    expect(optionArgs(opt({ nargs: '+', default: ['Output_Profiles'] }), 'Output_Profiles')).toEqual([]);
    expect(optionArgs(opt({ nargs: '+', default: ['Output_Profiles'] }), 'a b')).toEqual(['--x', 'a', 'b']);
  });
  it('nargs lists and bare nargs * flags', () => {
    expect(optionArgs(opt({ nargs: '+' }), 'a.yml, b.yml')).toEqual(['--x', 'a.yml', 'b.yml']);
    expect(optionArgs(opt({ nargs: '*', flags: ['-d', '--default-protocols'] }), true)).toEqual(['--default-protocols']);
    expect(optionArgs(opt({ nargs: '*' }), '')).toEqual([]);
  });
  it('append repeats the flag, one value per line', () => {
    expect(optionArgs(opt({ action: 'append', flags: ['--slurm-option'] }), '--gres=gpu:1\n--mail-type=END,FAIL'))
      .toEqual(['--slurm-option', '--gres=gpu:1', '--slurm-option', '--mail-type=END,FAIL']);
  });
});

describe('buildArgv', () => {
  const bids = S.tools.dmriprep.bids;
  it('puts positionals first, in order, then the options that differ from their defaults', () => {
    const v = { ...initialValues(bids), bids_dir: '/data/bids', output_dir: '/data/out', analysis_level: 'participant',
      protocols: '/p/a.yml', jobs: '1', dry_run: true, participant_label: '01 02' };
    expect(buildArgv('dmriprep', 'bids', bids, v)).toEqual(['dmriprep', 'bids', '/data/bids', '/data/out', 'participant',
      '--protocols', '/p/a.yml', '--participant-label', '01', '02', '--dry-run']);
  });
  it('uses placeholders for missing positionals', () => {
    const v = { ...initialValues(bids), output_dir: '/o' };
    expect(buildArgv('dmriprep', 'bids', bids, v, { placeholders: true }).slice(0, 5))
      .toEqual(['dmriprep', 'bids', '<bids_dir>', '/o', '<analysis_level>']);
  });
  it('adds global options before the command', () => {
    const g = S.global_options!.dmriprep;
    const argv = buildArgv('dmriprep', 'batch-status', S.tools.dmriprep['batch-status'], { output_dir: '/o', all: true },
      { globalOptions: g, globalValues: { config_dir: '/cfg', no_verbosity: false } });
    expect(argv).toEqual(['dmriprep', '--config-dir', '/cfg', 'batch-status', '/o', '--all']);
  });
});

describe('validate', () => {
  const bids = S.tools.dmriprep.bids;
  it('reports required, numbers, choices and exclusive groups', () => {
    const v = { ...initialValues(bids), bids_dir: '/b', output_dir: '/o', analysis_level: 'both', jobs: 'x',
      protocols: 'a.yml', default_protocols: true };
    const errors = validate(bids, v);
    const dests = errors.map((e) => e.dest);
    expect(dests).toContain('analysis_level');
    expect(dests).toContain('jobs');
    expect(dests).toContain('protocols');
    expect(dests).toContain('default_protocols');
    expect(validate(bids, { ...initialValues(bids), bids_dir: '/b', output_dir: '/o', analysis_level: 'group' })).toEqual([]);
    expect(validate(bids, initialValues(bids)).map((e) => e.dest)).toEqual(['bids_dir', 'output_dir', 'analysis_level']);
  });
});

describe('form fields', () => {
  it('derives kinds and the basic options from the overlay', () => {
    const bids = S.tools.dmriprep.bids;
    const fields = formFields(bids, commandUi('dmriprep', 'bids'));
    const by = Object.fromEntries(fields.map((f) => [f.dest, f]));
    expect(by.bids_dir.kind).toBe('dir');
    expect(by.analysis_level.kind).toBe('select');
    expect(by.protocols.kind).toBe('file');
    expect(by.protocols.multiple).toBe(true);
    expect(by.default_protocols.kind).toBe('list');
    expect(by.default_protocols.allowBareFlag).toBe(true);
    expect(by.dry_run.kind).toBe('flag');
    expect(by.slurm_option.kind).toBe('lines');
    expect(by.jobs.kind).toBe('number');
    expect(by.bids_dir.basic).toBe(true);
    expect(by.slurm_time.basic).toBe(false);
    expect(fields[0].dest).toBe('bids_dir');
  });
  it('guesses paths from names without an overlay', () => {
    expect(pathKind(opt({ dest: 'out_dir' }))).toBe('dir');
    expect(pathKind(opt({ dest: 'age_csv' }))).toBe('file');
    expect(pathKind(opt({ dest: 'bins' }))).toBe('none');
    expect(pathKind(opt({ dest: 'out_dir', type: 'int' }))).toBe('none');
    expect(fieldFor(opt({ dest: 'x', type: 'float', default: 0.5 })).hint).toBe('default: 0.5');
  });
});

describe('SLURM', () => {
  it('wraps a command in sbatch', () => {
    const cmd = shellJoin(['dmrifiberprofile', 'gather', '--out-dir', 'my out']);
    expect(sbatchArgv(cmd, { jobName: 'gather', partition: 'general', time: '02:00:00', mem: '8G', cpusPerTask: 4,
      output: 'slurm-%j.log', extra: '--gres=gpu:1\n--mail-type END' }))
      .toEqual(['sbatch', '--job-name', 'gather', '--partition', 'general', '--time', '02:00:00', '--mem', '8G',
        '--cpus-per-task', '4', '--output', 'slurm-%j.log', '--gres=gpu:1', '--mail-type', 'END', '--wrap', cmd]);
    expect(sbatchCommand(cmd, { jobName: 'g', partition: '' }))
      .toBe("sbatch --job-name g --wrap 'dmrifiberprofile gather --out-dir '\\''my out'\\'''");
  });
  it('knows which commands have their own SLURM options', () => {
    expect(hasNativeSlurm(S.tools.dmriprep.bids)).toBe(true);
    expect(hasNativeSlurm(S.tools.dmriprep['run-batch'])).toBe(true);
    expect(hasNativeSlurm(S.tools.dmriprep.run)).toBe(false);
    expect(nativeSlurmDests(S.tools.dmriprep.bids)).toContain('slurm_partition');
  });
});

describe('generated schema', () => {
  it('covers the batch and analysis commands, without the installation commands', () => {
    expect(Object.keys(S.tools.dmriprep)).toEqual(expect.arrayContaining(['bids', 'run-batch', 'batch-status', 'batch-report', 'run', 'run-dir', 'make-protocols']));
    expect(Object.keys(S.tools.dmrifiberprofile)).toEqual(expect.arrayContaining(['run', 'make-datasheet', 'gather', 'qc-profiles', 'qc-registration', 'impute-profiles']));
    for (const tool of Object.values(S.tools)) {
      for (const name of ['init', 'install-tools', 'update', 'add-module', 'remove-module', 'find-tools']) expect(tool[name]).toBeUndefined();
    }
    const cs: CommandSchema = S.tools.dmriprep.bids;
    expect(cs.options.filter((o) => o.positional).map((o) => o.dest)).toEqual(['bids_dir', 'output_dir', 'analysis_level']);
  });
  it('every overlay entry names existing options', () => {
    // a stale overlay after a backend change shows up here
    for (const [tool, commands] of Object.entries(S.tools)) {
      for (const [name, schema] of Object.entries(commands)) {
        const ui = commandUi(tool, name);
        const dests = new Set(schema.options.map((o) => o.dest));
        for (const d of [...(ui.basic ?? []), ...Object.keys(ui.paths ?? {})]) expect(dests.has(d), `${tool} ${name} ${d}`).toBe(true);
      }
    }
  });
});
