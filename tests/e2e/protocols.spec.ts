// Protocol Compare with two fixture protocol files (B = A with io.num_threads and one INTERLACE_Check parameter changed).
import { test, expect, openRoute } from './support/test';
import { PATHS } from './support/paths';

test('protocol comparison of two files', async ({ page }) => {
  await openRoute(page, '/protocols/compare');
  await page.getByLabel(/^A \(old\)/).fill(PATHS.protocolA);
  await page.getByLabel(/^B \(new\)/).fill(PATHS.protocolB);
  const compare = page.getByRole('button', { name: 'Compare' });
  if (await compare.isEnabled()) await compare.click();
  await expect(page).toHaveURL(/[?&]a=.*[?&]?b=/);

  await expect(page.getByText('1 changed', { exact: true })).toBeVisible();
  await expect(page.getByText('0 added', { exact: true })).toBeVisible();
  await expect(page.getByText('0 removed', { exact: true })).toBeVisible();
  const page_ = page.locator('.protocol-compare');
  await expect(page_).toContainText('Execution (io)');
  await expect(page_.locator('tr', { hasText: 'num_threads' }).first()).toContainText('8');
  await expect(page_).toContainText('INTERLACE_Check');
  await expect(page_.locator('tr', { hasText: 'correlationThresholdGradient' }).first()).toContainText('0.8');

  // swap A and B
  await page.locator('.q-btn', { has: page.locator('i', { hasText: 'swap_horiz' }) }).click();
  await expect(page.locator('.protocol-compare tr', { hasText: 'num_threads' }).first()).toContainText('5');
  await page.waitForLoadState('networkidle');
});

test('protocol comparison of a missing file shows an error', async ({ page }) => {
  await openRoute(page, `/protocols/compare?a=${encodeURIComponent(PATHS.protocolA)}&b=${encodeURIComponent(`${PATHS.protocolA}.missing`)}`);
  await expect(page.locator('.protocol-compare .text-negative').first()).toBeVisible();
});
