<template>
  <div>
    <RemoteFileSelectDialog ref="fileDialog" :extensions="extensions" :root="rootDir" :multiple="multiple" :directory="directory"
                            @changed-dir="onChangedDir" @update:model-value="onPicked" />
    <q-input :disable="disable" clearable :model-value="text" :label="label" @update:model-value="onTyped">
      <template #append>
        <q-btn flat dense round :icon="directory ? 'folder_open' : 'attach_file'" :disable="disable" class="remote-file-input__browse"
               :aria-label="directory ? 'Browse server folders' : 'Browse server files'" @click="openDialog">
          <q-tooltip>{{ directory ? 'Choose a folder on the server' : multiple ? 'Choose files on the server' : 'Choose a file on the server' }}</q-tooltip>
        </q-btn>
      </template>
    </q-input>
  </div>
</template>

<script lang="ts">
// Text field for a server path with a button that opens the server file browser (RemoteFileSelectDialog).
// v-model: the path (multiple: comma-separated paths), null when cleared. changed-dir: each folder the browser shows.
import { defineComponent, ref, watch, type PropType } from 'vue';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';

export default defineComponent({
  name: 'RemoteFileInput',
  props: {
    modelValue: { type: String as PropType<string | null>, required: false, default: null },
    label: { type: String, default: 'File Name' },
    directory: { type: Boolean, default: false },
    multiple: { type: Boolean, default: false },
    disable: { type: Boolean, default: false },
    root: { type: String, default: '/' },
    extensions: { type: Array, default: null },
  },
  emits: ['update:modelValue', 'changed-dir'],
  components: { RemoteFileSelectDialog },
  setup(props, ctx) {
    const fileDialog = ref<InstanceType<typeof RemoteFileSelectDialog> | null>(null);
    const text = ref<string | null>(props.modelValue);
    const rootDir = ref<string>(props.root);

    watch(() => props.modelValue, (nv) => { text.value = nv; });
    watch(() => props.root, (nv) => { rootDir.value = nv; });

    function setText(v: string | null) {
      text.value = v;
      ctx.emit('update:modelValue', v);
    }
    function onTyped(v: string | number | null) {
      setText(v === null || v === undefined ? null : String(v));
    }
    function onPicked(entries: { path: string }[]) {
      const paths = (entries || []).map((e) => e?.path).filter((p): p is string => !!p);
      if (!paths.length) return;
      setText(props.multiple ? paths.join(',') : paths[0]);
    }
    // the browser opens at the (first) path of the field, selected
    function openDialog() {
      const first = (text.value || '').split(',')[0].trim();
      fileDialog.value?.openModal(first || null);
    }
    function onChangedDir(ev: string) {
      rootDir.value = ev;
      ctx.emit('changed-dir', ev);
    }
    return { fileDialog, text, rootDir, openDialog, onChangedDir, onTyped, onPicked };
  },
});
</script>
