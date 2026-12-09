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
          <q-td v-for="col in props.cols" :key="col.name" :props="props" :title="String(props.row[col.name] ?? '')"
                :class="cellClass(col.name, props.row[col.name])">
            {{ col.value }}
          </q-td>
        </q-tr>
      </template>
    </q-table>
  </div>
</template>

<script lang="ts">
import { defineComponent, PropType, ref, computed } from 'vue';
import { Table, toNumber } from 'src/utils/table';
import { flagColumns, flaggedRows, isTrue, formatValue, compareValues, rowMatches } from 'src/qc/parsers';

// Sortable table with a column filter, numeric formatting and the rows flagged by outlier columns highlighted.
export default defineComponent({
  name: 'QcTable',
  props: {
    table: { type: Object as PropType<Table>, required: true },
    title: { type: String, default: '' },
    rowsPerPage: { type: Number, default: 15 },
    highlightRows: { type: Array as PropType<number[]>, default: () => [] }, // extra flagged rows (e.g. chart marks)
  },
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
    const columns = computed(() => props.table.columns.map((c) => ({
      name: c,
      label: c,
      field: (row: Record<string, string>) => row[c],
      align: 'left' as const,
      sortable: true,
      sort: (a: string, b: string) => compareValues(a, b),
      format: (v: string) => formatValue(v),
    })));
    const columnOptions = computed(() => [{ label: 'All columns', value: null }, ...props.table.columns.map((c) => ({ label: c, value: c }))]);
    const shownRows = computed(() => props.table.rows
      .map((r, i) => ({ ...r, __i: i }))
      .filter((r) => (!flaggedOnly.value || flagged.value.has(r.__i)) && rowMatches(props.table.rows[r.__i], filterColumn.value, filterExpr.value || '')));
    function cellClass(column: string, value: string) {
      if (flags.value.includes(column)) return isTrue(value) ? 'text-negative text-weight-bold' : 'text-grey-7';
      return toNumber(value) !== null ? 'qc-num' : 'qc-text';
    }
    return { filterColumn, filterExpr, flaggedOnly, pagination, flags, flagged, columns, columnOptions, shownRows, cellClass };
  },
});
</script>

<style scoped>
.qc-table :deep(.qc-flagged) { background: #fdecec; }
.qc-table :deep(td.qc-num) { font-variant-numeric: tabular-nums; }
.qc-table :deep(td.qc-text) { max-width: 320px; overflow: hidden; text-overflow: ellipsis; }
</style>
