<template>
  <div class="q-pa-md">
    <PromptDialog ref="promptDialog" v-model="newname" @submit="onRename"/>
    <ConfirmDialog ref="confirmDialogDelete" v-model="confirmed"/>
    <RemoteFileSelectDialog ref="fileDialog" multiple :root="root" v-model="selectedFiles" v-on:changed-dir="onChangedDir"/>
    <div class="row">
        <div><q-btn  :disable="disable" color="primary" flat icon="content_paste" @click="newTree">Clear HBuild</q-btn ><q-tooltip>Clear current tree</q-tooltip></div>
        <div><q-btn  :disable="disable" color="primary" flat icon="folder_open" @click="loadTree">Open HBuild</q-btn ><q-tooltip>Open hbuild file in json format</q-tooltip></div>
        <div><q-btn  color="primary" flat icon="download"  @click="saveTree">Save HBuild</q-btn ><q-tooltip>Save tree to file in json format)</q-tooltip></div>
        <q-input ref="fileInput" style="display:none" v-model="localFile" type="file" label="Standard" ></q-input>
        
    </div>
    <q-separator/>
    <div class="row">
      <div class="noselect row col-12">
          <div class="q-pa-md col-sm-6 col-xs-12 tree">
            <div class="row">
                <div class="q-pa-auto bg-primary text-h6 text-center text-white col-12">
                  Atlas Tree
                </div>
                <div class="col-12">
                      <q-tree
                        :nodes="nodes.val"
                        node-key="id"
                        v-model:selected="selectedNode"
                        ref="dataQTree">
                        <template v-slot:default-header="prop">
                            <div class="row">
                              <div>
                                {{prop.node.label}}
                              </div>
                              <div v-if="prop.node.children.length < 1">
                                <q-tooltip>
                                  Add Files
                                </q-tooltip>
                                <q-icon class="hover" v-if="!disable" color="primary" name="folder" @click="onAddFiles(prop.node)"></q-icon>
                              </div>
                              <div v-if="prop.node.files.length < 1">
                                <q-tooltip>
                                  Add Child Node
                                </q-tooltip>
                                <q-icon class="hover"  v-if="!disable" color="primary" name="add" @click="onAddNode(prop.node)"></q-icon>
                              </div>
                              <div>
                                <q-tooltip>
                                  Rename Node
                                </q-tooltip>
                                <q-icon class="hover"  v-if="!disable" color="warning" name="edit" @click="onEditNode(prop.node)"></q-icon>
                              </div>
                              <div>
                                <q-tooltip>
                                  Remove Node
                                </q-tooltip>
                                <q-icon class="hover"  v-if="prop.node.parent_id && !disable" color="red" name="delete" @click="onDeleteNode(prop.node)"></q-icon>
                              </div>
                              <div>
                                <q-chip class="q-mt-none" text-color="white" :color="prop.node.files.length > 0 ? 'primary':'red'" dense v-if="prop.node.children.length === 0">{{prop.node.files.length}}</q-chip>
                              </div>
                            </div>
                        </template>
                      </q-tree>
                </div>
            </div>
          </div>
          <div class="q-pa-md col-sm-6 col-xs-12">
            <HBuildFiles :disable="disable" :hidden="hidden" v-model="currentNode" v-on:file-removed="removeFileFromNode"/>
          </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">

import { defineComponent, onMounted, watch, ref, reactive, computed } from 'vue';
import lodash from 'lodash';
import { download, getUUID } from 'src/utils';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';
import PromptDialog from 'src/components/PromptDialog.vue';
import ConfirmDialog from 'src/components/ConfirmDialog.vue';
import { flattenQtree, hbuildFromQtree, qtreeFromHbuild, isUniqueLabel, isUniqueNode } from '../convert';
import HBuildFiles from './HBuildFiles.vue';
import { useQuasar, type QInput, type QTree } from 'quasar';

