<template>
  <q-page padding class="command-builder">
    <div class="row items-center q-mb-sm">
      <div class="text-h6">Command builder</div>
      <q-space />
      <div class="text-caption text-grey-7">
        Options of the installed backend {{ schemaVersion || '?' }} (schema generated {{ schemas.generated_at }})
      </div>
    </div>

    <q-banner v-if="versionMismatch" dense class="bg-orange-2 q-mb-sm" rounded>
      <template v-slot:avatar><q-icon name="warning" color="orange-9" /></template>
      The command options were generated from backend {{ schemaVersion }}, but the server runs {{ serverVersion }}:
      some options may differ. Regenerate src/data/command-schemas.json (scripts/generate_command_schemas.py) and
      rebuild the UI.
    </q-banner>

    <q-banner dense class="bg-blue-1 q-mb-md" rounded>
      This page only builds command lines: copy the command and run it in a terminal of the server environment
      (where <code>dmriprep</code> / <code>dmrifiberprofile</code> are on the PATH), or on the cluster.
    </q-banner>

    <div class="row q-col-gutter-md">
      <div class="col-12 col-md-7">
        <div class="row q-col-gutter-sm">
          <div class="col-12 col-sm-4">
            <q-select dense outlined emit-value map-options v-model="tool" :options="toolOptions" label="Tool" />
          </div>
          <div class="col-12 col-sm-8">
            <q-select dense outlined emit-value map-options v-model="command" :options="commandOptions" label="Command">
              <template v-slot:option="{ itemProps, opt }">
                <q-item v-bind="itemProps">
                  <q-item-section>
                    <q-item-label>{{ opt.value }}</q-item-label>
                    <q-item-label caption>{{ opt.help }}</q-item-label>
                  </q-item-section>
                </q-item>
              </template>
            </q-select>
          </div>
        </div>

        <div class="row items-center q-gutter-sm q-mt-xs">
          <q-select dense outlined clearable v-model="presetName" :options="presetOptions" label="Preset"
                    class="preset-select" :disable="!presetOptions.length"
                    :hint="presetOptions.length ? '' : `No preset of ${tool} ${command} yet`" />
          <q-btn dense flat no-caps color="primary" icon="file_open" label="Load" :disable="!presetName" @click="loadPreset">
            <q-tooltip>Set the options of the form to the preset</q-tooltip>
          </q-btn>
          <q-btn dense flat no-caps color="primary" icon="save" label="Save as…" :disable="!schema" @click="savePreset">
            <q-tooltip>Save the options of the form as a named preset of {{ tool }} {{ command }} (in this browser)</q-tooltip>
          </q-btn>
          <q-btn dense flat no-caps color="negative" icon="delete" label="Delete" :disable="!presetName" @click="removePreset" />
          <q-space />
          <q-btn v-if="tool === 'dmriprep'" dense flat no-caps color="primary" icon="settings_backup_restore"
                 label="Load settings from batch.yml" :loading="loadingBatch" @click="openBatchDialog">
            <q-tooltip>Select the output folder of a dmriprep batch: its batch/batch.yml (and manifest) fill the
              options of the bids or run-batch command that made it</q-tooltip>
          </q-btn>
          <RemoteFileSelectDialog ref="batchDialog" directory :root="batchRoot" @changed-dir="batchRoot = $event"
                                  @update:model-value="onBatchFolderSelected" />
        </div>

        <q-banner v-if="batchReport" dense rounded class="bg-grey-2 q-mt-sm">
          <div class="text-subtitle2">Loaded from {{ batchReport.settingsFile }} ({{ batchReport.tool }} {{ batchReport.command }})</div>
          <div v-for="(m, i) in batchReport.mapped" :key="'m' + i" class="text-caption">
            <q-icon name="check" color="positive" /> {{ m.key }} → {{ m.global ? `${batchReport.tool} option ` : '' }}{{ m.dest }}<template
              v-if="m.value">: <code>{{ m.value }}</code></template>
          </div>
          <div v-for="(u, i) in batchReport.unmapped" :key="'u' + i" class="text-caption">
            <q-icon name="block" color="orange-9" /> not mapped: {{ u.key }} ({{ u.reason }})
          </div>
          <div v-for="(n, i) in batchReport.notes" :key="'n' + i" class="text-caption text-grey-8">{{ n }}</div>
          <template v-slot:action>
            <q-btn flat dense no-caps label="Dismiss" @click="batchReport = null" />
          </template>
        </q-banner>

        <template v-if="schema">
          <div class="q-mt-sm text-body2">{{ schema.help }}</div>
          <q-expansion-item v-if="schema.description" dense dense-toggle switch-toggle-side label="Description"
                            header-class="text-caption text-grey-8 q-pl-none">
            <pre class="description">{{ schema.description.trim() }}</pre>
          </q-expansion-item>
          <div v-if="ui.note" class="text-caption text-grey-8 q-mt-xs">{{ ui.note }}</div>

          <div class="row items-center q-mt-md q-mb-sm">
            <div class="text-subtitle2 q-mr-md">Run in</div>
            <q-btn-toggle v-model="target" dense no-caps toggle-color="primary" :options="[
              { label: 'Local terminal', value: 'local' }, { label: 'SLURM', value: 'slurm' }]" />
          </div>

          <q-card flat bordered class="q-pa-sm q-mb-md">
            <div class="text-subtitle2 q-mb-xs">Options</div>
            <CommandField v-for="f in basicFields" :key="f.dest" :field="f" :model-value="values[f.dest]"
                          :error="fieldErrors[f.dest] || ''" @update:model-value="setValue(f.dest, $event)" />
            <q-expansion-item v-if="advancedFields.length" dense switch-toggle-side
                              :label="`Advanced options (${advancedFields.length}${advancedSetCount ? ', ' + advancedSetCount + ' set' : ''})`"
                              header-class="text-primary q-pl-none">
              <CommandField v-for="f in advancedFields" :key="f.dest" :field="f" :model-value="values[f.dest]"
                            :error="fieldErrors[f.dest] || ''" @update:model-value="setValue(f.dest, $event)" />
            </q-expansion-item>
            <q-expansion-item v-if="globalFields.length" dense switch-toggle-side
                              :label="`Options of ${tool} (before the command)`" header-class="text-grey-8 q-pl-none">
              <CommandField v-for="f in globalFields" :key="f.dest" :field="f" :model-value="globalValues[f.dest]"
                            @update:model-value="setGlobalValue(f.dest, $event)" />
            </q-expansion-item>
            <div class="q-mt-sm">
              <q-btn flat dense no-caps size="sm" icon="restart_alt" label="Reset options" @click="resetValues" />
            </div>
          </q-card>

          <q-card v-if="target === 'slurm'" flat bordered class="q-pa-sm q-mb-md">
            <template v-if="native">
              <div class="text-subtitle2">SLURM execution of {{ tool }} {{ command }}</div>
              <div class="text-caption text-grey-8 q-mb-sm">
                {{ tool }} {{ command }} writes its own SLURM job array script, one task per dataset
                (&lt;output&gt;/batch/slurm_array.sh, logs in batch/slurm_logs/). With --slurm the script is only
                written (submit it with sbatch); with --slurm-submit it is also submitted. The CPUs of each task are
                --num-threads (default: num_threads of the protocols).
              </div>
              <q-option-group dense inline v-model="nativeMode" :options="[
                { label: 'Write the script (--slurm)', value: 'script' },
                { label: 'Write and submit (--slurm-submit)', value: 'submit' }]" class="q-mb-sm" />
              <CommandField v-for="f in slurmFields" :key="f.dest" :field="f" :model-value="values[f.dest]"
                            :error="fieldErrors[f.dest] || ''" @update:model-value="setValue(f.dest, $event)" />
            </template>
            <template v-else>
              <div class="text-subtitle2">sbatch</div>
              <div class="text-caption text-grey-8 q-mb-sm">The command is submitted as a single job with
                <code>sbatch --wrap</code>; it runs with the environment of the shell that submits it.</div>
              <div class="row q-col-gutter-sm">
                <q-input class="col-6" dense v-model="sbatch.jobName" label="--job-name" />
                <q-input class="col-6" dense v-model="sbatch.partition" label="--partition" />
                <q-input class="col-4" dense v-model="sbatch.time" label="--time" hint="e.g. 24:00:00" />
                <q-input class="col-4" dense v-model="sbatch.mem" label="--mem" hint="e.g. 16G" />
                <q-input class="col-4" dense v-model="sbatch.cpusPerTask" label="--cpus-per-task"
                         :placeholder="threadsValue || ''" :hint="threadsValue ? 'default: --num-threads' : ''" />
                <q-input class="col-12" dense v-model="sbatch.output" label="--output" hint="%x: job name, %j: job id" />
                <q-input class="col-12" dense type="textarea" autogrow v-model="sbatch.extra"
                         label="Other sbatch options" hint="one per line, e.g. --gres=gpu:1" />
              </div>
            </template>
          </q-card>
        </template>
      </div>

      <div class="col-12 col-md-5">
        <div class="sticky">
          <q-card flat bordered>
            <q-card-section class="q-pb-xs row items-center">
              <div class="text-subtitle2">Command</div>
              <q-space />
              <q-btn dense flat no-caps icon="content_copy" label="Copy" :disable="!commandText"
                     :color="errors.length ? 'grey' : 'primary'" @click="copyCommand" />
            </q-card-section>
            <q-card-section class="q-pt-none">
              <pre class="command">{{ commandText }}</pre>
              <div v-if="target === 'slurm' && !native" class="text-caption text-grey-7 q-mt-xs">
                Command run by the job: <code>{{ plainCommand }}</code>
              </div>
            </q-card-section>
            <q-card-section v-if="errors.length" class="q-pt-none">
              <div v-for="(e, i) in errors" :key="i" class="text-negative text-caption">
                <q-icon name="error_outline" /> {{ e }}
              </div>
            </q-card-section>
          </q-card>
        </div>
      </div>
    </div>
  </q-page>
