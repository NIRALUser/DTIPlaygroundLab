import { definePipelineStore, pipelineClientMethods } from 'src/pipeline/store';

export const useDMRIFiberProfile = definePipelineStore({
  id: 'DMRIFiberProfile',
  methods: pipelineClientMethods('DMRIFiberProfile'),
  executionCommand: 'dmrifiberprofile run -i <input datasheet> -p <input protocol>',
  successMessage: 'DMRI fiber profiling has been finished',
});
