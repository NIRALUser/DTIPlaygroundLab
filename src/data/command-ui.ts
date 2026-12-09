// Hand-written overlay of src/data/command-schemas.json for the command builder:
//   basic  options always shown (the others are under "Advanced options"); without an entry: the positionals and
//          the required options
//   paths  'file' / 'dir' / 'none': kind of path picker, where the name heuristics of src/commands/form.ts are wrong
//   note   short text shown above the form
// Option names are argparse dests (e.g. --slurm-time -> slurm_time).

export type PathKind = 'file' | 'dir' | 'none';

export interface CommandUi {
  basic?: string[];
  paths?: Record<string, PathKind>;
  note?: string;
}

const BATCH_PATHS: Record<string, PathKind> = { slurm_setup: 'none', slurm_option: 'none', only: 'none', protocols: 'file' };

export const COMMAND_UI: Record<string, Record<string, CommandUi>> = {
  dmriprep: {
    bids: {
      basic: ['bids_dir', 'output_dir', 'analysis_level', 'protocols', 'default_protocols', 'participant_label',
        'session_label', 'num_threads', 'jobs', 'dry_run', 'rerun'],
      paths: { ...BATCH_PATHS, bids_dir: 'dir', output_dir: 'dir', participant_label: 'none', session_label: 'none',
        default_protocols: 'none' },
      note: 'participant processes the datasets (again: only those not done); group writes batch/qc_table.tsv, '
        + 'qc_report.html and fiberprofile_datasheet.csv. Follow the batch in the Batch dashboard.',
    },
    'run-batch': {
      basic: ['datasheet', 'output_dir', 'protocols', 'default_protocols', 'num_threads', 'jobs', 'dry_run', 'rerun'],
      paths: { ...BATCH_PATHS, datasheet: 'file', output_dir: 'dir', default_protocols: 'none' },
    },
    'batch-status': {
      basic: ['output_dir', 'all'],
      paths: { output_dir: 'dir' },
      note: 'Checks whether running datasets are still alive (squeue / process) and whether finished ones are outdated; '
        + 'writes batch/status.tsv.',
    },
    'batch-report': {
      basic: ['output_dir'],
      paths: { output_dir: 'dir' },
    },
    run: {
      basic: ['input_image_list', 'output_dir', 'protocols', 'default_protocols', 'output_file_base', 'num_threads'],
      paths: { input_image_list: 'file', output_dir: 'dir', protocols: 'file', default_protocols: 'none',
        output_file_base: 'none', global_variables: 'none', output_format: 'none' },
    },
    'run-dir': {
      basic: ['output_dir', 'overwrite'],
      paths: { output_dir: 'dir', global_variables: 'none' },
    },
    'make-protocols': {
      basic: ['input_images', 'output', 'module_list'],
      paths: { input_images: 'file', output: 'file', module_list: 'none', global_variables: 'none', output_format: 'none' },
    },
  },
  dmrifiberprofile: {
    run: {
      basic: ['input_file_list', 'output_dir', 'protocols', 'atlas', 'num_threads'],
      paths: { input_file_list: 'file', output_dir: 'dir', protocols: 'file', atlas: 'dir', id_regex: 'none',
        registration_folder: 'none', default_protocols: 'none', global_variables: 'none', output_file_base: 'none' },
    },
    'make-datasheet': {
      basic: ['base_dir', 'output', 'protocols'],
      paths: { base_dir: 'dir', output: 'file', protocols: 'file', id_regex: 'none', registration_folder: 'none' },
    },
    'qc-registration': {
      basic: ['data_dir', 'atlas_dir', 'out_dir', 'normative_dir', 'build_normative', 'age_csv', 'bins', 'scalar_metrics'],
      paths: { data_dir: 'dir', atlas_dir: 'dir', out_dir: 'dir', reference_dir: 'dir', normative_dir: 'dir',
        age_csv: 'file', batch_csv: 'file', registration_folder: 'none' },
    },
    'qc-profiles': {
      basic: ['profiles_dir', 'out_dir', 'age_csv', 'bins', 'prior_stats_dir', 'registration_qc', 'prep_qc', 'clean_dir'],
      paths: { profiles_dir: 'dir', out_dir: 'dir', plots_dir: 'dir', stats_dir: 'dir', clean_dir: 'dir',
        clean_plots_dir: 'dir', prior_stats_dir: 'dir', age_csv: 'file', batch_csv: 'file', registration_qc: 'file',
        prep_qc: 'file' },
    },
    'impute-profiles': {
      basic: ['profiles_dir', 'axis_dir', 'out_dir', 'method', 'prior_stats_dir', 'age_csv', 'report_dir'],
      paths: { profiles_dir: 'dir', axis_dir: 'dir', out_dir: 'dir', report_dir: 'dir', prior_stats_dir: 'dir',
        age_csv: 'file', model: 'file', fit_model: 'file', graph_model: 'file', fit_graph_model: 'file',
        transformer_model: 'file', fit_transformer_model: 'file', transformer_reference_dir: 'dir',
        transformer_reference_age_csv: 'file', graph_fibers_dir: 'dir', validate_dump_dir: 'dir', fallback: 'none',
        ensemble: 'none', norm: 'none', age_norm: 'none' },
    },
    gather: {
      basic: ['profiles_dir', 'fibers_dir', 'out_dir', 'metrics', 'tracts'],
      paths: { profiles_dir: 'dir', fibers_dir: 'dir', out_dir: 'dir', value_column: 'none' },
    },
    'compute-axis': {
      basic: ['inputs', 'output', 'profiles_dir'],
      paths: { inputs: 'file', output: 'file', profiles_dir: 'dir', profiles_output_dir: 'dir' },
    },
    'parametrize-fibers': {
      basic: ['inputs', 'output', 'step_size'],
      paths: { inputs: 'file', output: 'file' },
    },
    'flip-tensor': { basic: ['input', 'output', 'axes'], paths: { input: 'file', output: 'file', axes: 'none' } },
    'detect-tensor-flip': {
      basic: ['input', 'reference', 'output'],
      paths: { input: 'file', reference: 'file', transform: 'file', output: 'file' },
    },
    'make-protocols': {
      basic: ['input_files', 'output', 'module_list'],
      paths: { input_files: 'file', output: 'file', module_list: 'none', global_variables: 'none' },
    },
  },
};

export function commandUi(tool: string, command: string): CommandUi {
  return COMMAND_UI[tool]?.[command] ?? {};
}