</template>

<script lang="ts">
import { computed, defineComponent, onMounted, reactive, ref, watch } from 'vue';
import RemoteFileSelectDialog from 'src/components/RemoteFileSelectDialog.vue';
import { applyPreset, deletePreset, loadPresetStore, presetNames, PresetStore, savePresetStore, setPreset } from 'src/commands/presets';
import { BatchSettingsMapping, loadBatchSettings } from 'src/commands/batchSettings';
import { settingsPath } from 'src/batch/layout';
import { useRoute, useRouter } from 'vue-router';
import { copyToClipboard, useQuasar } from 'quasar';
import schemaData from 'src/data/command-schemas.json';
import { commandUi } from 'src/data/command-ui';
import CommandField from 'src/components/commands/CommandField.vue';
import { useBackendInfo } from 'src/stores/backend';
import { CommandSchema, CommandValues, FieldValue, SchemaFile } from 'src/commands/types';
import { buildArgv, validate } from 'src/commands/argv';
import { fieldFor, formFields, initialValues } from 'src/commands/form';
import { shellJoin } from 'src/commands/shell';
import { hasNativeSlurm, nativeSlurmDests, sbatchCommand, SbatchSettings } from 'src/commands/slurm';

const STORAGE_KEY = 'dtiplaygroundlab.commandBuilder';
const schemas = schemaData as unknown as SchemaFile;

