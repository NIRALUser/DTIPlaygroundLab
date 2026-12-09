<template>
  <div class="q-mb-sm">
    <div class="row items-start no-wrap">
      <div class="col">
        <template v-if="field.kind === 'flag'">
          <q-checkbox dense :model-value="modelValue === true" @update:model-value="emitValue($event)"
                      :label="field.label" />
        </template>
        <template v-else-if="field.kind === 'tristate'">
          <q-select dense emit-value map-options :options="tristateOptions" :model-value="tristateValue"
                    @update:model-value="emitValue($event)" :label="field.label" />
        </template>
        <template v-else-if="field.kind === 'select'">
          <q-select dense emit-value map-options :options="selectOptions" :model-value="modelValue ?? ''"
                    @update:model-value="emitValue($event)" :label="labelText" :error="!!error"
                    :error-message="error" />
        </template>
        <template v-else-if="field.kind === 'file' || field.kind === 'dir'">
          <RemoteFileInput :model-value="textValue" @update:model-value="emitValue($event ?? '')"
                           :label="labelText + (field.multiple ? ' (several: comma separated)' : '')"
                           :directory="field.kind === 'dir'" :multiple="field.multiple" />
        </template>
        <template v-else-if="field.kind === 'lines'">
          <q-input dense type="textarea" autogrow :model-value="textValue" @update:model-value="emitValue($event)"
                   :label="labelText" :error="!!error" :error-message="error" />
        </template>
        <template v-else>
          <q-input dense :model-value="textValue" @update:model-value="emitValue($event)" :label="labelText"
                   :placeholder="placeholder" :error="!!error" :error-message="error"
                   :disable="field.allowBareFlag && modelValue === true" />
          <q-checkbox v-if="field.allowBareFlag" dense size="xs" class="text-caption"
                      :model-value="modelValue === true" @update:model-value="emitValue($event ? true : '')"
                      :label="`give ${field.label} without values`" />
        </template>
      </div>
      <q-icon v-if="field.help" name="help_outline" size="xs" class="q-ml-xs q-mt-sm text-grey-7 cursor-pointer">
        <q-tooltip max-width="600px" class="text-body2" style="white-space: pre-wrap">{{ field.help }}</q-tooltip>
      </q-icon>
    </div>
    <div v-if="caption" class="text-caption text-grey-7 ellipsis-2-lines" :title="field.help">{{ caption }}</div>
    <div v-if="error && (field.kind === 'file' || field.kind === 'dir' || field.kind === 'flag' || field.kind === 'tristate')"
         class="text-caption text-negative">{{ error }}</div>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, PropType } from 'vue';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import { FormField } from 'src/commands/form';
import { FieldValue } from 'src/commands/types';

export default defineComponent({
  name: 'CommandField',
  components: { RemoteFileInput },
  props: {
    field: { type: Object as PropType<FormField>, required: true },
    modelValue: { type: [String, Number, Boolean] as PropType<FieldValue>, default: null },
    error: { type: String, default: '' },
  },
  emits: ['update:modelValue'],
  setup(props, ctx) {
    const labelText = computed(() => props.field.label + (props.field.required ? ' *' : ''));
    const textValue = computed(() => (typeof props.modelValue === 'string' || typeof props.modelValue === 'number'
      ? String(props.modelValue) : ''));
    const defaultText = computed(() => {
      const d = props.field.option.default;
      if (d === null || d === undefined || typeof d === 'boolean') return '';
      return Array.isArray(d) ? d.join(' ') : String(d);
    });
    const placeholder = computed(() => (defaultText.value ? defaultText.value : ''));
    const caption = computed(() => {
      const first = (props.field.help || '').split(/\n|(?<=\.)\s/)[0];
      return [props.field.hint, first].filter((s) => s).join(' — ');
    });
    const selectOptions = computed(() => [
      { label: defaultText.value ? `(default: ${defaultText.value})` : '(not given)', value: '' },
      ...(props.field.option.choices ?? []).map((c) => ({ label: String(c), value: String(c) })),
    ]);
    const flags = props.field.option.flags;
    const neg = flags.find((f) => f.startsWith('--no-')) ?? '--no-…';
    const pos = flags.find((f) => f.startsWith('--') && !f.startsWith('--no-')) ?? '--…';
    const tristateOptions = [
      { label: '(default)', value: 'default' }, { label: pos, value: true }, { label: neg, value: false },
    ];
    const tristateValue = computed(() => (props.modelValue === true || props.modelValue === false ? props.modelValue : 'default'));
    function emitValue(v: unknown) {
      ctx.emit('update:modelValue', v === 'default' ? null : v);
    }
    return { labelText, textValue, placeholder, caption, selectOptions, tristateOptions, tristateValue, emitValue };
  },
});
</script>
