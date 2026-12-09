// QC Results: open fixture folders and show their sections and tables.
import { test, expect, openRoute, expand, itemHeader, expectBodyCellsFilled } from './support/test';
import { PATHS } from './support/paths';
import type { Locator } from '@playwright/test';

const sectionHeader = (s: Locator) => s.locator('> .q-expansion-item__container > .q-item');

test('QC results of qc-registration / qc-profiles tables', async ({ page }) => {
  await openRoute(page, '/qc');
  // type the folder and open it
  await page.getByLabel(/^Output folder/).fill(PATHS.qc);
  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(/[?&]dir=/);
  await expect(page.locator('.qc-results')).toContainText(/\d+ QC file\(s\) in \d+ folder\(s\)/);

  const reg = page.locator('#qc-section-registration');
  await expect(reg).toContainText('Registration QC');
  await expect(page.locator('#qc-section-profileqc')).toContainText('Profile QC');

  // the registration section and its table
  await expand(sectionHeader(reg));
  await expand(itemHeader(reg, 'Registration QC'));
  const rows = reg.locator('.q-table tbody tr');
  await expect(rows.first()).toBeVisible();
  await expect(reg).toContainText(/\d+ of \d+ rows/);
  await expectBodyCellsFilled(reg.locator('.qc-table').first(), 'registration_qc.csv');

  // profile QC: excluded cases table
  const pq = page.locator('#qc-section-profileqc');
  await expand(sectionHeader(pq));
  await expand(itemHeader(pq, 'Excluded cases'));
  await expectBodyCellsFilled(pq.locator('.qc-table').first(), 'excluded_cases.csv');
  await page.waitForLoadState('networkidle');
});

test('QC results of a dmriprep run (motion chart, image QC)', async ({ page }) => {
  await openRoute(page, `/qc?dir=${encodeURIComponent(PATHS.run)}`);
  const motion = page.locator('#qc-section-motion');
  await expect(motion).toContainText('Motion & eddy');
  await expand(sectionHeader(motion));
  await expand(itemHeader(motion, 'Motion per volume'));
  await expect(motion.locator('svg').first()).toBeVisible();
  await expand(itemHeader(motion, 'Table'));
  await expectBodyCellsFilled(motion.locator('.qc-table').first(), 'dwi_EDDY_motion.tsv');

  const image = page.locator('#qc-section-image');
  await expand(sectionHeader(image));
  await expand(itemHeader(image, 'Neighboring DWI correlation per volume'));
  await expect(image.locator('svg').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
});

test('QC results of a missing folder shows a message', async ({ page }) => {
  await openRoute(page, `/qc?dir=${encodeURIComponent(`${PATHS.qc}/does-not-exist`)}`);
  await expect(page.locator('.qc-results')).toContainText(/does not exist/);
});
