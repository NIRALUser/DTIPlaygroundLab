// Command Builder: fill a field, see the command, and save / replace / load / delete a preset ($q.dialog: needs the
// Quasar Dialog plugin).
import { test, expect, openRoute, dialog } from './support/test';

test('command builder builds a command and manages presets', async ({ page }) => {
  await openRoute(page, '/commands?tool=dmriprep&command=bids');
  const command = page.locator('pre.command');
  await expect(command).toContainText('dmriprep');
  await expect(command).toContainText('bids');

  // a positional field and an option
  await page.getByLabel('bids_dir *').fill('/data/e2e_bids');
  await expect(command).toContainText('/data/e2e_bids');
  const threads = page.getByLabel(/^--num-threads/);
  if (!(await threads.isVisible())) await page.getByText(/^Advanced options/).click();
  await threads.fill('7');
  await expect(command).toContainText(/--num-threads[ =]7/);

  // Save as… (prompt dialog)
  const saveAs = page.getByRole('button', { name: /Save as/ });
  await saveAs.click();
  let d = dialog(page, 'Save preset');
  await expect(d).toBeVisible();
  await d.locator('input').fill('e2e preset');
  await d.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('Preset "e2e preset" saved')).toBeVisible();
  await expect(d).toBeHidden();

  // Save as… the same name: replace confirmation
  await saveAs.click();
  d = dialog(page, 'Save preset');
  await expect(d.locator('input')).toHaveValue('e2e preset');
  await d.getByRole('button', { name: 'OK' }).click();
  d = dialog(page, 'Replace the preset "e2e preset"?');
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'OK' }).click();
  await expect(d).toBeHidden();

  // change the field, load the preset back
  await threads.fill('3');
  await expect(command).toContainText(/--num-threads[ =]3/);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(threads).toHaveValue('7');
  await expect(command).toContainText(/--num-threads[ =]7/);

  // Delete (confirmation dialog)
  await page.getByRole('button', { name: 'Delete' }).click();
  d = dialog(page, 'Delete the preset "e2e preset"');
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'OK' }).click();
  await expect(d).toBeHidden();
  await expect(page.getByText('No preset of dmriprep bids yet')).toBeVisible();
});

test('command builder: cancel keeps the preset', async ({ page }) => {
  await openRoute(page, '/commands?tool=dmrifiberprofile');
  await expect(page.locator('pre.command')).toContainText('dmrifiberprofile');
  await page.getByRole('button', { name: /Save as/ }).click();
  const save = dialog(page, 'Save preset');
  await save.locator('input').fill('keep');
  await save.getByRole('button', { name: 'OK' }).click();
  await expect(save).toBeHidden();
  await page.getByRole('button', { name: 'Delete' }).click();
  const del = dialog(page, 'Delete the preset "keep"');
  await del.getByRole('button', { name: 'Cancel' }).click();
  await expect(del).toBeHidden();
  await expect(page.getByRole('button', { name: 'Load', exact: true })).toBeEnabled();
});
