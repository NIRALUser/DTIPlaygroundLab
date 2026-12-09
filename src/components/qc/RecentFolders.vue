<template>
  <q-btn flat dense round icon="history" :disable="!items.length" @click="recent.reload()">
    <q-tooltip>{{ items.length ? 'Recent folders' : 'No recent folders yet' }}</q-tooltip>
    <q-menu anchor="bottom right" self="top right">
      <q-list dense style="min-width: 360px; max-width: 80vw">
        <q-item-label header class="q-py-sm">Recent folders</q-item-label>
        <q-item v-for="p in items" :key="p" clickable v-close-popup @click="$emit('select', p)">
          <q-item-section class="ellipsis" :title="p">{{ p }}</q-item-section>
          <q-item-section side>
            <q-btn flat dense round size="sm" icon="close" @click.stop="recent.remove(kind, p)">
              <q-tooltip>Remove from the list</q-tooltip>
            </q-btn>
          </q-item-section>
        </q-item>
        <q-separator />
        <q-item clickable v-close-popup @click="recent.clear(kind)">
          <q-item-section class="text-grey-8">Clear the list</q-item-section>
        </q-item>
      </q-list>
    </q-menu>
  </q-btn>
</template>

<script lang="ts">
import { computed, defineComponent } from 'vue';
import { useRecentStore } from 'src/stores/recent';

// History button of a folder input: the recent folders of *kind* (src/stores/recent.ts); emits 'select' with the path.
export default defineComponent({
  name: 'RecentFolders',
  props: {
    kind: { type: String, required: true },
  },
  emits: ['select'],
  setup(props) {
    const recent = useRecentStore();
    const items = computed(() => recent.get(props.kind));
    return { recent, items };
  },
});
</script>
