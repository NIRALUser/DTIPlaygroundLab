<template>
  <div class="file-side column no-wrap">
    <q-list dense class="file-side__list">
      <q-item-label header class="file-side__header">Places</q-item-label>
      <q-item v-for="p in places" :key="'place:' + p.path" clickable dense :active="p.path === currentDir" active-class="file-side__active"
              class="file-side__place" :data-place="p.path" @click="$emit('navigate', p.path)">
        <q-item-section avatar class="file-side__avatar"><q-icon :name="p.icon" size="20px" color="primary" /></q-item-section>
        <q-item-section class="ellipsis" :title="p.path">{{ p.label }}</q-item-section>
      </q-item>

      <q-item-label header class="file-side__header row items-center no-wrap">
        <span class="col">Favorites</span>
      </q-item-label>
      <div v-if="!favorites.items.length" class="text-caption text-grey-7 q-px-md q-pb-sm">
        Use <q-icon name="star_outline" /> to add the current folder or a file.
      </div>
      <q-item v-for="f in favorites.items" :key="'fav:' + f.path" clickable dense class="file-side__fav" :data-path="f.path"
              :active="f.path === currentDir" active-class="file-side__active" @click="openFavorite(f)">
        <q-item-section avatar class="file-side__avatar">
          <q-icon :name="f.is_dir ? 'folder' : 'description'" :color="f.is_dir ? 'amber-8' : 'grey-6'" size="20px" />
        </q-item-section>
        <q-item-section class="ellipsis" :title="f.path">{{ f.name }}</q-item-section>
        <q-item-section side>
          <q-btn flat dense round size="xs" icon="close" class="file-side__remove" :aria-label="`Remove ${f.name} from favorites`"
                 @click.stop="favorites.remove(f.path)" />
        </q-item-section>
      </q-item>

      <template v-if="recentFolders.length">
        <q-item-label header class="file-side__header">Recent folders</q-item-label>
        <q-item v-for="r in recentFolders" :key="'recent:' + r" clickable dense class="file-side__recent" :data-path="r"
                :active="r === currentDir" active-class="file-side__active" @click="$emit('navigate', r)">
          <q-item-section avatar class="file-side__avatar"><q-icon name="history" size="20px" color="grey-7" /></q-item-section>
          <q-item-section class="ellipsis" :title="r">{{ baseName(r) }}</q-item-section>
          <q-item-section side>
            <q-btn flat dense round size="xs" icon="close" class="file-side__remove" :aria-label="`Remove ${r} from recent folders`"
                   @click.stop="recent.remove(RECENT_KIND, r)" />
          </q-item-section>
        </q-item>
      </template>

      <q-item-label header class="file-side__header">Folders</q-item-label>
    </q-list>
    <FileTree class="q-px-xs q-pb-sm" :current-dir="currentDir" :show-hidden="showHidden" @navigate="(p: string) => $emit('navigate', p)" />
  </div>
</template>

<script lang="ts">
// Side panel of the file browser: places (computer root, home, the start folder, lab folders of src/config/places.ts
// that the server can list), favorites, recent folders and the folder tree.
import { computed, defineComponent, onMounted, PropType, reactive, watch } from 'vue';
import FileTree from './FileTree.vue';
import { useBackendInfo } from 'src/stores/backend';
import { useRecentStore, RECENT_FILES_KIND as RECENT_KIND } from 'src/stores/recent';
import { useFavoritesStore } from 'src/stores/favorites';
import { LAB_PLACES } from 'src/config/places';
import { baseName, normalizePath } from 'src/files/paths';
import { serverFiles } from 'src/files/remote';
import type { Favorite } from 'src/files/favorites';

interface Place { label: string; path: string; icon: string }

export default defineComponent({
  name: 'FileSidePanel',
  components: { FileTree },
  props: {
    currentDir: { type: String as PropType<string | null>, default: null },
    root: { type: String, default: '/' },
    showHidden: { type: Boolean, default: false },
  },
  emits: ['navigate', 'open-file'],
  setup(props, { emit }) {
    const backend = useBackendInfo();
    const recent = useRecentStore();
    const favorites = useFavoritesStore();
    // listable or not, per path (undefined: not checked yet)
    const listable = reactive<Record<string, boolean>>({});

    function check(path: string) {
      if (path in listable) return;
      listable[path] = false;
      serverFiles.isFolder(path).then((ok) => { listable[path] = ok; });
    }
    const candidates = computed<Place[]>(() => {
      const out: Place[] = [{ label: 'Computer', path: '/', icon: 'dns' }];
      if (backend.homeDir) out.push({ label: 'Home', path: normalizePath(backend.homeDir), icon: 'home' });
      const root = props.root ? normalizePath(props.root) : '/';
      if (root !== '/') out.push({ label: `Start: ${baseName(root)}`, path: root, icon: 'flag' });
      for (const p of LAB_PLACES) out.push({ label: p.label, path: normalizePath(p.path), icon: p.icon || 'folder_special' });
      const seen = new Set<string>();
      return out.filter((p) => !seen.has(p.path) && seen.add(p.path));
    });
    watch(candidates, (list) => list.forEach((p) => { if (p.path !== '/') check(p.path); }), { immediate: true });
    const places = computed(() => candidates.value.filter((p) => p.path === '/' || listable[p.path] === true));
    const recentFolders = computed(() => recent.get(RECENT_KIND));

    function openFavorite(f: Favorite) {
      if (f.is_dir) emit('navigate', f.path); else emit('open-file', f.path);
    }
    onMounted(() => {
      backend.load();
      recent.reload();
      favorites.reload();
    });
    return { places, favorites, recent, recentFolders, openFavorite, baseName, RECENT_KIND };
  },
});
</script>

<style scoped>
.file-side {
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
}
.file-side__header {
  padding: 10px 16px 4px;
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.file-side__avatar {
  min-width: 32px;
}
.file-side__active {
  color: var(--q-primary);
  background: rgba(25, 118, 210, 0.1);
}
.file-side__remove {
  visibility: hidden;
}
.q-item:hover .file-side__remove {
  visibility: visible;
}
</style>
