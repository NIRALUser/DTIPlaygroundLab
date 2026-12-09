// Batch Dashboard: open the fixture batch, a dataset dialog, and the cohort QC charts.
import { test, expect, openRoute, expand, itemHeader, expectBodyCellsFilled } from './support/test';
import { PATHS } from './support/paths';

test('batch dashboard with dataset dialog and cohort QC', async ({ page }) => {
  await openRoute(page, '/batch');
  await page.getByLabel(/^Batch output folder/).fill(PATHS.batch);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page).toHaveURL(/[?&]dir=/);

  const datasetsTab = page.getByRole('tab', { name: /^Datasets \(\d+\)/ });
  await expect(datasetsTab).toBeVisible();
  const rows = page.locator('.q-tab-panels, .q-page').locator('.q-table tbody tr');
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(1);
  await expectBodyCellsFilled(page.locator('.q-page .q-table').first(), 'datasets table');

  // dataset dialog
  const firstId = (await rows.first().locator('td').first().innerText()).trim();
  await rows.first().click();
  const dialog = page.locator('.q-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.text-h6')).toHaveText(firstId);
  await expectBodyCellsFilled(dialog.locator('.q-markup-table').first(), 'dataset dialog: status');
  for (const t of ['Logs', 'Protocol', 'Inputs', 'QC', 'Status']) {
    await dialog.getByRole('tab', { name: t, exact: true }).click();
    await page.waitForLoadState('networkidle');
  }
  await dialog.getByRole('button').filter({ hasText: 'close' }).click();
  await expect(dialog).toBeHidden();

  // cohort QC: charts of batch/qc_table.tsv
  await page.getByRole('tab', { name: 'Cohort QC' }).click();
  await expect(page.locator('.q-page svg').first()).toBeVisible();

  // the other tabs render too
  await page.getByRole('tab', { name: 'QC table' }).click();
  await expectBodyCellsFilled(page.locator('.q-page .q-table').first(), 'QC table (batch/qc_table.tsv)');
  await page.getByRole('tab', { name: /^Skipped/ }).click();
  await page.getByRole('tab', { name: 'SLURM' }).click();
  await expect(page.locator('pre.file')).toContainText(/#SBATCH|sbatch|#!/);
  await page.waitForLoadState('networkidle');
});

test('batch dataset dialog: inputs and QC tables', async ({ page }) => {
  await openRoute(page, `/batch?dir=${encodeURIComponent(PATHS.batchQc)}`);
  const rows = page.locator('.q-page .q-table tbody tr');
  await rows.filter({ hasText: 'sub-9007_ses-60mo' }).first().click();
  const dialog = page.locator('.q-dialog');
  await expect(dialog.locator('.text-h6')).toHaveText('sub-9007_ses-60mo');
  await expectBodyCellsFilled(dialog.locator('.q-markup-table').first(), 'dataset dialog: status');

  await dialog.getByRole('tab', { name: 'Inputs', exact: true }).click();
  await expectBodyCellsFilled(dialog.locator('.q-markup-table').first(), 'dataset dialog: inputs');

  // QC tab: QC results of the dataset folder, with the motion table
  await dialog.getByRole('tab', { name: 'QC', exact: true }).click();
  const motion = dialog.locator('#qc-section-motion');
  await expand(motion.locator('> .q-expansion-item__container > .q-item'));
  await expand(itemHeader(motion, 'Motion per volume'));
  await expect(motion.locator('svg').first()).toBeVisible();
  await expand(itemHeader(motion, 'Table'));
  await expectBodyCellsFilled(motion.locator('.qc-table').first(), 'dataset dialog: QC motion table');

  const image = dialog.locator('#qc-section-image');
  await expand(image.locator('> .q-expansion-item__container > .q-item'));
  await expand(itemHeader(image, 'Image QC summary (raw / preprocessed)'));
  await expectBodyCellsFilled(image.locator('.q-markup-table').first(), 'dataset dialog: image QC summary');
  await page.waitForLoadState('networkidle');
});

test('batch dashboard of a folder without a batch shows an error banner', async ({ page }) => {
  await openRoute(page, `/batch?dir=${encodeURIComponent(PATHS.qc)}`);
  await expect(page.locator('.q-banner.bg-red-1')).toBeVisible();
});
