// DMRI Viewer (tract tab: lazy vtk.js chunk) and Volume Selector.
import { test, expect, openRoute } from './support/test';

test('tract viewer tab loads the vtk.js chunk', async ({ page, errors }) => {
  // vtk.js can't get a WebGL context in some headless environments; the viewer then shows a notification.
  errors.allow(/WebGL|webgl|GL_INVALID|GPU stall/i);
  await openRoute(page, '/dmriviewer');
  const scripts: string[] = [];
  page.on('response', (r) => {
    if (r.request().resourceType() === 'script' && r.ok()) scripts.push(new URL(r.url()).pathname);
  });
  await page.getByRole('tab', { name: /Tract Viewer/ }).click();
  await expect(page.getByRole('button', { name: /Open from server/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
  // geometry.ts (vtk.js) is imported on mount: wait for the view controls (shown once the Geometry exists) or the
  // "cannot start" message
  const started = page.getByText('Representation', { exact: true });
  const failed = page.getByText(/Cannot start the tract viewer/);
  await expect(started.or(failed).first()).toBeVisible({ timeout: 20_000 });
  expect(scripts.some((s) => /TractViewer/.test(s)), `lazy chunks loaded: ${scripts.join(', ')}`).toBe(true);
  expect(scripts.some((s) => /geometry/i.test(s)), `lazy chunks loaded: ${scripts.join(', ')}`).toBe(true);
  // (the render window and its WebGL canvas are only made when a file is loaded)
  if (await failed.isVisible()) test.info().annotations.push({ type: 'note', description: 'the tract viewer could not start' });
  else {
    // before a file is loaded, "Color By" shows the solid colour option, not its raw value ':'
    const colorBy = page.locator('.q-select').filter({ hasText: 'Color By' });
    await expect(colorBy).toContainText('Solid color');
    await expect(colorBy.locator('.q-field__native')).not.toHaveText(':');
  }

  // back to the DWI tab
  await page.getByRole('tab', { name: /DWI Viewer/ }).click();
  await page.waitForLoadState('networkidle');
});

test('volume selector page loads', async ({ page }) => {
  await openRoute(page, '/dmrivolumeselector');
  await expect(page.getByRole('tab', { name: /Dwi Volume Selector/ })).toBeVisible();
  await expect(page.locator('.q-tab-panel').first()).toBeVisible();
});
