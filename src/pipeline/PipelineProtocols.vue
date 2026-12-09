<template>
      <div>
        <ConfirmDialog ref="confirmDialogDelete" v-model="confirmed"/>
        <RemoteFileSelectDialog :root="root" v-on:changed-dir="onChangedDir" ref="fileDialog" root="/" v-model="selectedFiles"/>
          <div class="row">
                <div><q-btn  :disable="disable"
                             color="primary" 
                             flat 
                             icon="content_paste"
                             @click="clearContent">
                         Clear</q-btn >
                         <q-tooltip>Clear current protocol pipeline</q-tooltip></div>
                <div><q-btn  
                            :disable="disable" 
                            color="primary" 
                            flat 
                            icon="folder_open"
                            @click="openFile">
                        Open
                    </q-btn ><q-tooltip>Open protocol file file in JSON format</q-tooltip></div>
                <div><q-btn  
                            color="primary" 
                            flat 
                            icon="download"
                            @click="downloadFile">
                        Download 
                </q-btn >
                <q-input ref="fileInput" style="display:none" v-model="localFile" type="file" label="Standard" ></q-input>
                <q-tooltip>Save protocol file in JSON format)</q-tooltip></div>
          </div>
          <q-separator/>
          <div>
            <q-splitter 
                v-model="splitterModel"
                >
                <template v-slot:before>
                  <div class="row">
                      <div class="col-6"> <!-- First Column -->
                           <div>
                             <q-list  padding class="module-list noselect">
                                 <q-item>
                                    <q-item-section>
                                        <q-item-label overline>SYSTEM MODULES</q-item-label>
                                        <q-item-label caption>Modules installed as default</q-item-label>
                                    </q-item-section>
                                 </q-item>
                                 <q-separator/>
                                 <draggable
                                   :list="app.modules.system"
                                   itemKey="_id"
                                   :group="{name: 'modules', pull: 'clone', put:false}"
                                   v-bind:clone="handleClone"
                                   >
                                      <template #item="{element: m, index}">
                                       <q-item dense 
                                               clickable 
                                               :disable="disable"
                                               class="q-pa-auto col-12 text-bold text-primary" 
                                               @dblclick="onDoubleClick(m.name)">
                                          <q-item-section>
                                              <q-item-label>{{ m.name }}</q-item-label>
                                              <q-tooltip>Double Click or Drag to Add this module</q-tooltip>
                                          </q-item-section>
                                       </q-item>
                                      </template>
                                  </draggable>
                             </q-list>
                           </div>
                           <div>
                             <q-list bordered padding class="noselect">
                                 <q-item>
                                    <q-item-section>
                                        <q-item-label overline>USER MODULES</q-item-label>
                                        <q-item-label caption>Custom user modules</q-item-label>
                                    </q-item-section>
                                 </q-item>
                                 <q-separator/>
                                  <draggable
                                   :list="app.modules.user"
                                   itemKey="_id"
                                   :group="{name: 'modules', pull: 'clone', put:false}"
                                   >
                                      <template #item="{element: m, index}">
                                       <q-item dense 
                                               clickable 
                                               :disable="disable"
                                               class="q-pa-auto col-12 text-bold text-primary" 
                                               @dblclick="onDoubleClick(m.name)">
                                          <q-item-section>
                                              <q-item-label>{{ m.name }}</q-item-label>
                                              <q-tooltip>Double Click to Add this module</q-tooltip>
                                          </q-item-section>
                                       </q-item>
                                      </template>
                                  </draggable>
                             </q-list>
                            </div>
                      </div> <!-- First Column Ends-->
                      <div class="col-6"> <!-- Second Column -->
                           <div>
                             <q-list padding class="noselect">
                                 <q-item>
                                    <q-item-section>
                                        <q-item-label overline>PIPELINE</q-item-label>
                                        <q-item-label caption>Selected Modules in order of execution (top to bottom)</q-item-label>
                                    </q-item-section>
                                 </q-item>
                                 <q-separator/>
                                 <draggable
                                    :list="pipeline"
                                   itemKey="id"
                                   :group="{name: 'modules'}"
                                   @change="onPipelineChanged"
                                  >
                                    <template #item="{element:m , index: i}">
                                       <q-item dense 
                                               clickable 
                                               :class="{ 'q-pa-auto col-12 text-bold': true, 'bg-primary text-white' :currentIndex === i }" 
                                               @click="showProtocol(i)"
                                               :key="`${i}-${m.id}`">
