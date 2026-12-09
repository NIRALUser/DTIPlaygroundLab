// Information about the DTIPlayground server (GET /api/v1/app), loaded once, and which UI features
// its version supports.
import { defineStore } from 'pinia';
import { useClientStore } from './dtiplayground';

// Feature -> minimum backend (dtiplayground) version, from DTIPlayground's CHANGELOG.md.
export const FEATURE_MIN_VERSIONS: Record<string, string> = {
  // dmriprep bids / run-batch output folder (batch/manifest.tsv, status.tsv, qc_table.tsv) and the
  // dmrifiberprofile datasheet batch/fiberprofile_datasheet.csv (group / batch-report): v0.7.20
  'batch-folder': '0.7.20',
  // dmrifiberprofile QC and analysis tools (qc-registration, qc-profiles, gather, impute, ...): v0.7.0
  'fiberprofile-qc-tools': '0.7.0',
};

// Numeric comparison of dotted versions ('0.9.16' > '0.9.2'); a leading 'v' and non-numeric
// suffixes ('0.9.1rc1', '0.9.1.dev0') are ignored, missing parts count as 0.
// Returns <0, 0 or >0. A version that can't be parsed compares lowest.
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): number[] | null => {
    const m = String(v ?? '').trim().replace(/^v/i, '').match(/^\d+(\.\d+)*/);
    return m ? m[0].split('.').map((x) => Number(x)) : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return (pa ? 1 : 0) - (pb ? 1 : 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

let pending: Promise<void> | null = null;

export const useBackendInfo = defineStore('backendInfo', {
  state: () => ({
    version: null as string | null,
    hostname: null as string | null,
    configDir: null as string | null,
    homeDir: null as string | null,
    loaded: false,
    error: null as string | null,
  }),
  getters: {
    // True if the loaded backend is at least the version the feature needs. False while not loaded,
    // and for features not in FEATURE_MIN_VERSIONS.
    supports: (state) => (feature: string): boolean => {
      const min = FEATURE_MIN_VERSIONS[feature];
      if (!min || !state.version) return false;
      return compareVersions(state.version, min) >= 0;
    },
  },
  actions: {
    // Loads the information once; later calls return at once (or wait for the running request).
    // force reloads it.
    async load(force = false): Promise<void> {
      if (this.loaded && !force) return;
      if (pending && !force) return pending;
      let run: Promise<void> | null = null;
      run = (async () => {
        try {
          const client: any = await useClientStore().client;
          const res: any = await client.getAppInfo();
          const d = res?.data ?? {};
          this.version = d.version ?? null;
          this.hostname = d.hostname ?? null;
          this.configDir = d.config_dir ?? null;
          this.homeDir = d.home_dir ?? null;
          this.error = null;
          this.loaded = true;
        } catch (e: any) {
          this.error = e?.response?.data?.msg ?? e?.message ?? 'Connection Error';
        } finally {
          if (pending === run) pending = null;
        }
      })();
      pending = run;
      return run as Promise<void>;
    },
  },
});
