<template>
  <!-- Textarea overlaid on a Prism-highlighted <pre> (same technique and class names as vue-prism-editor). -->
  <div class="prism-editor-wrapper module-editor">
    <div v-if="lineNumbers" class="prism-editor__line-numbers" aria-hidden="true">
      <div v-for="n in lineCount" :key="n" class="prism-editor__line-number token comment">{{ n }}</div>
    </div>
    <div class="prism-editor__container">
      <textarea
        ref="textarea"
        :class="{ 'prism-editor__textarea': true, 'prism-editor__textarea--empty': !code }"
        :value="code"
        :readonly="readonly"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        data-gramm="false"
        @input="onInput"
        @keydown="onKeyDown"
      ></textarea>
      <!-- eslint-disable-next-line vue/no-v-html -- Prism output: the code is HTML-escaped by Prism -->
      <pre class="prism-editor__editor" aria-hidden="true" v-html="highlighted"></pre>
    </div>
  </div>
</template>

<script setup lang='ts'>
import { computed, ref, watch } from 'vue';
import { highlight, languages } from 'prismjs/components/prism-core';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-clojure';
import 'prismjs/themes/prism-tomorrow.css'; // import syntax highlighting styles

const props = withDefaults(defineProps<{
  modelValue?: string | null;
  lang?: string;
  lineNumbers?: boolean;
  readonly?: boolean;
  tabSize?: number;
}>(), {
  modelValue: null,
  lang: 'python',
  lineNumbers: false,
  readonly: false,
  tabSize: 2,
});
const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>();

const textarea = ref<HTMLTextAreaElement | null>(null);
const code = ref<string>(props.modelValue ?? '');
watch(() => props.modelValue, (nv) => {
  if ((nv ?? '') !== code.value) code.value = nv ?? '';
});

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const highlighted = computed(() => {
  const grammar = props.lang ? languages[props.lang] : undefined;
  const html = grammar ? highlight(code.value, grammar, props.lang) : escapeHtml(code.value);
  // trailing <br> keeps the <pre> as tall as the textarea when the text ends with a newline
  return html + '<br />';
});
const lineCount = computed(() => code.value.split(/\r\n|\n/).length);

// ---- undo history (the textarea's native undo is lost when edits are applied programmatically) ----
interface EditRecord { value: string; selectionStart: number; selectionEnd: number; timestamp?: number }
const HISTORY_LIMIT = 100;
const HISTORY_TIME_GAP = 3000;
const history: { stack: EditRecord[]; offset: number } = { stack: [], offset: -1 };
let captureTab = true;

const isMacLike = typeof navigator !== 'undefined' && /(Mac|iPhone|iPod|iPad)/i.test(navigator.platform);
const isWindows = typeof navigator !== 'undefined' && /Win/i.test(navigator.platform);

const linesUpTo = (text: string, position: number) => text.substring(0, position).split('\n');

function recordChange(record: EditRecord, overwrite = false) {
  if (history.stack.length && history.offset > -1) {
    // a new edit drops the redo entries; keep at most HISTORY_LIMIT entries
    history.stack = history.stack.slice(0, history.offset + 1);
    const extras = history.stack.length - HISTORY_LIMIT;
    if (extras > 0) {
      history.stack = history.stack.slice(extras);
      history.offset = Math.max(history.offset - extras, 0);
    }
  }
  const timestamp = Date.now();
  if (overwrite) {
    const last = history.stack[history.offset];
    if (last && timestamp - (last.timestamp ?? 0) < HISTORY_TIME_GAP) {
      // typing the same word within a short interval: merge, so undo removes the whole word
      const re = /[^a-z0-9]([a-z0-9]+)$/i;
      const previous = linesUpTo(last.value, last.selectionStart).pop()?.match(re);
      const current = linesUpTo(record.value, record.selectionStart).pop()?.match(re);
      if (previous && current && current[1].startsWith(previous[1])) {
        history.stack[history.offset] = { ...record, timestamp };
        return;
      }
    }
  }
  history.stack.push({ ...record, timestamp });
  history.offset++;
}

