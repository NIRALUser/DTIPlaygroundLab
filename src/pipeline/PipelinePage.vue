<template>
  <div>
      <div class="bg-black text-white">
        <template v-if="inProgress">
          <q-spinner-cube
            class="q-ma-xs"
            size="sm"
            :color="'primary'"
          />
        </template>
        <template v-else>
          <template v-if="isSuccessful">
            <q-icon name="check_circle_outline" class="q-ma-xs"
              size="sm" color="primary"/>
          </template>
          <template v-else-if="isFailed">
            <q-icon name="highlight_off" class="q-ma-xs"
              size="sm" :color="hasRun ? 'red' : 'transparent'"/>
          </template>
          <template v-else>
            <q-icon name="highlight_off" class="q-ma-xs"
              size="sm" :color="'transparent'"/>
          </template>
        </template>
<!--         <q-btn flat :disable="inProgress" @click="dumpParams">Dump Params</q-btn>
        <q-btn flat :disable="inProgress" @click="removeStorage">Remove Storage</q-btn> -->
        <q-btn flat :color="validate(io) ? 'primary': 'red'"
              :disable="inProgress || !validate(io)"
              @click="prepare">Generate Protocols</q-btn>
        <q-btn flat :color="validate(io) ? 'primary': 'red'"
              :disable="inProgress || !validate(io)"
              @click="execute">Execute</q-btn>
        <q-btn v-if="inProgress" flat color="red" 
              @click="abort">Cancel</q-btn>
        <q-btn flat no-caps color="primary" icon="fact_check" label="Open QC Results"
              :disable="!outputDir" :to="qcLink">
          <q-tooltip>{{ outputDir ? `QC results of ${outputDir}` : 'Set the output directory first' }}</q-tooltip>
        </q-btn>
        <q-btn v-if="config.tractViewerLink" flat no-caps color="primary" icon="timeline"
              label="Open fibers in tract viewer" :disable="!outputDir" :loading="findingFibers"
              @click="openFibers">
          <q-tooltip>Parameterized fibers of the run in {{ outputDir || 'the output directory' }}, in the tract viewer</q-tooltip>
        </q-btn>
      </div>
      <div>
        <q-tabs
          v-model="tab"
          inline-label
          class="bg-white text-primary shadow-2"
        >
              <q-tab name="settings" icon="image" ><div class="q-pa-sm text-bold gt-xs">Input</div><q-tooltip>Execution variables & command</q-tooltip></q-tab> 
              <q-tab name="pipeline" icon="view_carousel"><div class="q-pa-sm text-bold gt-xs">{{ config.pipelineTabLabel }}</div><q-tooltip>{{ config.pipelineTabTooltip }}</q-tooltip></q-tab>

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
                      <q-tab-panel name="settings">
                          <AutoForm :root="root" v-on:changed-dir="onChangedDir" v-if="app" :disable="inProgress" v-model="io" :template="app.protocol_template.ui.execution" v-on:changed-param="onChanged"/>
                          <!-- application-specific controls below the execution form -->
                          <slot name="settings-extra" :io="io" :root="root" :disable="inProgress" :onChanged="onChanged" :onChangedDir="onChangedDir"></slot>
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
                      <q-tab-panel name="pipeline">
                        <PipelineProtocols :config="config" :root="root" v-on:changed-dir="onChangedDir" :disable="inProgress" v-on:changed-param="onChanged"/>
                      </q-tab-panel>

                    </q-tab-panels>
                  </div>
                </template>
                <template v-slot:after>
                    <div>
                        <q-footer class="bg-white text-black">
                          <LogText v-if="logText.length > 0" :text="logText" :title="`Execution Log: ${logFilePath}`" height="240px"/>
                        </q-footer>
                    </div>
                </template>
            </q-splitter>
        </div>
  </div>

</template>

<script lang='ts'>

import { defineComponent, PropType, ref, onBeforeMount, onMounted, onUnmounted, watchEffect, computed, watch, reactive } from 'vue';
import lodash from 'lodash';
import PipelineProtocols from './PipelineProtocols.vue';
import AutoForm from 'src/components/AutoForm.vue';
import LogText from 'src/components/LogText.vue';
import { useRouter } from 'vue-router';
import { findParameterizedFiberDirs, outputDirOf, qcResultsLocation, tractViewerLocation } from './links';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import { useClientStore, useInterval,useGlobalNotification,  useGlobalVariables } from 'src/stores/dtiplayground';
import type { PipelinePageConfig } from './types';

