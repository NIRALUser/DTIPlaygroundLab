import type { PipelinePageConfig } from 'src/pipeline/types';
import { useDMRIFiberProfile } from 'src/stores/dmrifiberprofile';
import { validateFiberProfileParams } from './validation';

export const dmrifiberprofilePageConfig: PipelinePageConfig = {
  useStore: useDMRIFiberProfile,
  storagePrefix: 'dmrifiberprofile',
  applicationName: 'Profile',
  pipelineTabLabel: 'Protocol',
  pipelineTabTooltip: 'Fiber profile module pipelining and protocol setup',
  validate: validateFiberProfileParams,
  commandLine: (io: any) => `dmrifiberprofile run -i ${io.input_datasheet} -p ${io.output_directory}/protocols.yml`,
  tractViewerLink: true,
};

// Folder (below the output folder of a dmriprep batch) and name of the datasheet that
// `dmriprep batch-report <folder>` (or `dmriprep bids ... group`) writes for dmrifiberprofile
// (dtiplayground/dmri/preprocessing/batch_report.py).
export const BATCH_SUBDIR = 'batch';
export const BATCH_DATASHEET = 'fiberprofile_datasheet.csv';
