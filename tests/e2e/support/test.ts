// The test object of the smoke tests: every test runs with the mocked API (unless E2E_BASE_URL is set) and fails on
// uncaught page errors, console errors, failed app assets (e.g. a missing lazy chunk) and API requests the mock
// does not answer. Known harmless messages are allowed explicitly (KNOWN_HARMLESS, or errors.allow() in a test).
import { test as base, expect, Locator, Page } from '@playwright/test';
import { installMockApi, MockApi } from './mockApi';

export const LIVE = !!process.env.E2E_BASE_URL;

// Console errors that are not failures:
const KNOWN_HARMLESS: { re: RegExp; why: string }[] = [
  // The browser logs every HTTP error response of fetch/XHR. The app reads optional files with readTextOrNull /
  // listDirOrEmpty (missing ones answer 500, like the backend), so failed API responses are expected; failures
  // of the app's own assets are caught separately (see 'response' below).
  { re: /^Failed to load resource: the server responded with a status of \d+/, why: 'API error responses (optional files)' },
];

export class ErrorLog {
  readonly messages: string[] = [];
  private allowed: RegExp[] = [];
  allow(re: RegExp) { this.allowed.push(re); }
  add(kind: string, text: string, url = '') {
    // only for API URLs: a failed app asset is an error
    if (kind === 'console' && KNOWN_HARMLESS.some((h) => h.re.test(text)) && /\/api\/v1\//.test(url)) return;
    if (this.allowed.some((re) => re.test(text))) return;
    this.messages.push(`[${kind}] ${text}${url ? ` (${url})` : ''}`);
  }
}

function watch(page: Page, log: ErrorLog, baseURL: string) {
  page.on('pageerror', (e) => log.add('pageerror', `${e.name}: ${e.message}\n${e.stack ?? ''}`));
  page.on('console', (m) => {
    if (m.type() === 'error') log.add('console', m.text(), m.location()?.url ?? '');
  });
  const origin = new URL(baseURL).origin;
  page.on('response', (r) => {
    const u = r.url();
    if (u.startsWith(origin) && !u.includes('/api/v1/') && r.status() >= 400) log.add('asset', `HTTP ${r.status()} ${u}`);
  });
  page.on('requestfailed', (r) => {
    const u = r.url();
    // aborted API downloads (streams cancelled on purpose) are fine
    if (u.startsWith(origin) && !u.includes('/api/v1/')) log.add('asset', `request failed: ${r.failure()?.errorText} ${u}`);
  });
}

export const test = base.extend<{ errors: ErrorLog; api: MockApi | null }>({
  api: [async ({ page }, use) => {
    await use(LIVE ? null : await installMockApi(page));
  }, { auto: true }],
  errors: [async ({ page, api, baseURL }, use, testInfo) => {
    const log = new ErrorLog();
    watch(page, log, baseURL as string);
    await use(log);
    if (api && api.requests.length) await testInfo.attach('api-requests', { body: api.requests.join('\n'), contentType: 'text/plain' });
    expect(log.messages, 'page errors / console errors / failed assets').toEqual([]);
    if (api) expect(api.unhandled, 'API requests without a mock (add them to tests/e2e/support/mockApi.ts)').toEqual([]);
  }, { auto: true }],
});

export { expect };

// Open a route of the SPA (hash router) and wait until the layout and the page are shown and the API is quiet.
export async function openRoute(page: Page, path: string) {
  await page.goto(`/#${path}`);
  await expect(page.locator('#q-app > *').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

// Expand a q-expansion-item (its header .q-item) unless it is open already.
export async function expand(header: Locator) {
  await expect(header).toBeVisible();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
}

// Header of the expansion item labelled `label` inside `scope`.
export function itemHeader(scope: Locator, label: string): Locator {
  return scope.locator('.q-item').filter({ has: scope.page().getByText(label, { exact: true }) }).last();
}

// The open dialog (Quasar keeps a closing dialog in the DOM for its transition) that shows `text`.
export function dialog(page: Page, text: string | RegExp): Locator {
  return page.getByRole('dialog').filter({ hasText: text });
}

// The body of a table (q-table / q-markup-table) shows values: its first row has cells and most of them have text.
// (Catches body cells that render empty, e.g. a QTd that cannot resolve its column.)
export async function expectBodyCellsFilled(table: Locator, what = 'table') {
  const row = table.locator('tbody tr').first();
  await expect(row, `${what}: body row`).toBeVisible();
  await expect(async () => {
    const texts = (await row.locator('td').allInnerTexts()).map((t) => t.trim());
    expect(texts.length, `${what}: body cells of the first row`).toBeGreaterThan(1);
    const filled = texts.filter((t) => t !== '').length;
    expect(filled, `${what}: non-empty body cells of the first row (${JSON.stringify(texts)})`)
      .toBeGreaterThanOrEqual(Math.ceil(texts.length / 2));
  }).toPass({ timeout: 10_000 });
}
