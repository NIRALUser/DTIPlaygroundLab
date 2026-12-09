<template>
  <div class="qc-gallery">
    <div v-if="loading" class="row items-center q-gutter-sm text-grey-8"><q-spinner size="20px" /><span>Listing {{ currentDir }} ...</span></div>
    <div v-else-if="error" class="text-negative">{{ error }}</div>
    <template v-else>
      <div v-if="dir" class="row items-center q-gutter-sm q-mb-sm">
        <q-btn v-if="currentDir !== dir" dense flat icon="arrow_upward" label="Up" @click="open(parentOf(currentDir))" />
        <div class="text-caption text-grey-8 ellipsis">{{ currentDir }}</div>
        <q-btn v-for="d in subdirs" :key="d.path" dense outline size="sm" icon="folder" :label="d.name" @click="open(d.path)" />
        <q-space />
        <q-input v-if="images.length > 12" dense outlined clearable v-model="search" placeholder="Filter by name" style="min-width: 200px" />
      </div>
      <div v-if="!images.length" class="text-grey-8">
        No images here.
        <span v-if="others.length">{{ others.length }} other file(s): {{ others.slice(0, 8).map((f) => f.name).join(', ') }}<span v-if="others.length > 8">, ...</span>
          <span v-if="others.some((f) => /\.nii(\.gz)?$|\.nrrd$/.test(f.name))"> (volumes: open them in the viewer)</span></span>
      </div>
      <div class="row q-col-gutter-sm">
        <div v-for="(img, i) in visible" :key="img.path" :class="single ? 'col-12' : 'col-6 col-sm-4 col-md-3'">
          <q-card flat bordered class="cursor-pointer" @click="show(i)">
            <img :src="img.url" :alt="img.name" loading="lazy" :class="single ? 'qc-img-single' : 'qc-thumb'" />
            <div class="text-caption q-px-xs ellipsis" :title="img.name">{{ img.name }}</div>
          </q-card>
        </div>
      </div>
      <div v-if="filtered.length > visible.length" class="q-mt-sm">
        <q-btn dense flat color="primary" :label="`Show more (${filtered.length - visible.length} more)`" @click="limit += 24" />
      </div>
    </template>

    <q-dialog v-model="dialog" maximized>
      <q-card class="column no-wrap">
        <q-bar>
          <div class="ellipsis">{{ current?.name }}</div>
          <q-space />
          <div class="text-caption q-mr-sm">{{ index + 1 }} / {{ filtered.length }}</div>
          <q-btn dense flat icon="chevron_left" :disable="index <= 0" @click="index -= 1" />
          <q-btn dense flat icon="chevron_right" :disable="index >= filtered.length - 1" @click="index += 1" />
          <q-btn dense flat icon="open_in_new" type="a" :href="current?.url" target="_blank" />
          <q-btn dense flat icon="close" v-close-popup />
        </q-bar>
        <div class="col flex flex-center q-pa-sm" style="overflow: auto" tabindex="0" @keydown.left="index > 0 && (index -= 1)"
             @keydown.right="index < filtered.length - 1 && (index += 1)">
          <img v-if="current" :src="current.url" :alt="current.name" style="max-width: 100%; max-height: 100%; object-fit: contain" />
        </div>
      </q-card>
    </q-dialog>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, computed, onMounted, watch } from 'vue';
import { listDir, fileUrl, DirEntry } from 'src/api/files';

interface Img { name: string; path: string; url: string }
const IMAGE = /\.(png|jpe?g|gif|svg)$/i;

// Images of a folder (listed when shown; subfolders can be opened) or a given list of files; click to enlarge.
export default defineComponent({
  name: 'ImageGallery',
  props: {
    dir: { type: String, default: '' },
    files: { type: Array as PropType<string[]>, default: () => [] },
  },
  setup(props) {
    const loading = ref(false);
    const error = ref('');
    const currentDir = ref(props.dir);
    const images = ref<Img[]>([]);
    const subdirs = ref<DirEntry[]>([]);
    const others = ref<DirEntry[]>([]);
    const search = ref('');
    const limit = ref(24);
    const dialog = ref(false);
    const index = ref(0);
    const single = computed(() => !props.dir && props.files.length === 1);

    const toImages = (paths: string[]) => Promise.all(paths.map(async (p) => ({ name: p.split('/').pop() || p, path: p, url: await fileUrl(p) })));
    async function open(path: string) {
      loading.value = true;
      error.value = '';
      currentDir.value = path;
      limit.value = 24;
      try {
        const entries = (await listDir(path)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        subdirs.value = entries.filter((e) => e.is_dir);
        others.value = entries.filter((e) => !e.is_dir && !IMAGE.test(e.name));
        images.value = await toImages(entries.filter((e) => !e.is_dir && IMAGE.test(e.name)).map((e) => e.path));
      } catch (e) {
        error.value = `The folder ${path} could not be listed (missing or not readable).`;
        images.value = [];
      } finally {
        loading.value = false;
      }
    }
    async function load() {
      if (props.dir) await open(props.dir);
      else images.value = await toImages(props.files);
    }
    onMounted(load);
    watch(() => `${props.dir}|${props.files.join(',')}`, load);

    const filtered = computed(() => {
      const s = (search.value || '').toLowerCase();
      return s ? images.value.filter((i) => i.name.toLowerCase().includes(s)) : images.value;
    });
    const visible = computed(() => filtered.value.slice(0, limit.value));
    const current = computed(() => filtered.value[index.value]);
    function show(i: number) { index.value = i; dialog.value = true; }
    const parentOf = (p: string) => p.replace(/\/[^/]+\/?$/, '') || '/';
    return { loading, error, currentDir, images, subdirs, others, search, limit, dialog, index, single, filtered, visible,
      current, show, open, parentOf };
  },
});
</script>

<style scoped>
.qc-thumb { width: 100%; height: 160px; object-fit: contain; background: #f9f9f9; display: block; }
.qc-img-single { width: 100%; max-height: 520px; object-fit: contain; display: block; }
</style>