export default defineComponent({
  props: {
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
    RemoteFileSelectDialog,
    PromptDialog,
    ConfirmDialog,
    HBuildFiles
  },

  setup (props, ctx) {
    const selectedNode = ref<any>(null);
    const selectedFiles = ref<any[]>([]);
    const localFile = ref<any>(null);
    const newname = ref<string>('');
    const confirmed = ref<boolean>(false);
    const nodes = reactive<{ val: any[] }>({val:[{
                                      id: 'root',
                                      parent_id: null,
                                      label: 'FinalAtlas',
                                      files: [],
                                      is_root: true,
                                      children: []
                                  }]});
    const currentNode = ref<any>(null);
    const fileDialog = ref<InstanceType<typeof RemoteFileSelectDialog> | null>(null);
    const promptDialog = ref<InstanceType<typeof PromptDialog> | null>(null);
    const confirmDialogDelete = ref<InstanceType<typeof ConfirmDialog> | null>(null);
    const dataQTree = ref<QTree | null>(null);
    const fileInput = ref<QInput | null>(null);
    const model_computed = computed(()=> props.modelValue);
    const $q = useQuasar();

    function onDev() {
    }
    async function openTreeFile(file: File) {
      if (!file) return;
      const reader = new FileReader();
      reader.addEventListener('load', (ev) => {
        const hbuild = JSON.parse(String(ev.target?.result));
        nodes.val[0] = qtreeFromHbuild(hbuild);
        localFile.value = null;
        currentNode.value = nodes.val[0];
        dataQTree.value?.expandAll();
        $q.notify({message: 'Input (h-hbuild) parameter file loaded', timeout: 1000, color : 'green'});
      });
      await reader.readAsText(file);
    }
    function onAddFiles(node: any) {
      currentNode.value = node;
      fileDialog.value?.openModal();
    }
    function onAddNode(node: any) {
      const newId = `${node.id}.child${getUUID().slice(0,8)}`;
      const newLabel = `Subject-${getUUID().slice(0,8)}`;
      const newNode = {
          id: newId,
          parent_id : `${node.id}`,
          label: newLabel,
          files: [],
          children: [],
          expanded: true,
      };
      if (isUniqueNode(nodes.val[0], newNode)) {
        node.children.push(newNode)    
        node.expanded = true;    
      } 
    }
    // nodes the pending rename / delete dialogs act on
    let renameTarget: any = null;
    let deleteTarget: any = null;
    function onEditNode(node: any) {
      currentNode.value = node;
      renameTarget = node;
      promptDialog.value?.openModal(node.label);
    }
    function onDeleteNode(node: any) {
      deleteTarget = node;
      confirmed.value = false;
      confirmDialogDelete.value?.openModal();
    }
    watch(model_computed, (nv) => {
      nodes.val = nv;
      if (nv.length > 0) {
        nodes.val[0] = nv[0];
      } else {
        newTree();
      }
    });
    watch(confirmed, (nv) => {
      if(nv) {
        deleteNode(deleteTarget || currentNode.value);
        deleteTarget = null;
      }
    });
    function deleteNode(node: any) {
      if (!node || !node.parent_id) return;
      const parent_node = dataQTree.value?.getNodeByKey(node.parent_id);
      if (!parent_node) return;
      // clear the selection if the deleted subtree contains the current node
      const current = currentNode.value;
      if (current && flattenQtree(node).some((x: any) => x.id === current.id)) {
        currentNode.value = null;
      }
      parent_node.children = parent_node.children.filter((x: any) => x.id !== node.id)
    }
    function newTree() {
      nodes.val[0] =    {
                      id: 'root',
                      parent_id: null,
                      label: 'FinalAtlas',
                      files: [],
                      is_root: true,
                      children: []
                    };
      currentNode.value = nodes.val[0];
    }
    function loadTree() {
      fileInput.value?.$el.click();
    }
    function saveTree() {
      const tree = hbuildFromQtree(nodes.val[0]);
      const hbuild = JSON.stringify(tree, null, 2);
      download("h-build.json",hbuild);
    }
    function removeFileFromNode(ev: { id: string, file: string }) {
      const { id, file } = ev;
      const node = dataQTree.value?.getNodeByKey(id);
      if (!node) return;
      node.files = node.files.filter((x: string) => x !== file );
    }
    function onChangedDir(ev: string) {
      ctx.emit('changed-dir', ev);
    }
    watch(nodes, () => {
      ctx.emit('update:modelValue', nodes.val);
      ctx.emit('changed-param', nodes.val);
    });
    watch(localFile, (nv) => {
      if (!localFile.value) return;
      openTreeFile(nv[0]);
    });
    // PromptDialog emits 'submit' on every OK, so the same name entered twice is handled too.
    function onRename(nv: string | null | undefined) {
      const node = renameTarget || currentNode.value;
      renameTarget = null;
      if (!node || nv == null) return;
      if (nv === node.label) return; // unchanged: nothing to do
      if (String(nv).trim() === '') {
        $q.notify({
          message : 'Label cannot be empty',
          color: 'red'
        })
        return;
      }
      if (isUniqueLabel(nodes.val[0],nv)) {
        node.label = nv;
        $q.notify({
          message : 'Name changed',
          color: 'green'
        })
      } else {
        $q.notify({
          message : 'Not unique label',
          color: 'red'
        })
      }
    }
    watch(selectedFiles, (nv) => {
      if (!currentNode.value) return;
      if (currentNode.value.files == null) currentNode.value.files = [];
      currentNode.value.files.push(...nv.map((x: any) => x.path));
      currentNode.value.files = lodash.uniq(currentNode.value.files);
    });
    watch(selectedNode, (nv, ov) => {
      if (!nv) selectedNode.value = ov;
      currentNode.value = dataQTree.value?.getNodeByKey(selectedNode.value);
    });
    onMounted(async () => {
      if (props.modelValue.length > 0) {
        nodes.val[0] = props.modelValue[0];
      } else {
        newTree();
      }
      dataQTree.value?.expandAll();
      currentNode.value = nodes.val[0];
    });
    return {
      nodes,
      selectedNode,
      currentNode,
      selectedFiles,
      newname,
      confirmed,
      onDev,
      openTreeFile,
      loadTree,
      saveTree,
      newTree,
      fileDialog,
      dataQTree,
      promptDialog,
      confirmDialogDelete,
      onEditNode,
      onRename,
      onDeleteNode,
      onAddNode,
      onAddFiles,
      fileInput,
      localFile,
      removeFileFromNode,
      onChangedDir,
    };
  }
});

</script>
<style>

.hover {
  color: #0000;
  background: 
    linear-gradient(90deg,#1095c1 50%,#000 0) 
    var(--_p,100%)/200% no-repeat;
  -webkit-background-clip: text;
          background-clip: text;
/*  transition: .1s;*/
}
.hover:hover {
  --_p: 0%;
}

.selected {
  
  opacity: 0.5;
}

</style>