<!--                                                v-for="m, i in pipeline"
                                               :key="`${i}-${m.id}`"> -->
                                          <q-item-section>
                                              <q-item-label>{{ m.name }}</q-item-label>
                                          </q-item-section>
                                          <template v-if="currentIndex === i && !disable">
                                               <q-item-section @click.stop="moveUp(i)" side>
                                                <q-icon color="white" name="keyboard_arrow_up" />
                                               </q-item-section>
                                               <q-item-section @click.stop="moveDown(i)" side >
                                                <q-icon clickable color="white" name="keyboard_arrow_down" />
                                               </q-item-section>
                                               <q-item-section @click.stop="onDeleteModule(i)" side>
                                                <q-icon color="red" name="delete_outline" />
                                               </q-item-section>
                                           </template>
                                       </q-item>
                                     </template>
                                 </draggable>
                             </q-list>
                            </div>
                      </div> <!-- Second Column Ends-->
                  </div>
                </template>
                <template v-slot:after>
                  <div v-if="pipeline.length > 0">
                      <q-list padding v-if="pipeline[currentIndex] && pipeline[currentIndex].id">
                          <q-item class="q-pa-auto col-12">
                            <q-item-section>
                                <q-item-label overline>{{ pipeline[currentIndex].name }}</q-item-label>
                                <q-item-label caption>{{ pipeline[currentIndex].template?.description }}</q-item-label>
                            </q-item-section>
                          </q-item>
                          <q-separator/>
                          <q-item-label overline>Protocol</q-item-label>
                          <AutoForm :root="root" v-on:changed-dir="onChangedDir" :disable="disable" :key = "`${pipeline[currentIndex].id}-protocol`" v-model="pipeline[currentIndex].value.protocol" :template="pipeline[currentIndex].template?.protocol" v-on:changed-param="onChanged"/>
                          <q-item-section><q-item-label overline>Execution option</q-item-label></q-item-section>
                          <AutoForm :root="root" v-on:changed-dir="onChangedDir"  :disable="disable" :key = "`${pipeline[currentIndex].id}-options`" v-model="pipeline[currentIndex].value.options" :template="pipeline[currentIndex].template?.options"  v-on:changed-param="onChanged"/>
                      </q-list>
                  </div>
                </template>
            </q-splitter>
           </div>
      </div>
</template>

<script lang="ts">

import { defineComponent, onMounted, watch, watchEffect, ref, reactive, toRaw, PropType } from 'vue';
import { storeToRefs } from 'pinia';
import lodash from 'lodash';
import { download, getUUID, moveArrayElement } from 'src/utils';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';
import ConfirmDialog from 'src/components/ConfirmDialog.vue';
import AutoForm from 'src/components/AutoForm.vue';
import { useQuasar } from 'quasar';
import type { PipelinePageConfig } from './types';
import draggable from 'vuedraggable';

