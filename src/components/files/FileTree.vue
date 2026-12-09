<template>
  <div ref="rootEl" class="file-tree">
    <q-tree ref="treeEl" :nodes="nodes" node-key="key" label-key="label" dense no-transition
            selected-color="primary" :selected="currentDir" no-nodes-label="No folders"
            @update:selected="onSelect" @lazy-load="onLazyLoad" />
  </div>
</template>

<script lang="ts">
// Folder tree of the file browser (folders only, loaded lazily from the server as they are expanded). Clicking a
// folder emits 'navigate'; the current folder is highlighted and revealed (its ancestors expanded) when it changes.
import { defineComponent, nextTick, onMounted, PropType, ref, watch } from 'vue';
import type { QTree } from 'quasar';
import { serverFiles } from 'src/files/remote';
import { isHidden } from 'src/files/entries';
import { compareNames, pathChain } from 'src/files/paths';

interface TreeNode { key: string; label: string; icon: string; iconColor?: string; lazy?: boolean; disabled?: boolean; children?: TreeNode[]; selectable?: boolean }

const MAX_CHILDREN = 1000;

export default defineComponent({
  name: 'FileTree',
  props: {
    currentDir: { type: String as PropType<string | null>, default: null },
    showHidden: { type: Boolean, default: false },
  },
  emits: ['navigate'],
  setup(props, { emit }) {
    const rootEl = ref<HTMLElement | null>(null);
    const treeEl = ref<QTree | null>(null);
    const nodes = ref<TreeNode[]>([{ key: '/', label: '/', icon: 'dns', iconColor: 'primary', lazy: true }]);
    const loaded = new Set<string>();
    const waiting = new Map<string, (() => void)[]>();
    let revealToken = 0;

    async function folderNodes(path: string): Promise<TreeNode[]> {
      const entries = await serverFiles.list(path);
      const dirs = entries.filter((e) => e.is_dir && (props.showHidden || !isHidden(e.name)))
        .sort((a, b) => compareNames(a.name, b.name));
      const out: TreeNode[] = dirs.slice(0, MAX_CHILDREN).map((d) => ({ key: d.path, label: d.name, icon: 'folder', iconColor: 'amber-8', lazy: true }));
      if (dirs.length > MAX_CHILDREN) {
        out.push({ key: `${path}\u0000more`, label: `… ${dirs.length - MAX_CHILDREN} more folders`, icon: 'more_horiz', disabled: true, selectable: false });
      }
      return out;
    }
    async function onLazyLoad({ key, done }: { key: string; done: (children: TreeNode[]) => void }) {
      let children: TreeNode[] = [];
      try { children = await folderNodes(key); } catch (e) { children = []; }
      done(children);
      loaded.add(key);
      await nextTick();
      (waiting.get(key) || []).forEach((r) => r());
      waiting.delete(key);
    }
    function onSelect(key: string | null) {
      if (key && key !== props.currentDir && !key.includes('\u0000')) emit('navigate', key);
    }
    // expand one node and wait until its children are there
    function expand(key: string): Promise<void> {
      const tree = treeEl.value;
      if (!tree || !tree.getNodeByKey(key)) return Promise.resolve();
      if (loaded.has(key)) {
        tree.setExpanded(key, true);
        return nextTick();
      }
      return new Promise<void>((resolve) => {
        const list = waiting.get(key) || [];
        list.push(resolve);
        waiting.set(key, list);
        tree.setExpanded(key, true);
        // a load already running (or a node that cannot load) must not block the reveal for ever
        setTimeout(resolve, 8000);
      });
    }
    async function reveal(dir: string | null) {
      if (!dir) return;
      const token = ++revealToken;
      const chain = pathChain('/', dir) || [];
      for (const key of chain) {
        if (token !== revealToken) return;
        if (!treeEl.value?.getNodeByKey(key)) break;
        await expand(key);
      }
      await nextTick();
      if (token !== revealToken) return;
      const sel = rootEl.value?.querySelector('.q-tree__node--selected') as HTMLElement | null;
      sel?.scrollIntoView({ block: 'nearest' });
    }
    watch(() => props.currentDir, (d) => { reveal(d); });
    onMounted(() => { reveal(props.currentDir); });
    // hidden folders shown or not: reload the tree
    watch(() => props.showHidden, () => {
      loaded.clear();
      nodes.value = [{ key: '/', label: '/', icon: 'dns', iconColor: 'primary', lazy: true }];
      nextTick(() => reveal(props.currentDir));
    });
    return { rootEl, treeEl, nodes, onLazyLoad, onSelect };
  },
});
</script>

<style scoped>
.file-tree :deep(.q-tree__node-header) {
  padding: 2px 4px;
  margin-top: 0;
}
.file-tree :deep(.q-tree__node-header-content) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.file-tree :deep(.q-tree__node--selected) {
  background: rgba(25, 118, 210, 0.12);
}
</style>
