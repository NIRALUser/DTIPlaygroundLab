import { defineStore, storeToRefs } from 'pinia';
import { useInterval, useClientStore, useGlobalNotification } from './dtiplayground';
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
      } catch (e) {
        console.log(e);
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
      }       
    },
    async  attachLogfile(outputDir: string) {
      const $i = useInterval();
      const $c = useClientStore();
      const client = await $c.client;
      // Capture the run's identity so a late tick can't write into (or be removed by) a later run.
      const executionId = this.executionId;
      const logFilePath = this.logFilePath;
      let busy = false;
      $i.addInterval(executionId, async () => {
        if (busy) return; // previous tick still running: skip, otherwise log lines get duplicated
        busy = true;
        try {
          try {
            const { data } = await client.getTextFileContent(logFilePath, this.lastLogLine);
            if (this.executionId !== executionId) return;
            this.logText = this.logText + data.join('');
            this.lastLogLine = this.lastLogLine + data.length;
          } catch (e) {
            // log file may not exist yet
          }
          try {
            const { data } = await client.getTextWholeFile(`${outputDir}/status.json`);
            if (this.executionId !== executionId) return;
            this.status = JSON.parse(data);
          } catch (e) {
            // status file may not exist yet
          }
        } finally {
          busy = false;
        }
      }, 5000);
      return executionId;
    },
    async  detachLogfile(executionId: string = this.executionId) {
      const $i = useInterval();
      $i.removeInterval(executionId);
    },
    // Returns true on success; on failure sets progressMessage and returns false.
    async generateProjectDirectory(payload): Promise<boolean> {
      try {
        const $c = useClientStore();
        const $n = useGlobalNotification();
        const client = await $c.client;
        const data = await client.DMRIAtlasbuilder_generateOutputDirectory(payload);
        this.progressMessage = {message: 'Parameter generated successfully', timeout: 1000, color : 'green'};
        return true;
      } catch (e) {
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
        return false;
      } 
    },
    async executeDMRIAtlasBuilder(payload) {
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
      } catch (e) {
        this.isSuccessful = false;
        this.isFailed = true;
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
        return false;
      } finally {
        this.inProgress = false
        setTimeout(() => {
          this.detachLogfile(executionId);
        },10000);
      }      
    },
    async cancel() {
      // status comes from the 5s status.json poll; only trust a pid reported as running for this run.
      const st: any = this.status || {};
      const pid = st.status === 'running' ? st.pid : undefined;
      if (pid === undefined || pid === null) {
        this.progressMessage = {message: 'Process ID not known yet, please try again in a few seconds', timeout: 5000, color : 'orange', actions: [{icon: 'close'}]};
        return false;
      }
      try {
        const $c = useClientStore();
        const client = await $c.client;
        await client.KillByPID(pid);
        return true;
      } catch (e) {
        console.log(e);
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
        return false;
      }
    }
  }
});