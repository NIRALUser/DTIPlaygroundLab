<template>
  <div>
      <div class="bg-black text-white" v-if="parameters && hbuild">
        <template v-if="running">
          <q-spinner-cube
            class="q-ma-xs"
            size="sm"
            :color="'primary'"
          />
        </template>
        <template v-else>
          <template v-if="success">
            <q-icon name="check_circle_outline" class="q-ma-xs"
              size="sm" color="secondary"/>
          </template>
          <template v-else-if="failed">
            <q-icon name="highlight_off" class="q-ma-xs"
              size="sm" :color="hasRun ? 'red' : 'transparent'"/>
          </template>
          <template v-else>
            <q-icon name="highlight_off" class="q-ma-xs"
              size="sm" :color="'transparent'"/>
          </template>
        </template>
        <q-btn flat v-if="isDev" :disable="running" @click="dumpParams">Dump Params</q-btn>
<!--         <q-btn flat  @click="loadDir">Load Dir</q-btn> -->
        <q-btn flat  :disable="running" @click="newBuild">New</q-btn>
        <q-btn flat  :disable="running" @click="loadParams">Load Params</q-btn>
        <q-btn flat  :disable="running" @click="loadGreedy">Load Greedy</q-btn>
        <q-btn flat   @click="saveParams">Save Params</q-btn>
        <q-btn flat   @click="saveGreedy">Save Greedy</q-btn>
        <q-input ref="fileInput" style="display:none" v-model="localFile" type="file" label="Standard" ></q-input>
        <q-btn flat :color="validateAtlasParams(parameters, hbuild[0]) ? 'primary': 'red'" 
              :disable="running || !validateAtlasParams(parameters, hbuild[0])" 
              @click="generateRemoteParams">Generate Build</q-btn>
        <q-btn flat :color="validateAtlasParams(parameters, hbuild[0]) ? 'primary': 'red'" 
              :disable="running || !validateAtlasParams(parameters, hbuild[0])" 
              @click="execute">Execute</q-btn>
        <q-btn v-if="running" flat color="red" 
              @click="abort">Cancel</q-btn>
        <q-btn flat no-caps color="primary" icon="fact_check" label="Open QC Results"
              :disable="!outputDir" :to="qcLink">
          <q-tooltip>{{ outputDir ? `QC results of ${outputDir}` : 'Set the output directory first' }}</q-tooltip>
        </q-btn>

      </div>
      <div>
        <q-tabs
          v-model="tab"
          inline-label
          class="bg-white text-primary shadow-2"
        >
              <q-tab name="hbuild" icon="account_tree"><div class="q-pa-sm text-bold gt-sm">Input</div><q-tooltip>HBuild Tree</q-tooltip></q-tab>
              <q-tab name="affineatlas" icon="transform"><div class="q-pa-sm text-bold gt-sm">Affine Atlas</div><q-tooltip>Affine Atlas Parameters</q-tooltip></q-tab>
              <q-tab name="diffeomorphicatlas" icon="polyline"><div class="q-pa-sm text-bold gt-sm">Diffeomorphic Atlas</div><q-tooltip>Diffeomorphic Atlas Parameters</q-tooltip></q-tab> 
              <q-tab name="finalresample" icon="loop" ><div class="q-pa-sm text-bold gt-sm">Final Resampling</div><q-tooltip>Resampling Parameters</q-tooltip></q-tab> 
        </q-tabs>
      </div>
      <q-separator/>
      <div>
            <q-splitter 
                v-model="splitterModel"
                horizontal>
                <template v-slot:before>
                  <div>
                    <q-tab-panels v-model="tab" animated >
                      <q-tab-panel name="hbuild">
                        <AutoForm v-if="parameters && template" :root="root" v-on:changed-dir="onChangedDir" :disable="running" v-model="parameters.execution" :template="template.parameter_groups.execution.parameters" />
                        <HBuild :disable="running" v-model="hbuild"  :root="root" v-on:changed-dir="onChangedDir"/>
                        <q-item dense>
                          <q-item-section>
                            <q-input dense v-model="execution_command" label="Commandline Execution Command"> 
                              <template v-slot:append>
                                 <q-btn flat color="primary" icon="content_copy" @click="copyExecutionCommand" label="Copy"/>
                                 <q-tooltip>Copy execution command for command line execution</q-tooltip>
                              </template>
                            </q-input>
                          </q-item-section>
                        </q-item>
                      </q-tab-panel>
                      <q-tab-panel name="affineatlas">
                          <AutoForm v-if="parameters && template" :root="root" v-on:changed-dir="onChangedDir" :disable="running" v-model="parameters.affine_atlas" :template="template.parameter_groups.affine_atlas.parameters"/>
                      </q-tab-panel>
                      <q-tab-panel name="diffeomorphicatlas">
                         
                          <AutoForm v-if="parameters && template" :disable="running" v-model="parameters.diffeomorphic_atlas" :template="template.parameter_groups.diffeomorphic_atlas.parameters" />
                          <EditableTable title="Greedy Parameters" :disable="running" v-model = "greedy" />
                      </q-tab-panel>
                      <q-tab-panel name="finalresample">
                          <AutoForm v-if="parameters && template" :root="root" v-on:changed-dir="onChangedDir" :disable="running" v-model="parameters.final_resample" :template="template.parameter_groups.final_resample.parameters" />
                      </q-tab-panel>
