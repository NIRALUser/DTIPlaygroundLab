// Store factory for the protocol-pipeline applications (dmriprep, dmrifiberprofile): application info
// and module templates from the server, the pipeline being edited, the execution (io) parameters, and
// running the pipeline on the server with log/status monitoring.
import { defineStore } from 'pinia';
import lodash from 'lodash';
import { useClientStore } from 'src/stores/dtiplayground';
import { getUUID } from 'src/utils';
import { errorProgressMessage, successProgressMessage } from './messages';
import { attachRunMonitor, detachRunMonitor, detachRunMonitorLater, cancelRun } from './runMonitor';

// Names of the client methods of one application (src/api/client).
export interface PipelineClientMethods {
  getApplicationInfo: string;
  getTemplate: string;
  generateOutputDirectory: string;
  execute: string;
}

export interface PipelineStoreConfig {
  id: string;
  methods: PipelineClientMethods;
  // Initial (placeholder) command shown in the "Commandline Execution Command" field.
  executionCommand: string;
  // Notification after a successful run.
  successMessage: string;
}

export interface PipelineRunOverrides {
  pipeline?: any[];
  execution?: any;
}

export function pipelineClientMethods(prefix: string): PipelineClientMethods {
  return {
    getApplicationInfo: `${prefix}_getApplicationInfo`,
    getTemplate: `${prefix}_getTemplate`,
    generateOutputDirectory: `${prefix}_generateOutputDirectory`,
    execute: `${prefix}_execute`,
  };
}

async function getClient(): Promise<any> {
  return useClientStore().client;
}

export function definePipelineStore(config: PipelineStoreConfig) {
  const m = config.methods;
  return defineStore(config.id, {
    state: () => ({
      app: null as any,
      root: '$HOME',
      tab: 'settings',
      splitterModel: 50,
      client: {} as any,
      pipeline: [] as any[],
      execution: {} as any,
      inProgress: false,
      isSuccessful: false,
      isFailed: false,
      logFilePath: '',
      lastLogLine: 0,
      logText: '',
      status: {} as any,
      progressMessage: {} as any,
      executionId: getUUID(),
      execution_command: config.executionCommand,
    }),
    actions: {
      clearProtocols() {
        this.pipeline = [];
      },
      reset() {
        this.inProgress = false;
        this.isFailed = false;
        this.isSuccessful = false;
        this.resetLog();
        this.status = {};
        this.executionId = getUUID();
      },
      resetLog() {
        this.lastLogLine = 0;
        this.logText = '';
      },
      async initialize() {
        if (this.app) return;
        try {
          const client = await getClient();
          const { data } = await client[m.getApplicationInfo]();
          this.app = data;
          this.client = client;
          this.execution = this.getDefaultValues(this.app.protocol_template.ui.execution);
          this.sortModules();
          this.progressMessage = { message: 'Application data loaded', timeout: 1000, color: 'green' };
        } catch (e) {
          console.log(e);
          this.progressMessage = errorProgressMessage(e);
        }
      },
      // System modules in the order of the default pipeline, the others after them.
      sortModules() {
        const default_pipeline: string[] = this.app.protocol_template.options.execution.pipeline.default_value;
        const rank = (name: string) => (default_pipeline.indexOf(name) >= 0 ? default_pipeline.indexOf(name) : 999);
        this.app.modules.system = this.app.modules.system.sort((x: any, y: any) => {
          const xv = rank(x.name);
          const yv = rank(y.name);
          if (xv > yv) return 1;
          if (xv < yv) return -1;
          return 0;
        });
      },
      // Poll log.txt / status.json of the current run (see src/pipeline/runMonitor).
      async attachLogfile(outputDir: string) {
        const client = await getClient();
        return attachRunMonitor(this, { client, logFilePath: this.logFilePath, outputDir });
      },
      async detachLogfile(executionId?: string) {
        detachRunMonitor(executionId ?? this.executionId);
      },
      getDefaultValues(template: any[]): any {
        const pairs = template.map((x: any) => ([x.name, x.default_value]));
        return lodash.fromPairs(pairs);
      },
      async getTemplate(name: string): Promise<any> {
        try {
          const { data } = await this.client[m.getTemplate](name);
          return data.ui;
        } catch (e) {
          this.progressMessage = errorProgressMessage(e);
        }
      },
      async setProtocols(data: any) {
        const new_pipeline: any[] = [];
        this.execution = data.io;
        lodash.forEach(data.pipeline, (x: any) => {
          const [name, value] = x;
          const id = getUUID();
          new_pipeline.push({ id, name, value, template: this.getTemplate(name) });
        });
        const res = await Promise.all(new_pipeline.map((x) => x.template));
        new_pipeline.forEach((v, i) => {
          v.template = res[i];
        });
        // Modules whose template could not be loaded are kept (their values are still valid
        // protocol), but the UI must not assume a template is present.
        const missing = new_pipeline.filter((x) => !x.template).map((x) => x.name);
        if (missing.length > 0) {
          this.progressMessage = { message: `Could not load module template(s): ${missing.join(', ')}`, timeout: 20000, color: 'red', actions: [{ icon: 'close' }] };
        }
        this.pipeline = new_pipeline;
      },
      buildPayload(overrides?: PipelineRunOverrides) {
        const pipeline = overrides?.pipeline ?? this.pipeline;
        const execution = overrides?.execution ?? this.execution;
        return {
          output_dir: execution.output_directory,
          pipeline: pipeline.map((x: any) => [x.name, x.value]),
          io: execution,
        };
      },
      // Returns true on success; on failure sets progressMessage and returns false.
      async prepare(payload?: any): Promise<boolean> {
        try {
          const client = await getClient();
          await client[m.generateOutputDirectory](payload ?? this.buildPayload());
          this.progressMessage = { message: 'Protocol directory generated successfully', timeout: 1000, color: 'green' };
          return true;
        } catch (e) {
          console.log(e);
          this.progressMessage = errorProgressMessage(e);
          return false;
        }
      },
      // overrides.pipeline / overrides.execution are used for this run only and are not written
      // into this.pipeline / this.execution. Anything else (e.g. a click event) is ignored.
      async execute(overrides?: PipelineRunOverrides) {
        const client = await getClient();
        const opts = (overrides && typeof overrides === 'object' && ('pipeline' in overrides || 'execution' in overrides)) ? overrides : undefined;
        this.reset();
        const executionId = this.executionId;
        const payload = this.buildPayload(opts);
        this.logFilePath = `${payload.output_dir}/log.txt`;
        this.inProgress = true;
        const prepared = await this.prepare(payload);
        if (!prepared) {
          // prepare() already set the failure message
          this.inProgress = false;
          this.isFailed = true;
          return false;
        }
        try {
          this.attachLogfile(payload.output_dir);
          await client[m.execute](payload);
          this.isSuccessful = true;
          this.progressMessage = successProgressMessage(config.successMessage);
          return true;
        } catch (e) {
          this.isSuccessful = false;
          this.isFailed = true;
          this.progressMessage = errorProgressMessage(e);
          return false;
        } finally {
          this.inProgress = false;
          detachRunMonitorLater(executionId, (id) => this.detachLogfile(id));
        }
      },
      async cancel() {
        return cancelRun(this);
      },
    },
  });
}

export type PipelineStoreDefinition = ReturnType<typeof definePipelineStore>;
export type PipelineStore = ReturnType<PipelineStoreDefinition>;