function updateInput(record: EditRecord) {
  const input = textarea.value;
  if (!input) return;
  input.value = record.value;
  input.selectionStart = record.selectionStart;
  input.selectionEnd = record.selectionEnd;
  code.value = record.value;
  emit('update:modelValue', record.value);
}

function applyEdits(record: EditRecord) {
  const input = textarea.value;
  if (history.offset < 0 && input) {
    // first programmatic edit: remember the state before it
    recordChange({ value: code.value, selectionStart: input.selectionStart, selectionEnd: input.selectionEnd });
  }
  const last = history.stack[history.offset];
  if (last && input) {
    history.stack[history.offset] = { ...last, selectionStart: input.selectionStart, selectionEnd: input.selectionEnd };
  }
  recordChange(record);
  updateInput(record);
}

function undo() {
  const record = history.stack[history.offset - 1];
  if (record) {
    updateInput(record);
    history.offset = Math.max(history.offset - 1, 0);
  }
}

function redo() {
  const record = history.stack[history.offset + 1];
  if (record) {
    updateInput(record);
    history.offset = Math.min(history.offset + 1, history.stack.length - 1);
  }
}

function onInput(e: Event) {
  const { value, selectionStart, selectionEnd } = e.target as HTMLTextAreaElement;
  if (history.offset < 0) recordChange({ value: code.value, selectionStart, selectionEnd });
  recordChange({ value, selectionStart, selectionEnd }, true);
  code.value = value;
  emit('update:modelValue', value);
}

const WRAP_CHARS: Record<string, [string, string]> = {
  '(': ['(', ')'], '[': ['[', ']'], '{': ['{', '}'], '"': ['"', '"'], '\'': ['\'', '\''], '`': ['`', '`'],
};

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    (e.target as HTMLTextAreaElement).blur();
    return;
  }
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const mod = isMacLike ? e.metaKey : e.ctrlKey;
  // undo / redo / toggle tab capture work in read-only mode too (they do not change the text there)
  if (mod && key === 'z' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    if (!props.readonly) undo();
    return;
  }
  const isRedo = isMacLike ? (e.metaKey && key === 'z' && e.shiftKey)
    : isWindows ? (e.ctrlKey && key === 'y')
      : (e.ctrlKey && key === 'z' && e.shiftKey);
  if (isRedo && !e.altKey) {
    e.preventDefault();
    if (!props.readonly) redo();
    return;
  }
  if (e.key === 'm' && e.ctrlKey && (isMacLike ? e.shiftKey : true)) {
    // Ctrl+M toggles capturing the Tab key, so keyboard users can move focus away
    e.preventDefault();
    captureTab = !captureTab;
    return;
  }
  if (props.readonly) return;

  const { value, selectionStart, selectionEnd } = e.target as HTMLTextAreaElement;
  const tab = ' '.repeat(props.tabSize);

  if (e.key === 'Tab' && captureTab) {
    e.preventDefault();
    const before = linesUpTo(value, selectionStart);
    const startLine = before.length - 1;
    const endLine = linesUpTo(value, selectionEnd).length - 1;
    const startLineText = before[startLine];
    if (e.shiftKey) {
      // outdent the selected lines
      const next = value.split('\n')
        .map((line, i) => (i >= startLine && i <= endLine && line.startsWith(tab) ? line.substring(tab.length) : line))
        .join('\n');
      if (next !== value) {
        applyEdits({
          value: next,
          selectionStart: startLineText.startsWith(tab) ? selectionStart - tab.length : selectionStart,
          selectionEnd: selectionEnd - (value.length - next.length),
        });
      }
    } else if (selectionStart !== selectionEnd) {
      // indent the selected lines
      applyEdits({
        value: value.split('\n').map((line, i) => (i >= startLine && i <= endLine ? tab + line : line)).join('\n'),
        selectionStart: /\S/.test(startLineText) ? selectionStart + tab.length : selectionStart,
        selectionEnd: selectionEnd + tab.length * (endLine - startLine + 1),
      });
    } else {
      const caret = selectionStart + tab.length;
      applyEdits({ value: value.substring(0, selectionStart) + tab + value.substring(selectionEnd), selectionStart: caret, selectionEnd: caret });
    }
  } else if (e.key === 'Backspace') {
    // remove a whole indentation step
    if (selectionStart === selectionEnd && value.substring(0, selectionStart).endsWith(tab)) {
      e.preventDefault();
      const caret = selectionStart - tab.length;
      applyEdits({ value: value.substring(0, caret) + value.substring(selectionEnd), selectionStart: caret, selectionEnd: caret });
    }
  } else if (e.key === 'Enter') {
    // keep the indentation of the current line
    if (selectionStart === selectionEnd) {
      const indent = linesUpTo(value, selectionStart).pop()?.match(/^\s+/)?.[0];
      if (indent) {
        e.preventDefault();
        const insert = '\n' + indent;
        const caret = selectionStart + insert.length;
        applyEdits({ value: value.substring(0, selectionStart) + insert + value.substring(selectionEnd), selectionStart: caret, selectionEnd: caret });
      }
    }
  } else if (WRAP_CHARS[e.key] && selectionStart !== selectionEnd) {
    // wrap the selection in brackets / quotes
    e.preventDefault();
    const [open, close] = WRAP_CHARS[e.key];
    applyEdits({
      value: value.substring(0, selectionStart) + open + value.substring(selectionStart, selectionEnd) + close + value.substring(selectionEnd),
      selectionStart,
      selectionEnd: selectionEnd + 2,
    });
  }
}
</script>