<!--                       <q-tab-panel name="settings">
                          <AutoForm :root="root" v-on:changed-dir="onChangedDir" :disable="running" v-model="parameters.execution" :template="template.parameter_groups.execution.parameters" />
                      </q-tab-panel> -->
                    </q-tab-panels>
                  </div>
                </template>
                <template v-slot:after>
                    <div>
                        <q-footer class="bg-white text-black">
                          <LogText v-if="logtext.length > 0" :text="logtext" :title="`Execution Log: ${logFilePath}`" height="240px"/>
                        </q-footer>
                    </div>
                </template>
            </q-splitter>
        </div>
  </div>

</template>

<script lang='ts'>

import { defineComponent, ref, computed, onBeforeMount, onMounted, onUnmounted, watch } from 'vue';
import lodash from 'lodash';
import HBuild from './hbuild/HBuild.vue';
import AutoForm from 'src/components/AutoForm.vue';
import EditableTable from 'src/components/EditableTable.vue';
import LogText from 'src/components/LogText.vue';
import { qcResultsLocation } from 'src/pipeline/links';
import { atlasOutputDir } from './links';
import { storeToRefs } from 'pinia';
import { useQuasar, type QInput } from 'quasar';
import { useGlobalNotification, useGlobalVariables } from 'src/stores/dtiplayground';
import { useDMRIAtlas } from 'src/stores/dmriatlasbuilder';
import { hbuildFromQtree, convertABParameters } from './convert';
import { validateAtlasParams } from './validation';
import { download } from 'src/utils';

