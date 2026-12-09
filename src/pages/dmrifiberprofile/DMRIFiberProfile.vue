<template>
  <PipelinePage :config="config">
    <template #settings-extra="{ root, disable, onChanged, onChangedDir }">
      <RemoteFileSelectDialog ref="batchDialog" directory :root="root"
                              v-on:changed-dir="onChangedDir"
                              @update:modelValue="(files: any[]) => onBatchFolderSelected(files, onChanged)"/>
      <q-item dense>
        <q-item-section>
          <div>
            <q-btn flat dense no-caps color="primary" icon="playlist_add"
                   :disable="disable || checking" :loading="checking"
                   label="Datasheet from dmriprep batch…"
                   @click="openBatchDialog"/>
            <q-tooltip>Select the output folder of a dmriprep batch to use its batch/{{ datasheetName }} as the input datasheet</q-tooltip>
          </div>
        </q-item-section>
      </q-item>
    </template>
  </PipelinePage>
</template>

<script lang='ts'>
import { defineComponent, ref } from 'vue';
import { useQuasar } from 'quasar';
import PipelinePage from 'src/pipeline/PipelinePage.vue';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';
import { useDMRIFiberProfile } from 'src/stores/dmrifiberprofile';
import { dmrifiberprofilePageConfig, BATCH_DATASHEET } from './config';
import { findBatchDatasheet, batchReportCommand } from './batchDatasheet';

export default defineComponent({
  components: { PipelinePage, RemoteFileSelectDialog },
  setup() {
    const $q = useQuasar();
    const $r = useDMRIFiberProfile();
    const batchDialog = ref<any>(null);
    const checking = ref(false);

    function openBatchDialog() {
      batchDialog.value?.openModal();
    }

    async function onBatchFolderSelected(files: any[], onChanged: () => void) {
      const folder = Array.isArray(files) && files.length > 0 ? files[0]?.path : null;
      if (!folder) return;
      checking.value = true;
      try {
        const path = await findBatchDatasheet(folder);
        if (!path) {
          $q.notify({
            message: `No batch/${BATCH_DATASHEET} in ${folder}. It is written by "${batchReportCommand(folder)}".`,
            timeout: 20000, color: 'orange', actions: [{ icon: 'close' }],
          });
          return;
        }
        if (!$r.execution) $r.execution = {};
        $r.execution.input_datasheet = path;
        onChanged();
        $q.notify({ message: `Input datasheet set to ${path}`, timeout: 2000, color: 'green' });
      } finally {
        checking.value = false;
      }
    }

    return {
      config: dmrifiberprofilePageConfig,
      datasheetName: BATCH_DATASHEET,
      batchDialog,
      checking,
      openBatchDialog,
      onBatchFolderSelected,
    };
  }
});
</script>
