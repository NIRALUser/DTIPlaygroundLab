<template>
    <div class="q-pa-md noselect" v-if="parameters.val && template">
        <div v-for="param in template" :key="param.name">
          <template v-if="conditionCheck(parameters.val, param.if) && !param.hidden">
              <div :class="{ 'bg-white' : 'if' in param }" >
                    <template v-if="paramType(param.type) === 'number'">
                      <div class="row">
                          <div class="col-12">
                            <q-input :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)"  dense :label="param.caption"  type="number" v-model="parameters.val[param.name]"/>
                          </div>
                          <q-tooltip v-if="param.description">
                            {{ param.description }}
                          </q-tooltip>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'string'">
                      <div class="row">
                          <div class="col-12">
                            <q-input :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" dense  :label="param.caption"  type="text" v-model="parameters.val[param.name]"/>
                          </div>
                          <q-tooltip v-if="param.description">
                            {{ param.description }}
                          </q-tooltip>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'index-list'">
                      <div class="row">
                          <div class="col-12">
                            <q-input :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" dense :label="param.caption" type="text" hint="Comma-separated indices, e.g. 0,5,12" :rules="[validIndexList]" v-model="parameters.val[param.name]" @blur="cleanIndexList(param.name)"/>
                          </div>
                          <q-tooltip v-if="param.description">
                            {{ param.description }}
                          </q-tooltip>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'array'">
                      <div class="row">
                          <div class="col-12">
                            <q-input :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" dense  :label="param.caption"  type="text" v-model="parameters.val[param.name]"/>
                          </div>
                          <q-tooltip v-if="param.description">
                            {{ param.description }}
                          </q-tooltip>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'select'">
                      <div class="row">
                        <div class="col-12">
                           <q-select :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" map-options emit-value option-label="caption" dense :label="param.caption" :options="filterCanidates(parameters.val, param.candidates)"  v-model="parameters.val[param.name]">
                                    <template v-slot:option="{ itemProps, opt }">
                                      <q-item v-bind="itemProps">
                                        <q-item-section>
                                          <q-item-label><span v-html="opt.caption" /></q-item-label>
                                        </q-item-section>
                                        <q-tooltip>{{opt.description}}</q-tooltip>
                                      </q-item>
                                    </template>
                            </q-select>
                        </div>
                        <q-tooltip v-if="param.description">
                            {{ param.description }}
                        </q-tooltip>
                      </div>
                    </template>
                    <template  v-else-if="paramType(param.type) === 'boolean'">
                        <div class="col-12">
                           <q-checkbox :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" v-model="parameters.val[param.name]" :label="param.caption"/>
                        </div>
                        <q-tooltip v-if="param.description">
                            {{ param.description }}
                        </q-tooltip>
                    </template>
                    <template v-else-if="paramType(param.type) === 'component'">
                     <div class="row">
                        <div class="col-12">
                           <AutoForm :root="root" v-on:changed-dir="onChangedDir" :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" v-model="parameters.val[param.name]" :template="param.components"/>
                        </div>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'filepath-remote'">
                       <div class="row">
                        <div class="col-12">
                           <RemoteFileInput :root="root" v-on:changed-dir="onChangedDir" :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" v-model="parameters.val[param.name]" :label="param.caption"/>
                        </div>
                        <q-tooltip v-if="param.description">
                            {{ param.description }}
                        </q-tooltip>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'filepath-remote-mult'">
                       <div class="row">
                        <div class="col-12">
                           <RemoteFileInput :root="root" v-on:changed-dir="onChangedDir" :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" v-model="parameters.val[param.name]" :label="param.caption" :multiple="true"/>
                        </div>
                        <q-tooltip v-if="param.description">
                            {{ param.description }}
                        </q-tooltip>
                      </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'dirpath-remote'">
                       <div class="row">
                        <div class="col-12">
                           <RemoteFileInput :root="root" v-on:changed-dir="onChangedDir" :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" v-model="parameters.val[param.name]" directory :label="param.caption"/>
                        </div>
                        <q-tooltip v-if="param.description">
                            {{ param.description }}
                        </q-tooltip>
                    </div>
                    </template>
                    <template v-else-if="paramType(param.type) === 'dictionary'">
                       <div class="row">
                        <div class="col-12">
                           <StringDictionaryEditor :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)"  :title="param.caption" v-model="parameters.val[param.name]"/>
                        </div>
                        <q-tooltip v-if="param.description">
                            {{ param.description }}
                        </q-tooltip>
                    </div>
                    </template>
                    <template v-else>
                      <div class="row">
                          <div class="col-12">
                            <q-input :disable="disable || param.disabled || !conditionCheck(parameters.val, param.disable_if)" dense :label="param.caption" type="text" v-model="parameters.val[param.name]"/>
                          </div>
                          <q-tooltip v-if="param.description">
                            {{ param.description }}
                          </q-tooltip>
                      </div>
                    </template>
              </div>
          </template>
        </div>
    </div>
</template>

<script lang="ts">