export default defineComponent({
  components: { 
                HBuild, 
                AutoForm,
                EditableTable,
                LogText
              },
  setup () {
    const $r = useDMRIAtlas();
    const hasRun = ref(false);
    const $q = useQuasar();
    const $n = useGlobalNotification();
    const $g = useGlobalVariables();
    const isDev = import.meta.env.QUASAR_DEV;
    const {
      splitterModel,
      hbuild,
      parameters,
      greedy,
      template,
      template_greedy,
      tab,
      root,
      execution_command,
    } = storeToRefs($r);
    const { 
            app, 
            inProgress : running, 
            isSuccessful: success, 
            logText: logtext, 
            logFilePath,
            progressMessage : message, 
            isFailed: failed 
    } = storeToRefs($r);
    const fileInput = ref<QInput | null>(null);
    const localFile = ref<any>(null);
    const currentLoadingType = ref<string | null>(null);

    // Returns false (and notifies) when the application template could not be loaded.
    function loadRemoteTemplates(): boolean {
      if (!app.value || !app.value.tables) {
        $q.notify({message: 'Atlas builder application data could not be loaded from the server', timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
        return false;
      }
      template.value = app.value; 
      template_greedy.value = app.value.tables.greedy;
      return true;
    }
    function loadDefaultParameters() {
      const res: Record<string, Record<string, any>> = {};
      lodash.forIn(template.value.parameter_groups, (v: any, k: string) => {
        const pairs = v.parameters.map((x: any) => ([x.name, x.value]));
        res[k] = lodash.fromPairs(pairs);
      });
      parameters.value = res;
      greedy.value = template_greedy.value.table
    }
    function loadParameters(params: Record<string, any>) {
      const res: Record<string, Record<string, any>> = {};
      lodash.forIn(template.value.parameter_groups, (v: any, k: string) => {
        const pairs = v.parameters.map((x: any) => ([x.name, x.value]));
        res[k] = lodash.fromPairs(pairs);
        lodash.forIn(params, (val, key) => {
          if (key in res[k]) {
            res[k][key]= val;
          }
        });
      });
      parameters.value = res; 
    }
    function dumpParams() {
      console.log('Tree',hbuild.value);
      console.log('Params',parameters.value);
      console.log('Greedy',greedy.value);
    }
    async function generateRemoteParams() {
      if (!hbuild.value || !parameters.value || hbuild.value.length < 1 || parameters.value.execution.m_OutputPath.length < 1) {
        $q.notify({message: 'Parameters are not ready', timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
        return;
      }
      const payload = {
        output_dir: parameters.value.execution.m_OutputPath,
        hbuild: hbuildFromQtree(hbuild.value[0]),
        config: convertABParameters(parameters.value),
        greedy: greedy.value,
      };
      await $r.generateProjectDirectory(payload);
      execution_command.value = `dmriatlas build-dir ${parameters.value.execution.m_OutputPath}`;
    }

    async function execute() {
      if (!hbuild.value || !parameters.value || hbuild.value.length < 1 || parameters.value.execution.m_OutputPath.length < 1) {
        $q.notify({message: 'Parameters are not ready', timeout: 20000, color : 'red', actions: [{icon: 'close'}]});
        return;
      }
      hasRun.value = true;
      const payload = {
        output_dir: parameters.value.execution.m_OutputPath,
        hbuild: hbuildFromQtree(hbuild.value[0]),
        config: convertABParameters(parameters.value),
        greedy: greedy.value,
      };
      await $r.executeDMRIAtlasBuilder(payload);
      execution_command.value = `dmriatlas build-dir ${parameters.value.execution.m_OutputPath}`;
    }
    // link to the QC results page of the output folder (like the dmriprep / fiber profile run pages)
    const outputDir = computed(() => atlasOutputDir(parameters.value));
    const qcLink = computed(() => (outputDir.value ? qcResultsLocation(outputDir.value) : { path: '/qc' }));
    function copyExecutionCommand() {
      navigator.clipboard.writeText(execution_command.value);
      $q.notify({message: 'Execution command copied to Clipboard', timeout: 1000, color : 'green'});
    }
    async function openParamsFile(file: File) {
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener('load', (ev) => {
        const data = JSON.parse(String(ev.target?.result));
        loadParameters(data);
        localFile.value = null;
        $q.notify({message: 'Parameter file loaded', timeout: 1000, color : 'green'});
      });
      await reader.readAsText(file);
    }
    async function openGreedyFile(file: File) {
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener('load', (ev) => {
        const data = JSON.parse(String(ev.target?.result));
        greedy.value = data;
        localFile.value = null;
        $q.notify({message: 'Greedy parameter file loaded', timeout: 1000, color : 'green'});
      });
      await reader.readAsText(file);
    }
    async function newBuild() {
      const previousApp = app.value;
      app.value = null;
      await $r.initialize();
      if (!loadRemoteTemplates()) {
        // keep the current build usable instead of leaving the page without a template
        app.value = previousApp;
        return;
      }
      loadDefaultParameters();
      hbuild.value = [];
    }
    function loadDir() {

    }
    function loadParams() {
      currentLoadingType.value = 'params';
      fileInput.value?.$el.click();
    }
    function loadGreedy() {
      currentLoadingType.value = 'greedy';
      fileInput.value?.$el.click();
    }
    function saveParams() {
      const clone = JSON.parse(JSON.stringify(parameters.value));
      const converted = convertABParameters(clone);
      console.log(converted);
      const s = JSON.stringify(converted, null, 2);
      download("config.json",s);
    }
    function saveGreedy() {
      const data = greedy.value;
      const s = JSON.stringify(data, null, 2);
      download("greedy.json",s);
    }
    function onChangedDir(ev: string) {
      root.value = ev;
    }
    async function abort() {
      await $r.cancel()
    }
    watch(message, () => {
      $n.notify(message.value);
    })
    watch(localFile, async (nv) => {
      if (!nv) return;
      console.log(currentLoadingType.value);
      console.log(nv);
      if (nv.length < 1) return;
      const file = nv[0];
      if (currentLoadingType.value === 'params') {
        await openParamsFile(file);
      } else if (currentLoadingType.value === 'greedy') {
        await openGreedyFile(file);
      }
    });
    watch(tab, () => {
    });
    onBeforeMount(async () => {
    });
    onMounted(async () => {
      await $r.initialize();
      if (loadRemoteTemplates()) {
        if (!parameters.value || !greedy.value) {
          loadDefaultParameters();
        }
      }
      $g.setApplicationName('Atlas');
      root.value = $g.applicationInfo.home_dir;
    });
    onUnmounted(() => {
    });
    return {
      splitterModel,
      hbuild,
      template,
      parameters,
      greedy,
      tab,
      logtext,
      logFilePath,
      outputDir,
      qcLink,
      running,
      success,
      failed,
      hasRun,
      validateAtlasParams,
      root,
      onChangedDir,
      abort,

      // IO
      newBuild,
      loadDir,
      loadParams,
      loadGreedy,
      saveParams,
      saveGreedy,

      //Execution
      generateRemoteParams,
      execute,
      execution_command,
      copyExecutionCommand,

      // Elm
      localFile,
      fileInput,
      // Dev
      dumpParams,
      isDev,
    }
  }
});

</script>
