import type { PipelineStore } from './store';

// What differs between the pipeline application pages (PipelinePage.vue / PipelineProtocols.vue).
export interface PipelinePageConfig {
  useStore: () => PipelineStore;
  // Prefix of the sessionStorage keys: <prefix>-pipeline, -io, -workingdir, -tab, -currentIndex.
  storagePrefix: string;
  // Name given to useGlobalVariables().setApplicationName.
  applicationName: string;
  // Label and tooltip of the protocol tab.
  pipelineTabLabel: string;
  pipelineTabTooltip: string;
  // Whether the execution (io) parameters allow generating/executing.
  validate: (io: any) => boolean;
  // Command line equivalent of the run, shown after Generate Protocols / Execute.
  commandLine: (io: any) => string;
  // Show "Open fibers in tract viewer" (parameterized fibers of a dmrifiberprofile run).
  tractViewerLink?: boolean;
}
