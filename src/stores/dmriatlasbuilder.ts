import { defineStore } from 'pinia';
import { useClientStore, useGlobalNotification } from './dtiplayground';
import { attachRunMonitor, detachRunMonitor, detachRunMonitorLater, cancelRun } from 'src/pipeline/runMonitor';
import { getUUID } from 'src/utils';

export const useDMRIAtlas = defineStore('remoteDMRIAtlas', {
  state: () => ({
    app: null,
    client: {},
    inProgress : false,
    isSuccessful : false,
    isFailed: false,
    logFilePath : '',
    lastLogLine : 0,
    logText: '',
    status: {},
    outputDir: '',
    progressMessage: {},
    executionId: getUUID(),
    execution_command: 'dmriatlas build-dir <output directory>',
    // Data 
    splitterModel: 50,
    hbuild: [],
    parameters: null,
    greedy: null,
    template: null,
    template_greedy: null,
    tab: 'hbuild',
    root: '$HOME',
  }),
  actions: {
    async reset() {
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
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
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
        const $n = useGlobalNotification();
        const client = await $c.client;
        const data = await client.DMRIAtlasbuilder_generateOutputDirectory(payload);
        this.progressMessage = {message: 'Parameter generated successfully', timeout: 1000, color : 'green'};
        return true;
      } catch (e: any) {
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
        return false;
      } 
    },
    async executeDMRIAtlasBuilder(payload: any) {
      const $c = useClientStore();
      const $n = useGlobalNotification();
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
        const data = await client.DMRIAtlasbuilder_execute(exc_payload);
        this.isSuccessful = true;
        this.progressMessage = { message: 'DTI Atlas building has been fnished', timeout:20000, color:'green', actions:[{icon:'close'}]};
        return true;
      } catch (e: any) {
        this.isSuccessful = false;
        this.isFailed = true;
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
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