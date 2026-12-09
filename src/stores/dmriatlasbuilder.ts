import { defineStore } from 'pinia';
import { useClientStore } from './dtiplayground';
import { attachRunMonitor, detachRunMonitor, detachRunMonitorLater, cancelRun } from 'src/pipeline/runMonitor';
import { errorProgressMessage, successProgressMessage } from 'src/pipeline/messages';
import { getUUID } from 'src/utils';

export const useDMRIAtlas = defineStore('remoteDMRIAtlas', {
  state: () => ({
    app: null as any, // application template (YAML from the server)
    client: {} as any,
    inProgress : false,
    isSuccessful : false,
    isFailed: false,
    logFilePath : '',
    lastLogLine : 0,
    logText: '',
    status: {} as any,
    outputDir: '',
    progressMessage: {} as any,
    executionId: getUUID(),
    execution_command: 'dmriatlas build-dir <output directory>',
    // Data 
    splitterModel: 50,
    hbuild: [] as any[], // q-tree nodes of the build hierarchy
    parameters: null as Record<string, Record<string, any>> | null, // parameter group -> name -> value
    greedy: null as any, // greedy parameter table
    template: null as any,
    template_greedy: null as any,
    tab: 'hbuild',
    root: '$HOME',
  }),
  actions: {
    reset() {
      this.inProgress = false;
      this.isFailed = false;
      this.isSuccessful = false;
      this.resetLog();
      this.status = {};
      this.executionId =  getUUID();

      // data;
      // this.tab="hbuild";
      // this.greedy= null;
      // this.hbuild=[];
      // this.parameters=null;
      // this.template=null;
      // this.template_greedy=null;
      // await this.initialize();
    },
    resetLog() {
      this.lastLogLine = 0;
      this.logText = '';
    },
    async initialize() {
      if (this.app) return;
      try {
        const $c = useClientStore();
        const client = await $c.client;
        const { data } = await client.DMRIAtlasbuilder_getApplicationTemplate();
        this.app = data
        this.client = client;
        this.progressMessage = {message: 'Application data loaded', timeout: 1000, color : 'green'};
      } catch (e: any) {
        console.log(e);
        this.progressMessage = errorProgressMessage(e);
      }       
    },
    // Poll log.txt / status.json of the current run (see src/pipeline/runMonitor).
    async  attachLogfile(outputDir: string) {
      const $c = useClientStore();
      const client = await $c.client;
      return attachRunMonitor(this, { client, logFilePath: this.logFilePath, outputDir });
    },
    async  detachLogfile(executionId?: string) {
      detachRunMonitor(executionId ?? this.executionId);
    },
    // Returns true on success; on failure sets progressMessage and returns false.
    async generateProjectDirectory(payload: any): Promise<boolean> {
      try {
        const $c = useClientStore();
        const client = await $c.client;
        await client.DMRIAtlasbuilder_generateOutputDirectory(payload);
        this.progressMessage = {message: 'Parameter generated successfully', timeout: 1000, color : 'green'};
        return true;
      } catch (e: any) {
        this.progressMessage = errorProgressMessage(e);
        return false;
      } 
    },
    async executeDMRIAtlasBuilder(payload: any) {
      const $c = useClientStore();
      const client = await $c.client;
      this.reset();
      this.logFilePath = `${payload.output_dir}/log.txt`;
      this.outputDir = payload.output_dir;
      const executionId = this.executionId;
      this.inProgress = true;
      const generated = await this.generateProjectDirectory(payload);
      if (!generated) {
        // generateProjectDirectory() already set the failure message
        this.inProgress = false;
        this.isFailed = true;
        return false;
      }
      try {
        const exc_payload = {
          output_dir : payload.output_dir
        };
        this.attachLogfile(payload.output_dir);
        await client.DMRIAtlasbuilder_execute(exc_payload);
        this.isSuccessful = true;
        this.progressMessage = successProgressMessage('DTI Atlas building has finished');
        return true;
      } catch (e: any) {
        this.isSuccessful = false;
        this.isFailed = true;
        this.progressMessage = errorProgressMessage(e);
        return false;
      } finally {
        this.inProgress = false
        detachRunMonitorLater(executionId, (id) => this.detachLogfile(id));
      }
    },
    async cancel() {
      return cancelRun(this);
    }
  }
});