import { defineComponent, onMounted, watch, reactive, computed} from 'vue';
import lodash from 'lodash';
import { conditionCheck, conditionMatches } from 'src/utils';
import RemoteFileInput from 'src/components/RemoteFileInput.vue';
import StringDictionaryEditor from 'src/components/StringDictionaryEditor.vue';

function paramType(from: string): string {
  const typemap: Record<string, string> = {
    'number' : 'number',
    'float' : 'number',
    'integer' : 'number',
    'string' : 'string',
    'list' : 'select',
    'select':'select',
    'boolean':'boolean',
    'filepath-remote':'filepath-remote',
    'filepath-remote-mult':'filepath-remote-mult',
    'dirpath-remote':'dirpath-remote',
    'component':'component',
    'checkbox':'boolean',
    'array' : 'array',
    'dictionary': 'dictionary',
    'file': 'filepath-remote',
    'directory': 'dirpath-remote',
    'object-array': 'index-list'
  }
  return typemap[from];
}
export default defineComponent({
  props: {
    modelValue: {
      type: Object,
      default: () => ({})
    },
    template : {
      type: Object,
      default: () => ({})
    },
    disable : {
      type: Boolean,
      default: false
    },
    root: {
      type: String,
      default: '/'
    }
  },
  components: {
    RemoteFileInput,
    StringDictionaryEditor
  },
  setup (props, ctx) {
    const parameters = reactive<any>({val: null});
    const currentTemplate = computed(() => props.template);
    const model_computed = computed(() => props.modelValue);
    // A select whose options depend on other fields (candidate-level `if:`) can be left holding a
    // value that is no longer offered, e.g. MULTI_SHELL_Estimate model 'dti' after tool -> amico.
    // Reset it to its default if that is offered, else to the first offered option. Repeat, since
    // one reset can change what another select offers.
    function reconcileSelects(): boolean {
      if (!parameters.val || !props.template) return false;
      let changed = false;
      for (let pass = 0; pass < 10; pass += 1) {
        let passChanged = false;
        lodash.forEach(props.template, (param: any) => {
          if (paramType(param.type) !== 'select' || !Array.isArray(param.candidates)) return;
          if (!param.candidates.some((c: any) => c && typeof c === 'object' && 'if' in c)) return;
          const offered = filterCanidates(parameters.val, param.candidates).map((c: any) => (c && typeof c === 'object' ? c.value : c));
          if (offered.length === 0) return;
          const current = parameters.val[param.name];
          if (offered.some((v) => conditionMatches(v, current))) return;
          parameters.val[param.name] = offered.some((v) => conditionMatches(v, param.default_value)) ? param.default_value : offered[0];
          passChanged = true;
        });
        if (!passChanged) break;
        changed = true;
      }
      return changed;
    }
    // Index lists (type object-array, e.g. MANUAL_Exclude gradientsToExclude): an emptied field is an
    // empty list, not '' (the backend does int('') on it).
    function normalizeIndexLists(): boolean {
      if (!parameters.val || !props.template) return false;
      let changed = false;
      lodash.forEach(props.template, (param: any) => {
        if (paramType(param.type) !== 'index-list') return;
        const v = parameters.val[param.name];
        if (typeof v === 'string' && v.trim() === '') {
          parameters.val[param.name] = [];
          changed = true;
        }
      });
      return changed;
    }
    function cleanIndexList(name: string) {
      const v = parameters.val?.[name];
      if (typeof v !== 'string') return;
      const parts = v.split(',').map((x) => x.trim()).filter((x) => x !== '');
      parameters.val[name] = parts.length > 0 ? parts.join(',') : [];
    }
    function validIndexList(v: any) {
      if (v === null || v === undefined || Array.isArray(v)) return true;
      const parts = String(v).split(',').map((x) => x.trim()).filter((x) => x !== '');
      return parts.every((x) => /^\d+$/.test(x)) || 'Only non-negative whole numbers separated by commas';
    }
    watch(parameters, (nv) => {
      // Fixing a value re-triggers this watcher, which then emits the corrected parameters.
      if (normalizeIndexLists() || reconcileSelects()) return;
      ctx.emit('update:modelValue', nv.val);
      ctx.emit('changedParam', nv.val);
    });
    watch(model_computed,(nv) => {
      parameters.val = nv;
    });
    function onDev() {
      console.log(parameters.val);
    }
    function onChangedDir(ev: string) {
      ctx.emit('changed-dir', ev);
    }
    // Keep a select option only if all of its `if:` conditions hold (same rules as field-level `if:`).
    function filterCanidates(all_params: Record<string, any>, options: any[]) {
      return lodash.filter(options, (opt: any) => !(opt && typeof opt === 'object' && 'if' in opt) || conditionCheck(all_params, opt.if));
    }

    watch(currentTemplate, () => {
      console.log(parameters.val);
      parameters.val = props.modelValue;
    });
    onMounted(async () => {
      parameters.val = props.modelValue;
    });
    return {
      parameters,
      onDev,
      conditionCheck,
      paramType,
      cleanIndexList,
      validIndexList,
      onChangedDir,
      filterCanidates,

    };
  }
});

</script>
