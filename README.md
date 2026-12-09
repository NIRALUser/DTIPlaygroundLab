# DTIPlaygroundLab

The web interface of [DTIPlayground](https://github.com/NIRALUser/DTIPlayground) (`dmriplayground serve`).
It is a Vue 3 + Quasar single-page app. The DTIPlayground Python package serves it together with its REST API
(`/api/v1`). The built app is shipped inside DTIPlayground as `dtiplayground/api/static/spa/spa.zip`.

## Pages

| Page | Route | What it does |
|---|---|---|
| DMRI Prep, Fiber Profile | `/dmriprep`, `/dmrifiberprofile` | Edit protocols and run the pipeline on the server, with a searchable live log and links to the QC Results and the tract viewer |
| Atlas Builder | `/dmriatlasbuilder` | Configure and run the DTI atlas builder |
| QC Results | `/qc?dir=<folder>` | QC of a run, a batch dataset or the fiber profiles: eddy motion, image QC, DTI fit, denoising/Gibbs, registration QC, profile QC, profiles against the age-binned norm, logs. Large tables and logs are read in parts |
| Batch Dashboard | `/batch` | Status, logs (SLURM tasks included), group QC table and Cohort QC charts of a `dmriprep bids` / `run-batch` output folder (read-only) |
| Command Builder | `/commands` | Forms for the dmriprep batch commands and the fiber profile tools, built from their own command line options, giving a local or SLURM (`sbatch`) command. Named presets; can be filled from an existing `batch.yml` |
| Protocol Compare | `/protocols/compare?a=<file>&b=<file>` | Differences between two protocol files, module by module |
| DMRI Viewer | `/dmriviewer?tab=dwi&file=<image>` or `?tab=tract&folder=<dir>` | DWI slices and fiber tracts (vtk.js, loaded only for the tract view; reads `.vtp` and legacy `.vtk`) |
| Volume Selector | `/dmrivolumeselector` | Pick DWI volumes to exclude; can suggest volumes from the QC of a dmriprep run |
| Running Processes | `/processes` | Runs started from the web UI, which can be cancelled there |
| Module Editor, Docs | `/moduleeditor`, `/docs` | Edit user modules; DTIPlayground README |

Server folders are read through the API, so every path is a path on the server.

## Requirements

- Node 22 (≥ 22.22.2; see `.nvmrc`). With [nvm](https://github.com/nvm-sh/nvm): `nvm install 22`, then `nvm use` in this folder.
  `deploy.sh` switches to it by itself, even when the nvm default is another version.
- npm. After cloning, pulling, or switching to a branch with a different `package-lock.json`, run `npm ci`.
  Its postinstall step (`quasar prepare`) generates `.quasar/`, which the type check and lint need.

## Development

```bash
nvm use
npm ci
npm run dev          # http://localhost:9000 (hot reload)
```

In development mode the app talks to the API at `http://localhost:6543` (`src/environments.ts`), so start a
DTIPlayground server there (`dmriplayground serve --host 127.0.0.1 -p 6543`). In the built app the API is the server
that serves the page.

## Checks

```bash
npm run lint         # ESLint (0 errors expected)
npm run typecheck    # vue-tsc on .ts and .vue files
npm test             # unit tests (vitest, tests/**/*.test.ts)
npx quasar build && npm run test:e2e   # browser smoke tests (Playwright, mocked API, tests/e2e)
```

The first e2e run needs a browser: `npx playwright install chromium`. The e2e tests can also run against a live
test server; see the top of `playwright.config.ts`. Use a spare port for that, not the port of a server people use.

CI (`.github/workflows/ci.yml`) runs all of these on every push and pull request.

## Build and deploy

```bash
npm run build        # output in dist/spa
npm run deploy       # ./deploy.sh
```

`deploy.sh`:
1. regenerates the Command Builder forms (`src/data/command-schemas.json`) from the installed DTIPlayground, if
   `python` can import `dtiplayground` (`scripts/generate_command_schemas.py`)
2. builds with Node 22
3. writes a fresh `spa.zip` into `/tools/devel/linux/DTI/DTIPlayground/dtiplayground/api/static/spa/` (edit
   `target_dir` for another DTIPlayground checkout)

The server unpacks `spa.zip` when it starts, so restart `dmriplayground serve` after a deploy.

## Layout

- `src/pages`, `src/components`: pages and components (`src/components/qc`, `src/components/batch`: QC and batch views)
- `src/pipeline`: the shared run page, store and run monitor of DMRI Prep and Fiber Profile
- `src/qc`, `src/batch`, `src/commands`, `src/protocols`: data logic (parsers, discovery, charts, command forms, protocol diff), unit-tested
- `src/api`: API client and read-only file helpers (listing, text, tables, HTTP range reads)
- `src/stores`: Pinia stores
- `tests`: unit tests and fixtures (synthetic data only); `tests/e2e`: browser tests
