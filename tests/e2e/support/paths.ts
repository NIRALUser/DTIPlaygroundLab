// Server paths of the test data. They are the real absolute paths of this checkout's tests/ folder: the mocked API
// serves them from disk, and a live local DTIPlayground server reads the same files.
import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';

export const FIXTURE_ROOT = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/+$/, '');

export const fx = (...parts: string[]) => posix.join(FIXTURE_ROOT, ...parts);

export const PATHS = {
  qc: fx('fixtures', 'qc'), // qc-registration / qc-profiles tables (registration_qc.csv, profile_qc_mean.csv, ...)
  run: fx('fixtures', 'volsel', 'run'), // a dmriprep run (dwi_EDDY_motion.tsv, dwi_IMAGE_ndc.tsv, ...)
  batch: fx('fixtures', 'batch', 'real'), // a dmriprep batch output folder with batch/qc_table.tsv
  // a small batch whose first dataset folder has QC files (EDDY motion, image QC)
  batchQc: fx('e2e', 'fixtures', 'batch_qc'),
  protocolA: fx('fixtures', 'batch', 'real', 'batch', 'protocols', 'sub-9007_ses-60mo.yml'),
  protocolB: fx('e2e', 'fixtures', 'protocols', 'protocol_b.yml'), // A with num_threads and one parameter changed
};
