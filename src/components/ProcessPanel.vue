<template>
  <div class="process-panel">
    <q-table
      dense
      flat
      bordered
      title="Running processes"
      :rows="processes"
      :columns="columns"
      row-key="pid"
      :loading="loading"
      :pagination="{ rowsPerPage: 0 }"
      hide-pagination
      no-data-label="No process started by the server is running"
    >
      <template v-slot:top-right>
        <q-toggle v-model="autoRefresh" dense label="Auto refresh" class="q-mr-md">
          <q-tooltip>Refresh every {{ refreshSeconds }} s</q-tooltip>
        </q-toggle>
        <q-btn dense flat color="primary" icon="refresh" label="Refresh" :loading="loading" @click="refresh()"/>
      </template>
      <template v-slot:body-cell-actions="props">
        <q-td :props="props">
          <q-btn dense flat color="negative" icon="cancel" label="Cancel"
                 :loading="cancelling === props.row.pid" :disable="cancelling !== null"
                 @click="confirmCancel(props.row)"/>
        </q-td>
      </template>
    </q-table>
    <q-dialog v-model="confirmOpen" persistent>
      <q-card style="min-width: 350px">
        <q-card-section class="text-h6">Cancel process</q-card-section>
        <q-card-section v-if="toCancel">
          Stop process {{ toCancel.pid }}<span v-if="toCancel.name"> ({{ toCancel.name }})</span>?
          Tools it already started may keep running until they finish.
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Keep running" color="primary" v-close-popup/>
          <q-btn flat label="Stop process" color="negative" v-close-popup @click="onConfirmed"/>
        </q-card-actions>
      </q-card>
    </q-dialog>
    <div v-if="error" class="text-negative q-pt-xs">{{ error }}</div>
    <div v-if="updated" class="text-caption text-grey-7 q-pt-xs">Updated {{ updated }}</div>
    <div class="text-caption text-grey-8 q-pt-xs">
      Lists the pipeline runs started from this web interface (process name = execution id).
      Cancelling stops the pipeline process, but tools it already started (e.g. ANTs, FSL, eddy)
      may keep running until they finish: the server only stops its direct child process.
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, watch, onMounted, onUnmounted } from 'vue';
import { useQuasar, type QTableColumn } from 'quasar';
import { useClientStore } from 'src/stores/dtiplayground';
import { ServerProcess, waitForProcessGone } from 'src/api/client';

export default defineComponent({
  props: {
    // seconds between automatic refreshes
    refreshSeconds: {
      type: Number,
      default: 5,
    },
    // start with auto refresh on
    autoRefreshDefault: {
      type: Boolean,
      default: false,
    },
  },
  setup(props) {
    const $q = useQuasar();
    const $c = useClientStore();
    const processes = ref<ServerProcess[]>([]);
    const loading = ref(false);
    const error = ref<string | null>(null);
    const updated = ref<string | null>(null);
    const autoRefresh = ref(props.autoRefreshDefault);
    const cancelling = ref<number | null>(null);
    let timer: ReturnType<typeof setInterval> | null = null;
    let unmounted = false;

    const columns: QTableColumn[] = [
      { name: 'pid', label: 'PID', field: 'pid', align: 'left', sortable: true },
      { name: 'name', label: 'Name (execution id)', field: 'name', align: 'left', sortable: true },
      { name: 'actions', label: '', field: 'pid', align: 'right' },
    ];

    function errorText(e: any): string {
      return e?.response?.data?.msg || e?.message || String(e);
    }
    async function list(): Promise<ServerProcess[]> {
      const client: any = await $c.client;
      return client.listProcesses();
    }
    function show(list: ServerProcess[]) {
      processes.value = list;
      error.value = null;
      updated.value = new Date().toLocaleTimeString();
    }
    async function refresh() {
      if (loading.value) return; // a refresh is already running
      loading.value = true;
      try {
        const res = await list();
        if (!unmounted) show(res);
      } catch (e) {
        if (!unmounted) error.value = `Cannot list the processes: ${errorText(e)}`;
      } finally {
        loading.value = false;
      }
    }
    function stopTimer() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    }
    function startTimer() {
      stopTimer();
      timer = setInterval(refresh, Math.max(1, props.refreshSeconds) * 1000);
    }
    watch(autoRefresh, (on) => {
      if (on) { startTimer(); refresh(); } else stopTimer();
    });

    async function cancel(p: ServerProcess) {
      cancelling.value = p.pid;
      try {
        const client: any = await $c.client;
        await client.KillByPID(p.pid); // response carries no information: check the list
        const res = await waitForProcessGone(list, p.pid);
        if (unmounted) return;
        show(res.processes);
        if (res.gone) {
          $q.notify({ type: 'positive', message: `Process ${p.pid} stopped. Tools it started may still be running.` });
        } else {
          $q.notify({ type: 'warning', message: `Process ${p.pid} is still listed after the cancel request`, timeout: 10000 });
        }
      } catch (e) {
        if (!unmounted) {
          $q.notify({ type: 'negative', message: `Cannot cancel process ${p.pid}: ${errorText(e)}`, timeout: 10000 });
          refresh();
        }
      } finally {
        cancelling.value = null;
      }
    }
    const confirmOpen = ref(false);
    const toCancel = ref<ServerProcess | null>(null);
    function confirmCancel(p: ServerProcess) {
      toCancel.value = p;
      confirmOpen.value = true;
    }
    function onConfirmed() {
      if (toCancel.value) cancel(toCancel.value);
    }

    onMounted(() => {
      refresh();
      if (autoRefresh.value) startTimer();
    });
    onUnmounted(() => {
      unmounted = true;
      stopTimer();
    });

    return {
      processes,
      columns,
      loading,
      error,
      updated,
      autoRefresh,
      cancelling,
      refresh,
      confirmCancel,
      confirmOpen,
      toCancel,
      onConfirmed,
    };
  },
});
</script>
