import { definePipelineStore, pipelineClientMethods } from 'src/pipeline/store';

export const useDMRIPrep = definePipelineStore({
  id: 'DMRIPrep',
  methods: pipelineClientMethods('DMRIPrep'),
  executionCommand: 'dmriprep run-dir <output directory>',
  successMessage: 'DTI QC has been fnished',
});
