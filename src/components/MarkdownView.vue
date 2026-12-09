<template>
  <!-- eslint-disable-next-line vue/no-v-html -- output of renderMarkdown() is sanitized -->
  <div v-html="html"></div>
</template>

<script setup lang="ts">
// Renders markdown (markdown-it, GitHub-like options) as sanitized HTML; see src/utils/markdown.ts.
// Styling comes from github-markdown-css via a surrounding `.markdown-body` element.
import { computed } from 'vue';
import { renderMarkdown } from 'src/utils/markdown';

const props = defineProps<{ markdown?: string | null }>();
const html = computed(() => renderMarkdown(props.markdown));
</script>