export default defineComponent({
  props: {
    config: {
      type: Object as PropType<PipelinePageConfig>,
      required: true
    }
  },
  components: {
                PipelineProtocols,
                AutoForm,
                LogText
              },
  setup (props, ctx) {
    const $r = props.config.useStore();
    const prefix = props.config.storagePrefix;
    const key = (name: string) => `${prefix}-${name}`;
    const validate = (params: any) => props.config.validate(params);
    const hasRun = ref(false);
    const $c = useClientStore();
    const $q = useQuasar();
    const $i = useInterval();
    const $n = useGlobalNotification();
    const $g = useGlobalVariables();
    const { app,
            root, 
            tab,
            splitterModel,
            status,
            pipeline,
            execution : io,
            inProgress , 
            isSuccessful, 
            logText, 
            logFilePath,
            execution_command,
            progressMessage, 
            isFailed } = storeToRefs($r);


    function onProtocolsChanged(val) {
      saveCacheItemsPipeline();
    }
    function onOptionsChanged(val) {
      saveCacheItemsOptions();
    }

    function dumpParams(ev) {
      console.log('Pipeline',pipeline.value);
      console.log('Options', io.value);
      console.log('sessionStorage-Pipeline',JSON.parse(sessionStorage.getItem(key('pipeline'))));
      console.log('sessionStorage-IO',JSON.parse(sessionStorage.getItem(key('io'))));
    }
    function removeStorage(ev) {
      sessionStorage.clear()
    }
    async function prepare(ev) {
      await $r.prepare();
      execution_command.value = props.config.commandLine(io.value);
    }

    async function execute(ev) {
      hasRun.value = true;
      await $r.execute();
      execution_command.value = props.config.commandLine(io.value);
    }

    async function abort(ev) {
      await $r.cancel();
    }
    // links to the pages that show the output of the run
    const router = useRouter();
    const outputDir = computed(() => outputDirOf(io.value));
    const qcLink = computed(() => (outputDir.value ? qcResultsLocation(outputDir.value) : { path: '/qc' }));
    const findingFibers = ref(false);
    async function openFibers() {
      const dir = outputDir.value;
      if (!dir) return;
      findingFibers.value = true;
      let found: string[] = [];
      try {
        found = await findParameterizedFiberDirs(dir);
      } finally {
        findingFibers.value = false;
      }
      if (found.length === 0) {
        $q.notify({ message: `No parameterized_fibers folder below ${dir} (written by EXTRACT_Profile when the run has finished)`,
          timeout: 10000, color: 'orange', actions: [{ icon: 'close' }] });
        return;
      }
      if (found.length === 1) {
        router.push(tractViewerLocation(found[0]));
        return;
      }
      $q.dialog({
        title: 'Parameterized fibers',
        message: 'Several folders of parameterized fibers were found:',
        options: { type: 'radio', model: found[0], items: found.map((f) => ({ label: f.slice(dir.length + 1) || f, value: f })) },
        cancel: true,
      }).onOk((folder: string) => router.push(tractViewerLocation(folder)));
    }
    function copyExecutionCommand(ev) {
      navigator.clipboard.writeText(execution_command.value);
      $q.notify({message: 'Execution command copied to Clipboard', timeout: 1000, color : 'green'});
    }
    function saveCacheItemsPipeline() {
      sessionStorage.setItem(key('pipeline'), JSON.stringify(pipeline.value));
    }
    function saveCacheItemsOptions() {
      sessionStorage.setItem(key('io'), JSON.stringify(io.value));
    }
    function saveCacheWorkingDir() {
      sessionStorage.setItem(key('workingdir'), root.value);
    }
    function loadCachedTabIndex() {
      if (!(key('tab') in sessionStorage)) {
        tab.value = 'settings';
        return;
      }
      tab.value = sessionStorage.getItem(key('tab'));
    }
    function loadCachedItemsPipeline() {
      if (!(key('pipeline') in sessionStorage)) return;
      const cachedParams = JSON.parse(sessionStorage.getItem(key('pipeline')));
      pipeline.value = cachedParams;
    }
    function loadCachedItemsOptions() {
      if (!(key('io') in sessionStorage)) return;
      const cachedParams = JSON.parse(sessionStorage.getItem(key('io')));
      io.value = cachedParams;
    }
    function loadCachedWorkingDir() {
      if (!(key('workingdir') in sessionStorage)) return;
      const cachedParams = sessionStorage.getItem(key('workingdir'));
      root.value = cachedParams;    
    }
    function onChanged(ev) {
      saveCacheItemsOptions();
      saveCacheItemsPipeline();
      // console.log('Protocol changed');
      // console.log('Pipeline',pipeline.value);
      // console.log('Options',io.value);
    }
    function onChangedDir(ev) {
      root.value = ev;
      saveCacheWorkingDir();
    }
    watch(app, (nv, ov) => {
      //console.log(app.value);
    });
    watch(progressMessage, (nv,ov) => {
      $n.notify(progressMessage.value);
    })
    watch(tab, (nv, ov) => {
      sessionStorage.setItem(key('tab'), tab.value);
    });
    onBeforeMount(async () => {
      loadCachedItemsPipeline();
    });
    onMounted(async () => {
      await $r.initialize();
      loadCachedItemsOptions();
      loadCachedTabIndex();
      $g.setApplicationName(props.config.applicationName);
      root.value = $g.applicationInfo.home_dir;
      loadCachedWorkingDir();
    });
    onUnmounted(() => {
    });
    return {
      splitterModel,
      tab,
      onProtocolsChanged,
      onOptionsChanged,
      dumpParams,
      removeStorage,
      app,
      pipeline,
      io,
      prepare,
      execute,
      execution_command,
      copyExecutionCommand,
      abort,
      logText,
      logFilePath,
      outputDir,
      qcLink,
      findingFibers,
      openFibers,
      inProgress,
      isSuccessful,
      isFailed,
      hasRun,
      validate,
      onChanged,
      root,
      onChangedDir,
    }
  }
});

</script>