<style>
  /* overlay layout (formerly vue-prism-editor/dist/prismeditor.min.css) */
  .prism-editor-wrapper {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: flex-start;
    overflow: auto;
    tab-size: 1.5em;
    -moz-tab-size: 1.5em;
  }
  .prism-editor-wrapper .prism-editor__container {
    position: relative;
    text-align: left;
    box-sizing: border-box;
    padding: 0;
    overflow: hidden;
    width: 100%;
  }
  .prism-editor-wrapper .prism-editor__line-numbers {
    height: 100%;
    overflow: hidden;
    flex-shrink: 0;
    margin-top: 0;
    margin-right: 10px;
  }
  .prism-editor-wrapper .prism-editor__line-number {
    text-align: right;
    white-space: nowrap;
  }
  .prism-editor-wrapper .prism-editor__textarea {
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    width: 100%;
    resize: none;
    color: inherit;
    overflow: hidden;
    -moz-osx-font-smoothing: grayscale;
    -webkit-font-smoothing: antialiased;
    -webkit-text-fill-color: transparent;
  }
  .prism-editor-wrapper .prism-editor__editor,
  .prism-editor-wrapper .prism-editor__textarea {
    margin: 0;
    border: 0;
    background: none;
    box-sizing: inherit;
    display: inherit;
    font-family: inherit;
    font-size: inherit;
    font-style: inherit;
    font-variant-ligatures: inherit;
    font-weight: inherit;
    letter-spacing: inherit;
    line-height: inherit;
    tab-size: inherit;
    -moz-tab-size: inherit;
    text-indent: inherit;
    text-rendering: inherit;
    text-transform: inherit;
    white-space: pre-wrap;
    word-wrap: keep-all;
    overflow-wrap: break-word;
    padding: 0;
  }
  .prism-editor-wrapper .prism-editor__textarea--empty {
    -webkit-text-fill-color: inherit !important;
  }
  .prism-editor-wrapper .prism-editor__editor {
    position: relative;
    pointer-events: none;
  }

  .module-editor {
    /* we dont use `language-` classes anymore so thats why we need to add background and text color manually */
    background: #2d2d2d;
/*    background: transparent;*/
    color: #ccc;

    /* you must provide font-family font-size line-height. Example: */
    font-family: Fira code, Fira Mono, Consolas, Menlo, Courier, monospace;
    font-size: 14px;
    line-height: 1.5;
    padding: 5px;
  }

.prism-editor__textarea:focus {
  outline: none;
}
</style>
