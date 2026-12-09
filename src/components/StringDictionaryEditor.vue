<template>
  <div>
    <q-table :rows="rows" :title="title" row-key="key" row-class="row" :editable="true" @row-save="saveRow"
      :columns="columns" :pagination="initialPagination" :hide-bottom="true">
      <template v-slot:body-cell="props">
        <q-td :props="props">
          <!-- if the column is the key column, don't make it editable -->
          <div v-if="props.col.name === 'key'">
            {{ props.row[props.col.name] }}
          </div>
          <q-input v-else v-model="props.row[props.col.name]" :disable="disable"
            input-class="text-right" type="text" dense borderless />
        </q-td>
      </template>
    </q-table>
  </div>
</template>

<script lang="ts">
import { defineComponent, ref, watch } from 'vue';
import lodash from 'lodash';

export default defineComponent({
  props: {
    modelValue: {
      type: Object,
      default: () => ({}),
    },
    title: {
      type: String,
      default: 'Dictionary',
    },
    disable: {
      type: Boolean,
      default: false,
    },
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const columns = [
      {
        name: 'key',
        label: 'Key',
        field: 'key',
      },
      {
        name: 'value',
        label: 'Column Header',
        field: 'value',
      }
    ];

    const initialPagination = {
      rowsPerPage: 0
    }
    const rows = ref<any[]>([]);

    function buildRows(obj: Record<string, any> | null | undefined) {
      rows.value = Object.entries(obj || {}).map(([key, value]) => ({ key, value }));
    }

    function rowsToObject() {
      return rows.value.reduce((acc, curr) => {
        acc[curr.key] = curr.value;
        return acc;
      }, {});
    }

    // Initialize rows with the modelValue provided as props
    buildRows(props.modelValue);

    function addRow() {
      rows.value.push({ key: '', value: '' });
    }

    function saveRow() {
      emit('update:modelValue', rowsToObject());
    }

    // Local edits -> parent. Skip when rows already match the model
    // (e.g. right after a rebuild from an external change).
    watch(rows, () => {
      if (lodash.isEqual(rowsToObject(), props.modelValue || {})) return;
      saveRow();
    }, { deep: true });

    // External model changes -> rows. Skip when the incoming value equals the
    // current rows (i.e. it is the echo of our own emit), so typing is not
    // interrupted by a rebuild.
    watch(() => props.modelValue, (nv) => {
      if (lodash.isEqual(nv || {}, rowsToObject())) return;
      buildRows(nv);
    }, { deep: true });

    return {
      rows,
      columns,
      initialPagination,
      addRow,
      saveRow,
    };
  },
});
</script>

<style scoped>
.row {}
</style>
