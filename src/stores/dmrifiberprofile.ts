import { defineStore, storeToRefs } from 'pinia';
import { useInterval, useClientStore, useGlobalNotification } from './dtiplayground';
import lodash from 'lodash';
import { getUUID } from 'src/utils';

export const useDMRIFiberProfile= defineStore('DMRIFiberProfile', {
  state: () => ({
    app: null,
    root: '$HOME',
    tab: 'settings',
    splitterModel: 50,
    client: {},
    pipeline: [],
    execution: {},
    inProgress : false,
    isSuccessful : false,
    isFailed: false,
    logFilePath : '',
    lastLogLine : 0,
    logText: '',
    status: {},
    progressMessage: {},
    executionId: getUUID(),
    execution_command: 'dmrifiberprofile run -i <input datasheet> -p <input protocol>'
  }),
  actions: {
    clearProtocols() {
      this.pipeline = []
    },
    reset() {
      this.inProgress = false;
      this.isFailed = false;
      this.isSuccessful = false;
      this.resetLog();
      this.status = {};
      this.executionId =  getUUID();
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
        const { data } = await client.DMRIFiberProfile_getApplicationInfo();
        this.app = data;
        this.client = client;
        this.execution = this.getDefaultValues(this.app.protocol_template.ui.execution);
        this.sortModules();
        this.progressMessage = {message: 'Application data loaded', timeout: 1000, color : 'green'};
      } catch (e) {
        console.log(e);
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
      }
    },
    sortModules() {
      const default_pipeline = this.app.protocol_template.options.execution.pipeline.default_value;
      //console.log(default_pipeline);
      this.app.modules.system = this.app.modules.system.sort((x,y) => {
          // console.log(default_pipeline.indexOf(x.name),x.name);
          const xv = default_pipeline.indexOf(x.name) >= 0 ? default_pipeline.indexOf(x.name) : 999;
          const yv = default_pipeline.indexOf(y.name) >= 0 ? default_pipeline.indexOf(y.name) : 999;
          if ( xv > yv ) {
            return 1;
          } else if (xv < yv) {
            return -1;
          } else {
            return 0;
          }

          //console.log(res);
          return res;
      });
      //console.log(this.app.modules);
    },
    async attachLogfile(outputDir: string) {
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
    async detachLogfile(executionId: string = this.executionId) {
      const $i = useInterval();
      $i.removeInterval(executionId);
    },
    getDefaultValues(template): any {
      const pairs = template.map((x) => ([x.name, x.default_value]));
      const defvals = lodash.fromPairs(pairs);
      return defvals;
    },
    async getTemplate(name): Promise<any> {
     try {
        const { data } = await this.client.DMRIFiberProfile_getTemplate(name);
        return data.ui;
      } catch (e) {
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
      }
    },
    async setProtocols(data) {
      const new_pipeline = [];
      this.execution = data.io;
      lodash.forEach(data.pipeline, async (x) => {
        const [name, value] = x;
        const id = getUUID();
        new_pipeline.push({ id, name, value, template : this.getTemplate(name) });
      });
      const res = await Promise.all(new_pipeline.map((x) => x.template));
      new_pipeline.forEach((v, i ) => {
        v.template = res[i];
      });
      // Modules whose template could not be loaded are kept (their values are still valid
      // protocol), but the UI must not assume a template is present.
      const missing = new_pipeline.filter((x) => !x.template).map((x) => x.name);
      if (missing.length > 0) {
        this.progressMessage = {message: `Could not load module template(s): ${missing.join(', ')}`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
      }
      this.pipeline = new_pipeline;
    },
    buildPayload(overrides?: { pipeline?: any[]; execution?: any }) {
      const pipeline = overrides?.pipeline ?? this.pipeline;
      const execution = overrides?.execution ?? this.execution;
      return {
        output_dir: execution.output_directory,
        pipeline: pipeline.map((x) => [x.name,x.value]),
        io: execution
      };
    },
    // Returns true on success; on failure sets progressMessage and returns false.
    async prepare(payload?): Promise<boolean> {
      try {
        const $c = useClientStore();
        const client = await $c.client;
        const data = await client.DMRIFiberProfile_generateOutputDirectory(payload ?? this.buildPayload());
        this.progressMessage = {message: 'Protocol directory generated successfully', timeout: 1000, color : 'green'};
        return true;
      } catch (e) {
        console.log(e);
        if (e.response !== undefined ) this.progressMessage = {message: e.response.data.msg, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
        else this.progressMessage = {message: 'Connection Error', timeout: 1000, color : 'red', actions: [{icon: 'close'}]};
        return false;
      }
    },
    // overrides.pipeline / overrides.execution are used for this run only and are not written
    // into this.pipeline / this.execution. Anything else (e.g. a click event) is ignored.
    async execute(overrides?: { pipeline?: any[]; execution?: any }) {
      const $c = useClientStore();
      const client = await $c.client;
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
        const data = await client.DMRIFiberProfile_execute(payload);
        this.isSuccessful = true;
        this.progressMessage = { message: 'DMRI fiber profiling has been finished', timeout:20000, color:'green', actions:[{icon:'close'}]};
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
