// Mocked DTIPlayground API for the browser smoke tests: every request to /api/v1/** is answered here (page.route),
// with the payloads of the Flask backend (dtiplayground/api/application.py: {request_id, data} envelopes,
// {msg, request_id, status_code} errors with HTTP 500).
//
// Files: the server file system is the real one, restricted to this checkout's tests/ folder (FIXTURE_ROOT), so that
// the same absolute paths work in the mocked and the live mode. Folders above it list only the way down to it;
// anything else is treated as missing (like the backend, a missing folder lists only '..').
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { FIXTURE_ROOT } from './paths';

const API_FIXTURES = fileURLToPath(new URL('../fixtures/api/', import.meta.url));

export const APP_INFO = { version: '0.9.19', home_dir: '/home/e2e', config_dir: '/home/e2e/.niral-dti', hostname: 'e2e-host' };

const README = '# DTIPlayground\n\nREADME served by the e2e API mock.\n\n## Usage\n\n```\ndmriprep run -i dwi.nrrd -o out\n```\n';

let requestCounter = 0;
const requestId = () => `e2e-${(requestCounter += 1)}`;

function inRoot(p: string): boolean {
  return p === FIXTURE_ROOT || p.startsWith(`${FIXTURE_ROOT}/`);
}
function isAncestorOfRoot(p: string): boolean {
  return p === '/' || FIXTURE_ROOT.startsWith(`${p.replace(/\/+$/, '')}/`);
}
function normalizeServerPath(p: string): string {
  const n = posix.normalize(p || '/');
  return n.length > 1 ? n.replace(/\/+$/, '') : n;
}
function realFile(p: string): string | null {
  const n = normalizeServerPath(p);
  if (!inRoot(n) || !existsSync(n)) return null;
  return statSync(n).isFile() ? n : null;
}

interface ListEntry { path: string; is_dir: boolean; name: string; is_real: boolean }

// ApplicationAPI.browseDirectory: '..' first, then folders, then files, each sorted by name.
export function listDirectory(path: string): ListEntry[] {
  const p = normalizeServerPath(path);
  const parent = p === '/' ? '/' : (posix.dirname(p) || '/');
  const out: ListEntry[] = [{ path: parent, is_dir: true, name: '..', is_real: false }];
  const entries: ListEntry[] = [];
  if (inRoot(p) && existsSync(p) && statSync(p).isDirectory()) {
    for (const name of readdirSync(p)) {
      const full = posix.join(p, name);
      entries.push({ path: full, is_dir: statSync(full).isDirectory(), name, is_real: true });
    }
  } else if (isAncestorOfRoot(p)) {
    const rest = FIXTURE_ROOT.slice(p === '/' ? 1 : p.length + 1);
    const name = rest.split('/')[0];
    entries.push({ path: posix.join(p, name), is_dir: true, name, is_real: true });
  }
  entries.sort((a, b) => (Number(!a.is_dir) - Number(!b.is_dir)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return out.concat(entries);
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
function ok(route: Route, data: unknown) {
  return json(route, { request_id: requestId(), data });
}
function fail(route: Route, msg: string) {
  return json(route, { msg, request_id: requestId(), status_code: 500 }, 500);
}

function apiFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(API_FIXTURES, `${name}.json`), 'utf8'));
}

// /api/v1/download: the raw file, with HTTP Range support (werkzeug send_file).
function download(route: Route, path: string) {
  const file = realFile(path);
  if (!file) return fail(route, `There is no such file: ${path}`);
  const bytes = readFileSync(file);
  const total = bytes.length;
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename=${posix.basename(file)}`,
    'Accept-Ranges': 'bytes',
  };
  const range = route.request().headers().range;
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (m) {
    let start: number;
    let end: number;
    if (m[1] === '') { // suffix range: the last n bytes
      start = Math.max(0, total - Number(m[2]));
      end = total - 1;
    } else {
      start = Number(m[1]);
      end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
    }
    if (total === 0 || start >= total || start > end) {
      return route.fulfill({ status: 416, headers: { ...headers, 'Content-Range': `bytes */${total}` }, body: '' });
    }
    const part = bytes.subarray(start, end + 1);
    return route.fulfill({ status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': String(part.length) }, body: part });
  }
  return route.fulfill({ status: 200, headers: { ...headers, 'Content-Length': String(total) },
    body: route.request().method() === 'HEAD' ? '' : bytes });
}

// Answers one request instead of the default mock (see MockApi.override).
export type MockHandler = (route: Route, url: URL) => unknown;

export interface MockApi {
  // API requests nothing here answers (answered 501): a test fails on them unless it allows them.
  unhandled: string[];
  // every API request (method and path), for debugging
  requests: string[];
  // Per-test override: answer `method path` (path below /api/v1, e.g. '/files/get-readme') with handler. Later
  // overrides of the same request replace earlier ones. Call it before the page makes the request.
  override(method: string, path: string, handler: MockHandler): void;
  // Override shortcut: answer `GET path` with the backend's HTTP 500 error envelope.
  failWith(path: string, msg: string): void;
}

export async function installMockApi(page: Page): Promise<MockApi> {
  const overrides = new Map<string, MockHandler>();
  const state: MockApi = {
    unhandled: [],
    requests: [],
    override(method, path, handler) { overrides.set(`${method.toUpperCase()} ${path}`, handler); },
    failWith(path, msg) { overrides.set(`GET ${path}`, (route) => fail(route, msg)); },
  };
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const path = url.pathname.replace(/^.*?\/api\/v1/, '');
    const q = (k: string) => url.searchParams.get(k) ?? '';
    state.requests.push(`${method} ${path}`);
    const override = overrides.get(`${method} ${path}`);
    if (override) return override(route, url);

    if (method === 'GET' || method === 'HEAD') {
      switch (path) {
        case '/app': return ok(route, APP_INFO);
        case '/version': return ok(route, { version: '0.0.1' });
        case '/process': return ok(route, []);
        case '/files': return ok(route, listDirectory(q('root_dir') || '/'));
        case '/files/get-text-whole': {
          const file = realFile(q('path'));
          return file ? ok(route, readFileSync(file, 'utf8')) : fail(route, `[Errno 2] No such file or directory: '${q('path')}'`);
        }
        case '/files/get-text': {
          const file = realFile(q('path'));
          if (!file) return fail(route, `[Errno 2] No such file or directory: '${q('path')}'`);
          // content.readlines()[last_line:-1]
          const lines = readFileSync(file, 'utf8').split(/(?<=\n)/);
          return ok(route, lines.slice(Number(q('last_line') || 0), -1));
        }
        case '/files/get-readme': return ok(route, README);
        case '/file-url': case '/files/file-url':
          return ok(route, { download_url: url.toString().replace(/\/file-url/, '/download').replace('/files/download', '/download') });
        case '/download': return download(route, q('path'));
        case '/dmriprep': return ok(route, apiFixture('dmriprep'));
        case '/dmrifiberprofile': return ok(route, apiFixture('dmrifiberprofile'));
        case '/dmriatlasbuilder': return ok(route, apiFixture('dmriatlasbuilder'));
        default: break;
      }
    }
    state.unhandled.push(`${method} ${path}${url.search}`);
    return json(route, { msg: `not mocked in the e2e tests: ${method} ${path}`, request_id: requestId(), status_code: 501 }, 501);
  });
  return state;
}
