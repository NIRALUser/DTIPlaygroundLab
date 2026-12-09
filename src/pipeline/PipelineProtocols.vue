<template>
      <div>
        <ConfirmDialog ref="confirmDialogDelete" v-model="confirmed"/>
        <RemoteFileSelectDialog :root="root" v-on:changed-dir="onChangedDir" ref="fileDialog" v-model="selectedFiles"/>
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
                                 <VueDraggable
                                   v-model="app.modules.system"
                                   :group="{name: 'modules', pull: 'clone', put:false}"
                                   :clone="handleClone"
                                   >
                                       <q-item v-for="m in app.modules.system"
                                               :key="m._id ?? m.name"
                                               dense 
                                               clickable 
                                               :disable="disable"
                                               class="q-pa-auto col-12 text-bold text-primary" 
                                               @dblclick="onDoubleClick(m.name)">
                                          <q-item-section>
                                              <q-item-label>{{ m.name }}</q-item-label>
                                              <q-tooltip>Double Click or Drag to Add this module</q-tooltip>
                                          </q-item-section>
                                       </q-item>
                                  </VueDraggable>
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
                                  <VueDraggable
                                   v-model="app.modules.user"
                                   :group="{name: 'modules', pull: 'clone', put:false}"
                                   >
                                       <q-item v-for="m in app.modules.user"
                                               :key="m._id ?? m.name"
                                               dense 
                                               clickable 
                                               :disable="disable"
                                               class="q-pa-auto col-12 text-bold text-primary" 
                                               @dblclick="onDoubleClick(m.name)">
                                          <q-item-section>
                                              <q-item-label>{{ m.name }}</q-item-label>
                                              <q-tooltip>Double Click to Add this module</q-tooltip>
                                          </q-item-section>
                                       </q-item>
                                  </VueDraggable>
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
                                 <VueDraggable
                                   v-model="pipeline"
                                   :group="{name: 'modules'}"
                                   @add="onPipelineAdded"
                                   @update="onPipelineMoved"
                                  >
                                       <q-item v-for="(m, i) in pipeline"
                                               dense 
                                               clickable 
                                               :class="{ 'q-pa-auto col-12 text-bold': true, 'bg-primary text-white' :currentIndex === i }" 
                                               @click="showProtocol(i)"
                                               :key="`${i}-${m.id}`">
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
                                               <q-item-section @click.stop="onDeleteModule()" side>
                                                <q-icon color="red" name="delete_outline" />
                                               </q-item-section>
                                           </template>
                                       </q-item>
                                 </VueDraggable>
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

import { defineComponent, onMounted, watch, ref, toRaw, PropType } from 'vue';
import { storeToRefs } from 'pinia';
import { download, getUUID, moveArrayElement } from 'src/utils';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';
import ConfirmDialog from 'src/components/ConfirmDialog.vue';
import AutoForm from 'src/components/AutoForm.vue';
import type { PipelinePageConfig } from './types';
import { VueDraggable } from 'vue-draggable-plus';
import type { QInput } from 'quasar';

export default defineComponent({
  props: {
    config: {
      type: Object as PropType<PipelinePageConfig>,
      required: true
    },
    modelValue: {
      type: Array,
      default: () => []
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
    VueDraggable,
  },

  setup (props, ctx) {
    const splitterModel = ref(70);
    const $r = props.config.useStore();
    const currentIndexKey = `${props.config.storagePrefix}-currentIndex`;
    const currentIndex = ref<number>(Number(sessionStorage.getItem(currentIndexKey) || null));
    const template = ref<any | null>(null);
    const confirmed = ref<boolean>(false);
    const localFile = ref<FileList | null>(null);
    const selectedFiles = ref<any[]>([]);
    const fileDialog = ref<InstanceType<typeof RemoteFileSelectDialog> | null>(null);
    const fileInput = ref<QInput | null>(null);
    const confirmDialogDelete = ref<InstanceType<typeof ConfirmDialog> | null>(null);
    const { app, 
            pipeline,
            execution,
            progressMessage } = storeToRefs($r);

    async function openProtocolFile(file: File) {
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener('load', async (ev) => {
        localFile.value = null;
        let data;
        try {
          data = JSON.parse(String(ev.target?.result));
        } catch (e: any) {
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
   function clearContent(ev: Event) {
        $r.clearProtocols();
        onChanged(ev);
    }

    function downloadFile() {
      const protocols = pipeline.value.map((x) => ([x.name, x.value]));
      const output = {
        io : execution.value,
        pipeline: protocols
      }
      const outstr = JSON.stringify(output, null, 2);
      console.log(outstr);
      download("protocols.json",outstr);
    }

    function openFile() {
        fileInput.value?.$el.click();
    }
    function moveUp(idx: number) {
        if (idx === 0) return;
        const [ from, to ] = [ idx, idx - 1];
        const newarr = moveArrayElement(pipeline.value, from, to);
        pipeline.value = newarr;
        onChanged();
        currentIndex.value = currentIndex.value - 1;
    }
    function deleteModule(idx: number) {
        const new_pipeline = pipeline.value.filter((x,i) => i!==idx);
        pipeline.value = new_pipeline;
        currentIndex.value = Math.max(0,Math.min(pipeline.value.length - 1, currentIndex.value));
        onChanged();
    }
    function moveDown(idx: number) {
        if (idx === pipeline.value.length -1) return;
        const [ from, to ] = [ idx, idx + 1];
        
        const newarr = moveArrayElement(pipeline.value, from, to);
        pipeline.value = newarr;
        onChanged();
        currentIndex.value = currentIndex.value +1;
        
    }
    function onDeleteModule() {
        confirmDialogDelete.value?.openModal();
    }
    function onChanged(ev?: unknown) {
        ctx.emit('changedParam', ev);
    }
    function onChangedDir(ev: string) {
        ctx.emit('changed-dir', ev);
    }
    watch(confirmed, () => {
        if(confirmed.value) {
            deleteModule(currentIndex.value);
        }
        confirmed.value = false;
    });
    watch(localFile, (nv) => {
        if(!nv) return;
        openProtocolFile(nv[0])
    });
    function handleClone(elm: any) {
      const cloned = JSON.parse(JSON.stringify(elm));
      return cloned;
    }
    // Module dropped into the pipeline (cloned from the module lists): `clonedData` is the element
    // vue-draggable-plus inserted into `pipeline`; replace it by a module with default values.
    async function onPipelineAdded(ev: any) {
      const elm = ev.clonedData;
      if (!elm) return;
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
    // Module reordered within the pipeline by drag and drop: keep it selected.
    function onPipelineMoved(ev: any) {
      currentIndex.value = ev.newDraggableIndex ?? ev.newIndex;
    }
    async function onDoubleClick(name: string) {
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
    watch(currentIndex, () => {
        sessionStorage.setItem(currentIndexKey, String(currentIndex.value));
    });
    // Keep the selection inside the list when it shrinks (Clear, Open, delete), otherwise
    // the details panel would index past the end.
    watch(() => pipeline.value.length, (len) => {
        if (currentIndex.value >= len) {
            currentIndex.value = Math.max(0, len - 1);
        }
    });
    async function showProtocol(idx: number) {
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
      onPipelineAdded,
      onPipelineMoved,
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