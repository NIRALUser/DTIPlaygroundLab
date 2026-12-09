<template>
  <div class="q-pa-md" v-if="table.val">
    <q-table
      :dense="$q.screen.lt.md"
      :title="title"
      :rows="table.val.rows"
      :columns="table.val.columns"
      :row-key="rowKey"
      binary-state-sort
      v-model:selected="selected.val"
      :pagination="pagination"
      hide-bottom
      flat
      :disable="disable"
    >
      <template v-slot:body="props">
        <q-tr :props="props">
          <q-td :disable="disable" :key="col.name" v-for= "col in table.val.columns" :props="props">
            {{ props.row[col.name] }}
            <q-popup-edit :disable="disable" v-model="props.row[col.name]" v-slot="scope" buttons>
              <q-input :disable="disable" v-model.number="scope.value" type="number" dense autofocus />
            </q-popup-edit>
          </q-td>
        </q-tr>
      </template>
    </q-table>
  </div>
</template>

<script lang="ts">

import { defineComponent, onMounted, watch, reactive, computed} from 'vue';

export default defineComponent({
  props: {
    modelValue: {
      type: Object,
      default: () => ({})
    },
    disable: {
      type: Boolean,
      default: false
    },
    title: {
      type: String,
      default: null,
    }
  },
  components: { 
  },
  setup (props, ctx) {
    const table = reactive<any>({val: null});
    const model_computed = computed(() => props.modelValue);
    const selected = reactive<any>({val: []});
    // show all rows (no pagination controls)
    const pagination = { rowsPerPage: 0 };
    // rows have no unique field (e.g. greedy scale levels), so key by position
    function rowKey(row: any) {
      return table.val ? table.val.rows.indexOf(row) : -1;
    }
    watch(model_computed, (nv) => {
      table.val = nv;
    });
    watch(table, () => {
      ctx.emit('update:modelValue', table.val);
      ctx.emit('changedParam', table.val);
    });
    onMounted(async () => {  
      table.val = props.modelValue;
    });
    return {
      table,
      selected,
      pagination,
      rowKey,
    };
  }
});

</script>