import type { PipelinePageConfig } from 'src/pipeline/types';
import { useDMRIPrep } from 'src/stores/dmriprep';
import { validatePrepParams } from './validation';

export const dmriprepPageConfig: PipelinePageConfig = {
  useStore: useDMRIPrep,
  storagePrefix: 'dmriprep',
  applicationName: 'Prep',
  pipelineTabLabel: 'QC Protocol',
  pipelineTabTooltip: 'QC Module Pipelining and protocol setup',
  validate: validatePrepParams,
  commandLine: (io: any) => `dmriprep run-dir ${io.output_directory}`,
};
