<template>
  <div class="qc-table">
    <q-table
      flat bordered dense
      :rows="shownRows"
      :columns="columns"
      row-key="__i"
      v-model:pagination="pagination"
      :rows-per-page-options="[10, 15, 25, 50, 100, 0]"
      :no-data-label="table.columns.length ? 'No rows match the filter' : 'The table is empty'"
    >
      <template v-slot:top>
        <div class="row items-center q-gutter-sm full-width">
          <div v-if="title" class="text-subtitle2 q-mr-md">{{ title }}</div>
          <q-select dense outlined emit-value map-options v-model="filterColumn" :options="columnOptions"
                    style="min-width: 160px" label="Filter column" />
          <q-input dense outlined clearable v-model="filterExpr" style="min-width: 200px"
                   :placeholder="filterColumn ? 'text, >0.5, <=2, =True' : 'search all columns'">
            <template v-slot:prepend><q-icon name="filter_list" /></template>
          </q-input>
          <q-toggle v-if="flags.length" dense v-model="flaggedOnly" :label="`Flagged only (${flagged.size})`" color="negative" />
          <q-space />
          <div class="text-caption text-grey-8">{{ shownRows.length }} of {{ table.rows.length }} rows<span v-if="flags.length">,
            <span class="text-negative">{{ flagged.size }} flagged</span> ({{ flags.join(', ') }})</span></div>
        </div>
      </template>
      <template v-slot:body="props">
        <q-tr :props="props" :class="flagged.has(props.row.__i) ? 'qc-flagged' : ''">
          <template v-for="col in props.cols" :key="col.name">
            <q-td v-if="col.name === ACTION" :props="props" :col-name="col.name" auto-width>
              <q-btn flat dense round size="sm" color="primary" :icon="rowAction?.icon || 'open_in_new'"
                     @click.stop="$emit('row-action', table.rows[props.row.__i])">
                <q-tooltip>{{ rowAction?.label }}</q-tooltip>
              </q-btn>
            </q-td>
            <q-td v-else :props="props" :col-name="col.name" :title="String(props.row[col.name] ?? '')" :class="cellClass(col.name, props.row[col.name])">
              {{ col.value }}
            </q-td>
          </template>
        </q-tr>
      </template>
    </q-table>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, computed } from 'vue';
import { Table, toNumber } from 'src/utils/table';
import { flagColumns, flaggedRows, isTrue, formatValue, compareValues, rowMatches } from 'src/qc/parsers';

const ACTION = '__action';

// Sortable table with a column filter, numeric formatting and the rows flagged by outlier columns highlighted.
export default defineComponent({
  name: 'QcTable',
  props: {
    table: { type: Object as PropType<Table>, required: true },
    title: { type: String, default: '' },
    rowsPerPage: { type: Number, default: 15 },
    highlightRows: { type: Array as PropType<number[]>, default: () => [] }, // extra flagged rows (e.g. chart marks)
    // a button on each row, emitting 'row-action' with the row
    rowAction: { type: Object as PropType<{ label: string; icon?: string } | null>, default: null },
  },
  emits: ['row-action'],
  setup(props) {
    const filterColumn = ref<string | null>(null);
    const filterExpr = ref<string>('');
    const flaggedOnly = ref(false);
    const pagination = ref({ rowsPerPage: props.rowsPerPage });
    const flags = computed(() => flagColumns(props.table.columns));
    const flagged = computed(() => {
      const s = flaggedRows(props.table, flags.value);
      props.highlightRows.forEach((i) => s.add(i));
      return s;
    });
    const columns = computed(() => [...(props.rowAction ? [{
      name: ACTION, label: '', field: () => '', align: 'left' as const, sortable: false,
      sort: (a: string, b: string) => compareValues(a, b), format: (v: string) => v,
    }] : []), ...props.table.columns.map((c) => ({
      name: c,
      label: c,
      field: (row: Record<string, string>) => row[c],
      align: 'left' as const,
      sortable: true,
      sort: (a: string, b: string) => compareValues(a, b),
      format: (v: string) => formatValue(v),
    }))]);
    const columnOptions = computed(() => [{ label: 'All columns', value: null }, ...props.table.columns.map((c) => ({ label: c, value: c }))]);
    const shownRows = computed(() => props.table.rows
      .map((r, i) => ({ ...r, __i: i }))
      .filter((r) => (!flaggedOnly.value || flagged.value.has(r.__i)) && rowMatches(props.table.rows[r.__i], filterColumn.value, filterExpr.value || '')));
    function cellClass(column: string, value: string) {
      if (flags.value.includes(column)) return isTrue(value) ? 'text-negative text-weight-bold' : 'text-grey-7';
      return toNumber(value) !== null ? 'qc-num' : 'qc-text';
    }
    return { ACTION, filterColumn, filterExpr, flaggedOnly, pagination, flags, flagged, columns, columnOptions, shownRows, cellClass };
  },
});
</script>

<style scoped>
.qc-table :deep(.qc-flagged) { background: #fdecec; }
.qc-table :deep(td.qc-num) { font-variant-numeric: tabular-nums; }
.qc-table :deep(td.qc-text) { max-width: 320px; overflow: hidden; text-overflow: ellipsis; }
</style>