// Global options shown in the form (the others, e.g. --version or --execution-id, are not useful here).
const GLOBAL_DESTS = ['config_dir', 'log', 'no_log_timestamp', 'no_verbosity'];

export default defineComponent({
  name: 'CommandBuilder',
  components: { CommandField, RemoteFileSelectDialog },
  setup() {
    const $q = useQuasar();
    const route = useRoute();
    const router = useRouter();

    const tools = Object.keys(schemas.tools).sort();
    const toolOptions = tools.map((t) => ({ label: t, value: t }));
    const saved = (() => {
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch (e) { return {}; }
    })();

    const tool = ref<string>(tools.includes(String(route.query.tool)) ? String(route.query.tool) : (saved.tool && tools.includes(saved.tool) ? saved.tool : 'dmriprep'));
    const commandNames = computed(() => Object.keys(schemas.tools[tool.value] ?? {}).sort());
    const firstCommand = (t: string) => {
      const names = Object.keys(schemas.tools[t] ?? {});
      return names.includes('bids') ? 'bids' : (names.includes('run') ? 'run' : names.sort()[0]);
    };
    const queryCommand = String(route.query.command ?? '');
    const command = ref<string>(commandNames.value.includes(queryCommand) ? queryCommand
      : (saved.command && commandNames.value.includes(saved.command) ? saved.command : firstCommand(tool.value)));
    const commandOptions = computed(() => commandNames.value.map((c) => ({
      label: c, value: c, help: schemas.tools[tool.value][c].help,
    })));
    watch(tool, (t) => {
      if (!commandNames.value.includes(command.value)) command.value = firstCommand(t);
    });

    const schema = computed<CommandSchema | null>(() => schemas.tools[tool.value]?.[command.value] ?? null);
    const ui = computed(() => commandUi(tool.value, command.value));
    const native = computed(() => hasNativeSlurm(schema.value));
    const target = ref<'local' | 'slurm'>(saved.target === 'slurm' ? 'slurm' : 'local');
    const nativeMode = ref<'script' | 'submit'>('script');

    // values per command, kept when switching commands
    const allValues = reactive<Record<string, CommandValues>>(saved.values ?? {});
    const allGlobals = reactive<Record<string, CommandValues>>(saved.globals ?? {});
    const key = computed(() => `${tool.value}/${command.value}`);
    function ensureValues() {
      if (!schema.value) return;
      const init = initialValues(schema.value);
      const current = allValues[key.value] ?? {};
      // keep the saved values of options that still exist
      const merged: CommandValues = { ...init };
      for (const d of Object.keys(init)) if (d in current) merged[d] = current[d];
      allValues[key.value] = merged;
      if (!allGlobals[tool.value]) allGlobals[tool.value] = {};
    }
    ensureValues();
    watch(key, ensureValues);
    const values = computed<CommandValues>(() => allValues[key.value] ?? {});
    const globalValues = computed<CommandValues>(() => allGlobals[tool.value] ?? {});
    function setValue(dest: string, v: FieldValue) { allValues[key.value] = { ...allValues[key.value], [dest]: v }; }
    function setGlobalValue(dest: string, v: FieldValue) { allGlobals[tool.value] = { ...allGlobals[tool.value], [dest]: v }; }
    function resetValues() {
      if (schema.value) allValues[key.value] = initialValues(schema.value);
      allGlobals[tool.value] = {};
    }

    // named presets of the command (localStorage)
    const presetStore = ref<PresetStore>(loadPresetStore(localStorage));
    const presetName = ref<string | null>(null);
    const presetOptions = computed(() => presetNames(presetStore.value, key.value));
    watch(key, () => { presetName.value = null; });
    function storePresets(next: PresetStore) {
      presetStore.value = next;
      if (!savePresetStore(localStorage, next)) $q.notify({ message: 'The presets could not be saved (browser storage full or disabled)', type: 'negative' });
    }
    function loadPreset() {
      const name = presetName.value;
      const preset = name ? presetStore.value[key.value]?.[name] : undefined;
      if (!preset || !schema.value) return;
      const { values: v, dropped } = applyPreset(schema.value, preset);
      allValues[key.value] = v;
      allGlobals[tool.value] = { ...preset.globals };
      $q.notify({ message: `Preset "${name}" loaded` + (dropped.length ? `; options no longer in ${tool.value} ${command.value} ignored: ${dropped.join(', ')}` : ''),
        type: dropped.length ? 'warning' : 'positive', timeout: dropped.length ? 8000 : 1500 });
    }
    function savePreset() {
      $q.dialog({
        title: 'Save preset',
        message: `Name of the preset of ${tool.value} ${command.value}`,
        prompt: { model: presetName.value || '', type: 'text', isValid: (v: string) => !!v && !!v.trim() },
        cancel: true,
      }).onOk((raw: string) => {
        const name = raw.trim();
        const save = () => {
          storePresets(setPreset(presetStore.value, key.value, name, values.value, globalValues.value));
          presetName.value = name;
          $q.notify({ message: `Preset "${name}" saved`, type: 'positive', timeout: 1500 });
        };
        if (presetStore.value[key.value]?.[name]) {
          $q.dialog({ title: 'Replace preset', message: `Replace the preset "${name}"?`, cancel: true }).onOk(save);
        } else {
          save();
        }
      });
    }
    function removePreset() {
      const name = presetName.value;
      if (!name) return;
      $q.dialog({ title: 'Delete preset', message: `Delete the preset "${name}" of ${tool.value} ${command.value}?`, cancel: true })
        .onOk(() => {
          storePresets(deletePreset(presetStore.value, key.value, name));
          presetName.value = null;
        });
    }

    // settings of an existing dmriprep batch (<out>/batch/batch.yml)
    const batchDialog = ref<any>(null);
    const batchRoot = ref('/');
    const loadingBatch = ref(false);
    const batchReport = ref<(BatchSettingsMapping & { settingsFile: string }) | null>(null);
    function openBatchDialog() {
      const out = String(values.value.output_dir ?? '').trim();
      if (out && out.startsWith('/')) batchRoot.value = out.replace(/\/[^/]*\/?$/, '') || '/';
      batchDialog.value?.openModal();
    }
    async function onBatchFolderSelected(files: any[]) {
      const folder = Array.isArray(files) && files.length > 0 ? files[0]?.path : null;
      if (!folder) return;
      loadingBatch.value = true;
      try {
        const m = await loadBatchSettings(folder, schemas);
        const s = m.command ? schemas.tools[m.tool]?.[m.command] : undefined;
        if (!m.command || !s) {
          batchReport.value = { ...m, command: m.command ?? '?', settingsFile: settingsPath(folder) };
          $q.notify({ message: `${settingsPath(folder)}: the kind of batch could not be determined`, type: 'warning' });
          return;
        }
        const k = `${m.tool}/${m.command}`;
        allValues[k] = { ...initialValues(s), ...m.values };
        allGlobals[m.tool] = { ...(allGlobals[m.tool] ?? {}), ...m.globals };
        tool.value = m.tool;
        command.value = m.command;
        batchReport.value = { ...m, settingsFile: settingsPath(folder) };
        $q.notify({ message: `Options of ${m.tool} ${m.command} set from ${settingsPath(folder)}`
          + (m.unmapped.length ? ` (${m.unmapped.length} setting(s) not mapped)` : ''), type: 'positive', timeout: 2500 });
      } catch (e: any) {
        $q.notify({ message: e?.message || String(e), type: 'negative', timeout: 8000, actions: [{ icon: 'close', color: 'white' }] });
      } finally {
        loadingBatch.value = false;
      }
    }

    // prefill from the route: /commands?tool=dmriprep&command=batch-status&output_dir=/data/out
    if (schema.value) {
      for (const o of schema.value.options) {
        const q = route.query[o.dest];
        if (typeof q === 'string') setValue(o.dest, o.action === 'store_true' ? q === 'true' : q);
      }
    }

    const slurmDests = computed(() => (schema.value && native.value ? nativeSlurmDests(schema.value) : []));
    const fields = computed(() => (schema.value ? formFields(schema.value, ui.value) : []));
    const shownFields = computed(() => fields.value.filter((f) => !slurmDests.value.includes(f.dest)));
    const basicFields = computed(() => shownFields.value.filter((f) => f.basic));
    const advancedFields = computed(() => shownFields.value.filter((f) => !f.basic));
    const advancedSetCount = computed(() => advancedFields.value.filter((f) => {
      const v = values.value[f.dest];
      return v !== null && v !== undefined && v !== '' && v !== false;
    }).length);
    const slurmFields = computed(() => fields.value.filter((f) => slurmDests.value.includes(f.dest)
      && f.dest !== 'slurm' && f.dest !== 'slurm_submit'));
    const globalOptions = computed(() => (schemas.global_options?.[tool.value] ?? []).filter((o) => GLOBAL_DESTS.includes(o.dest)));
    const globalFields = computed(() => globalOptions.value.map((o) => fieldFor(o, {
      paths: { config_dir: 'dir', log: 'file' },
    })));

    // values with the execution target applied (native SLURM options of bids / run-batch)
    const effectiveValues = computed<CommandValues>(() => {
      const v = { ...values.value };
      if (native.value) {
        const slurm = target.value === 'slurm';
        if (!slurm) for (const d of slurmDests.value) v[d] = d === 'slurm' || d === 'slurm_submit' ? false : '';
        v.slurm = slurm && nativeMode.value === 'script';
        v.slurm_submit = slurm && nativeMode.value === 'submit';
      }
      return v;
    });

    const validation = computed(() => (schema.value ? validate(schema.value, effectiveValues.value) : []));
    const fieldErrors = computed(() => {
      const map: Record<string, string> = {};
      for (const e of validation.value) if (!map[e.dest]) map[e.dest] = e.message;
      return map;
    });
    const argv = computed(() => (schema.value ? buildArgv(tool.value, command.value, schema.value, effectiveValues.value, {
      placeholders: true, globalOptions: globalOptions.value, globalValues: globalValues.value,
    }) : []));
    const plainCommand = computed(() => shellJoin(argv.value));

    const sbatch = reactive<SbatchSettings>({
      jobName: '', partition: '', time: '24:00:00', mem: '16G', cpusPerTask: '', output: '%x-%j.log', extra: '',
      ...(saved.sbatch ?? {}),
    });
    const threadsValue = computed(() => {
      const v = values.value.num_threads;
      return v !== null && v !== undefined && String(v).trim() !== '' ? String(v) : '';
    });
    const commandText = computed(() => {
      if (!schema.value) return '';
      if (target.value === 'slurm' && !native.value) {
        return sbatchCommand(plainCommand.value, {
          ...sbatch,
          jobName: sbatch.jobName || `${tool.value}-${command.value}`,
          cpusPerTask: sbatch.cpusPerTask || threadsValue.value,
        });
      }
      return plainCommand.value;
    });
    const errors = computed(() => [...new Set(validation.value.map((e) => e.message))]);

    function copyCommand() {
      copyToClipboard(commandText.value).then(() => {
        $q.notify({ message: errors.value.length ? 'Copied (the command is not complete yet)' : 'Command copied',
          type: errors.value.length ? 'warning' : 'positive', timeout: 1500 });
      }).catch(() => $q.notify({ message: 'Copy failed: select the command and copy it', type: 'negative' }));
    }

    // remember the form
    watch([tool, command, target, allValues, allGlobals, sbatch], () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ tool: tool.value, command: command.value, target: target.value,
          values: allValues, globals: allGlobals, sbatch }));
      } catch (e) { /* storage full or disabled */ }
    }, { deep: true });
    watch([tool, command], () => {
      if (route.query.tool !== tool.value || route.query.command !== command.value) {
        router.replace({ query: { tool: tool.value, command: command.value } }).catch(() => undefined);
      }
    });

    // backend version of the server vs the version the schema was generated from
    const backend = useBackendInfo();
    const serverVersion = computed(() => backend.version ?? '');
    const schemaVersion = schemas.backend_version ?? '';
    const versionMismatch = computed(() => !!serverVersion.value && !!schemaVersion && serverVersion.value !== schemaVersion);
    onMounted(async () => {
      try { await backend.load(); } catch (e) { /* no version: no warning */ }
    });

    return {
      schemas, toolOptions, tool, command, commandOptions, schema, ui, native, target, nativeMode, values, globalValues,
      setValue, setGlobalValue, resetValues, basicFields, advancedFields, advancedSetCount, slurmFields, globalFields,
      fieldErrors, errors, commandText, plainCommand, sbatch, threadsValue, copyCommand, serverVersion, schemaVersion,
      versionMismatch, presetName, presetOptions, loadPreset, savePreset, removePreset, batchDialog, batchRoot, loadingBatch,
      batchReport, openBatchDialog, onBatchFolderSelected,
    };
  },
});
</script>

<style scoped>
.command {
  font-family: monospace;
  white-space: pre-wrap;
  word-break: break-all;
  background: #f5f5f5;
  padding: 8px;
  margin: 0;
  border-radius: 4px;
  min-height: 3em;
}
.description {
  font-size: 12px;
  white-space: pre-wrap;
  max-height: 300px;
  overflow: auto;
  margin: 0;
}
.preset-select {
  min-width: 220px;
}
.sticky {
  position: sticky;
  top: 60px;
}
</style>
