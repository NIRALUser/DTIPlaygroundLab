<template>
  <q-page class="q-pa-md">
    <div class="text-h6 q-mb-sm">QC results</div>
    <div class="row items-end q-gutter-sm q-mb-md">
      <div class="col">
        <RemoteFileInput v-model="draft" directory label="Output folder (dmriprep run or dataset folder, dmrifiberprofile run, qc-registration / qc-profiles output)" />
      </div>
      <RecentFolders kind="qc" @select="(p) => { draft = p; apply(); }" />
      <q-btn color="primary" icon="search" label="Open" :disable="!draft" @click="apply" />
    </div>
    <QcResultsPanel :output-dir="dir" @discovered="onDiscovered" />
  </q-page>
</template>

<script lang="ts">
import { defineComponent, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import QcResultsPanel from 'src/components/qc/QcResultsPanel.vue';
import RecentFolders from 'src/components/qc/RecentFolders.vue';
import { useRecentStore } from 'src/stores/recent';
import { QcDiscovery } from 'src/qc/types';

// QC results viewer page: the folder is kept in the route query (?dir=) so that the page can be linked and reloaded.
export default defineComponent({
  name: 'QcResults',
  components: { RemoteFileInput, QcResultsPanel, RecentFolders },
  setup() {
    const route = useRoute();
    const router = useRouter();
    const queryDir = () => (typeof route.query.dir === 'string' ? route.query.dir : '');
    const dir = ref(queryDir());
    const draft = ref<string | null>(dir.value || null);

    function apply() {
      const d = (draft.value || '').trim();
      if (!d) return;
      if (d !== queryDir()) router.replace({ query: { ...route.query, dir: d } });
      dir.value = d;
    }
    // a folder picked in the dialog (or pasted) is opened at once; typing is applied with the Open button
    watch(draft, (nv, ov) => {
      if (nv && Math.abs(nv.length - (ov || '').length) > 1) apply();
    });
    watch(() => route.query.dir, () => {
      const d = queryDir();
      if (d !== dir.value) { dir.value = d; draft.value = d || null; }
    });
    // folders that exist go to the recent folders
    const recent = useRecentStore();
    function onDiscovered(d: QcDiscovery) {
      if (d.rootExists) recent.add('qc', d.root);
    }
    return { dir, draft, apply, onDiscovered };
  },
});
</script>
