// Every route of src/router/routes.ts loads (lazy chunk, mount, first API calls) without page or console errors.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect, openRoute } from './support/test';

// route -> text the page shows once mounted
const ROUTES: { path: string; text: RegExp }[] = [
  { path: '/', text: /DMRI Prep/ },
  { path: '/docs', text: /DTIPlayground|Documentation/i },
  { path: '/dmriatlasbuilder', text: /Atlas/i },
  { path: '/dmriprep', text: /Protocol|Pipeline/i },
  { path: '/dmriviewer', text: /DWI Viewer/ },
  { path: '/dmrivolumeselector', text: /Dwi Volume Selector/ },
  { path: '/dmrifiberprofile', text: /Protocol|Pipeline/i },
  { path: '/qc', text: /QC results/ },
  { path: '/batch', text: /Batch dashboard/ },
  { path: '/commands', text: /Command builder/ },
  { path: '/protocols/compare', text: /Protocol comparison/ },
  { path: '/processes', text: /Process/i },
  { path: '/moduleeditor', text: /Module/i },
];

test('the route list covers src/router/routes.ts', () => {
  const src = readFileSync(fileURLToPath(new URL('../../src/router/routes.ts', import.meta.url)), 'utf8')
    .replace(/^\s*\/\/.*$/gm, '');
  const paths = [...src.matchAll(/path:\s*'([^']*)'/g)].map((m) => m[1])
    .filter((p) => p !== '/:catchAll(.*)*')
    .map((p) => (p === '' ? '/' : p));
  expect([...new Set(paths)].sort()).toEqual(ROUTES.map((r) => r.path).sort());
});

for (const r of ROUTES) {
  test(`route ${r.path} loads`, async ({ page }) => {
    await openRoute(page, r.path);
    await expect(page.locator('.q-page-container')).toContainText(r.text);
  });
}

test('unknown route shows the 404 page', async ({ page }) => {
  await openRoute(page, '/no-such-page');
  await expect(page.getByText('Oops. Nothing here...')).toBeVisible();
});