export default defineComponent({
  props: {
    config: {
      type: Object as PropType<PipelinePageConfig>,
      required: true
    },
    modelValue: {
      type: Array,
      default: []
    },
    hidden: {
      type: Boolean,
      default: false
    },
    disable: {
      type: Boolean,
      default: false
    },
    root: {
      type: String,
      default: '/'
    }
  },
  components: {  
    AutoForm,
    RemoteFileSelectDialog,
    ConfirmDialog,
    draggable,
  },

  setup (props, ctx) {
    const splitterModel = ref(70);
    const $r = props.config.useStore();
    const currentIndexKey = `${props.config.storagePrefix}-currentIndex`;
    const currentIndex = ref<number | null>(Number(sessionStorage.getItem(currentIndexKey) || null));
    const template = ref<any | null>(null);
    const confirmed = ref<boolean>(false);
    const localFile = ref<string | null>(null);
    const selectedFiles = ref<any[]>([]);
    const fileDialog = ref(null);
    const fileInput = ref(null);
    const confirmDialogDelete = ref(null);
    const { app, 
            pipeline,
            execution,
            inProgress , 
            isSuccessful, 
            logText, 
            progressMessage, 
            isFailed } = storeToRefs($r);

    async function openProtocolFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener('load', async (ev) => {
        localFile.value = null;
        let data;
        try {
          data = JSON.parse(ev.target.result);
        } catch (e) {
          progressMessage.value = {message: `Could not parse protocol file ${file.name}: ${e.message}`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
          return;
        }
        if (!data || typeof data !== 'object' || !Array.isArray(data.pipeline) || !data.io || typeof data.io !== 'object') {
          progressMessage.value = {message: `${file.name} is not a protocol file (expected "io" and "pipeline")`, timeout: 20000, color : 'red', actions: [{icon: 'close'}]};
          return;
        }
        await $r.setProtocols(data);
        currentIndex.value = 0;
        // let the parent page re-cache pipeline/io so a later remount doesn't restore the old ones
        onChanged();
      });
      await reader.readAsText(file);
    }
   function clearContent(ev) {
        $r.clearProtocols();
        onChanged(ev);
    }

    function downloadFile(ev) {
      const protocols = pipeline.value.map((x) => ([x.name, x.value]));
      const output = {
        io : execution.value,
        pipeline: protocols
      }
      const outstr = JSON.stringify(output, null, 2);
      console.log(outstr);
      download("protocols.json",outstr);
    }

    function openFile(ev) {
        fileInput.value.$el.click();
    }
    function moveUp(idx) {
        if (idx === 0) return;
        const [ from, to ] = [ idx, idx - 1];
        const newarr = moveArrayElement(pipeline.value, from, to);
        pipeline.value = newarr;
        onChanged();
        currentIndex.value = currentIndex.value - 1;
    }
    function deleteModule(idx) {
        const new_pipeline = pipeline.value.filter((x,i) => i!==idx);
        pipeline.value = new_pipeline;
        currentIndex.value = Math.max(0,Math.min(pipeline.value.length - 1, currentIndex.value));
        onChanged();
    }
    function moveDown(idx) {
        if (idx === pipeline.value.length -1) return;
        const [ from, to ] = [ idx, idx + 1];
        
        const newarr = moveArrayElement(pipeline.value, from, to);
        pipeline.value = newarr;
        onChanged();
        currentIndex.value = currentIndex.value +1;
        
    }
    function onDeleteModule(ev) {
        confirmDialogDelete.value.openModal();
    }
    function onChanged(ev) {
        ctx.emit('changedParam', ev);
    }
    function onChangedDir(ev) {
        ctx.emit('changed-dir', ev);
    }
    watch(confirmed, (nv, ov) => {
        if(confirmed.value) {
            deleteModule(currentIndex.value);
        }
        confirmed.value = false;
    });
    watch(localFile, (nv, ov) => {
        if(!nv) return;
        openProtocolFile(nv[0])
    });
    function handleClone(elm) {
      const cloned = JSON.parse(JSON.stringify(elm));
      return cloned;
    }
    async function onPipelineChanged(ev) {
      if(ev.added) {
        const elm= ev.added.element;
        const data = await $r.getTemplate(elm.name);
        // the list may have changed during the await: find the dropped placeholder by identity
        const idx = pipeline.value.findIndex((x) => toRaw(x) === toRaw(elm));
        if (!data) {
          // template failed to load (getTemplate already reported it): drop the raw cloned element
          if (idx >= 0) pipeline.value.splice(idx, 1);
          return;
        }
        if (idx < 0) return;
        template.value = data;
        const protocol = $r.getDefaultValues(template.value.protocol);
        const options = $r.getDefaultValues(template.value.options);
        const newElm = { id: getUUID(), name: elm.name, value: { options, protocol }, template : data };
        pipeline.value[idx]=newElm;
        currentIndex.value = idx;
        onChanged();
      }
      if(ev.moved) {
        currentIndex.value = ev.moved.newIndex;
      }
    }
    async function onDoubleClick(name) {
        if (props.disable) return;
        const data = await $r.getTemplate(name);
        if (!data) return; // getTemplate already reported the error
        template.value = data;
        const protocol = $r.getDefaultValues(template.value.protocol);
        const options = $r.getDefaultValues(template.value.options);
        pipeline.value.push({ id: getUUID(), name, value: { options, protocol }, template : template.value });
        currentIndex.value = pipeline.value.length -1;
        onChanged();
    }
    watch(currentIndex, (nv, ov) => {
        sessionStorage.setItem(currentIndexKey,currentIndex.value);
    });
    // Keep the selection inside the list when it shrinks (Clear, Open, delete), otherwise
    // the details panel would index past the end.
    watch(() => pipeline.value.length, (len) => {
        if (currentIndex.value === null || currentIndex.value >= len) {
            currentIndex.value = Math.max(0, len - 1);
        }
    });
    async function showProtocol(idx) {
        currentIndex.value = idx;
    }
    onMounted(async () => {
    });
    return {
      splitterModel,
      app,
      pipeline,
      currentIndex,
      template,
      onDoubleClick,
      showProtocol,
      onChanged,
      clearContent,
      downloadFile,
      openFile,
      confirmed,
      localFile,
      selectedFiles,
      fileDialog,
      fileInput,
      moveUp,
      moveDown,
      deleteModule,
      onDeleteModule,
      confirmDialogDelete,
      onChangedDir,
      handleClone,
      onPipelineChanged,
    };
  }
});

</script>
<style>
.module-list {
  border-left: 1px solid lightgray;
  border-right: 1px solid lightgray;
}
</style>