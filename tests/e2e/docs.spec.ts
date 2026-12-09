// Documentation page: the README served by the backend, and the note shown when the server has none.
import { test, expect, openRoute, LIVE } from './support/test';

test('docs page shows the README served by the backend', async ({ page }) => {
  test.skip(LIVE, 'the README depends on the server installation');
  await openRoute(page, '/docs');
  await expect(page.locator('.markdown-body')).toContainText('README served by the e2e API mock');
  await expect(page.locator('.docs-readme-unavailable')).toHaveCount(0);
});

// An installed backend (pip/conda) has no README.md next to the package: get-readme answers HTTP 500.
test('docs page links to the README on GitHub when the server has none', async ({ page, api }) => {
  test.skip(!api, 'needs the mocked API');
  api!.failWith('/files/get-readme',
    "[Errno 2] No such file or directory: '/opt/conda/lib/python3.11/site-packages/README.md'");
  await openRoute(page, '/docs');
  const note = page.locator('.docs-readme-unavailable');
  await expect(note).toBeVisible();
  await expect(note).toContainText("The README isn't available on this server");
  await expect(note.getByRole('link', { name: 'DTIPlayground README' }))
    .toHaveAttribute('href', 'https://github.com/NIRALUser/DTIPlayground#readme');
  // the errors fixture checks that there was no page error or console error
});
