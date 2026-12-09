// Files of a dmriprep batch output folder (`dmriprep bids` / `dmriprep run-batch`), as written by
// dtiplayground/dmri/preprocessing/batch.py and batch_report.py:
//   <out>/batch/batch.yml                   settings: config_dir, command, source (bids|datasheet), bids_dir|datasheet,
//                                           dmriprep_version, created                         (write_batch)
//   <out>/batch/manifest.tsv                MANIFEST_COLUMNS, one row per dataset              (write_batch)
//   <out>/batch/skipped.tsv                 name, reason                                       (write_batch)
//   <out>/batch/protocols/<id>.yml          protocol of each dataset                           (dataset_protocol)
//   <out>/batch/status.tsv                  states at the last batch-status / batch-report     (summarize)
//   <out>/batch/qc_table.tsv, qc_report.html, fiberprofile_datasheet.csv                      (batch_report.write_report)
//   <out>/batch/slurm_array.sh, slurm_ids_<stamp>[_n].txt, slurm_logs/<array job>_<task>.log   (write_slurm)
//   <out>/<output_dir>/batch_status.yml     STATUS_FILE: state of the dataset                  (write_status)
//   <out>/<output_dir>/batch_log.txt        LOG_FILE: output of the task (local execution)     (run_local)
//   <out>/<output_dir>/log.txt              log of the dmriprep pipeline                       (DMRIPrepApp.run)
//   <out>/<output_dir>/batch_task.lock      LOCK_FILE, held while a task processes the dataset

// Same as joinPath of src/api/files.ts (kept here so that this module doesn't load the API client).
export function joinPath(...parts: string[]): string {
  return parts.filter((p) => p !== undefined && p !== null && p !== '').join('/').replace(/\/{2,}/g, '/');
}

export const MANIFEST_COLUMNS = ['id', 'subject', 'session', 'output_dir', 'protocol', 'output_file_base', 'image_1',
  'image_2', 'overrides'];
export const STATUS_FILE = 'batch_status.yml';
export const LOG_FILE = 'batch_log.txt';
export const PIPELINE_LOG = 'log.txt';
export const LOCK_FILE = 'batch_task.lock';

export const batchDir = (out: string) => joinPath(out, 'batch');
export const manifestPath = (out: string) => joinPath(out, 'batch', 'manifest.tsv');
export const skippedPath = (out: string) => joinPath(out, 'batch', 'skipped.tsv');
export const settingsPath = (out: string) => joinPath(out, 'batch', 'batch.yml');
export const statusTablePath = (out: string) => joinPath(out, 'batch', 'status.tsv');
export const protocolPath = (out: string, id: string) => joinPath(out, 'batch', 'protocols', `${id}.yml`);
export const qcTablePath = (out: string) => joinPath(out, 'batch', 'qc_table.tsv');
export const qcReportPath = (out: string) => joinPath(out, 'batch', 'qc_report.html');
export const fiberprofileDatasheetPath = (out: string) => joinPath(out, 'batch', 'fiberprofile_datasheet.csv');
export const slurmScriptPath = (out: string) => joinPath(out, 'batch', 'slurm_array.sh');
export const slurmLogsDir = (out: string) => joinPath(out, 'batch', 'slurm_logs');
export const datasetDir = (out: string, outputDir: string) => joinPath(out, outputDir);
export const statusPath = (out: string, outputDir: string) => joinPath(out, outputDir, STATUS_FILE);
export const taskLogPath = (out: string, outputDir: string) => joinPath(out, outputDir, LOG_FILE);
export const pipelineLogPath = (out: string, outputDir: string) => joinPath(out, outputDir, PIPELINE_LOG);
