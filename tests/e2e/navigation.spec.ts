// Side menu: every entry of the drawer (MainLayout linksList) opens its page.
import { test, expect, openRoute } from './support/test';

const MENU: { title: string; hash: string; text: RegExp }[] = [
  { title: 'DMRI Prep', hash: '#/dmriprep', text: /Protocol|Pipeline/i },
  { title: 'DMRI Atlas Builder', hash: '#/dmriatlasbuilder', text: /Atlas/i },
  { title: 'DMRI Viewer', hash: '#/dmriviewer', text: /DWI Viewer/ },
  { title: 'DMRI Volume Selector', hash: '#/dmrivolumeselector', text: /Dwi Volume Selector/ },
  { title: 'DMRI Fiber Profile', hash: '#/dmrifiberprofile', text: /Protocol|Pipeline/i },
  { title: 'QC Results', hash: '#/qc', text: /QC results/ },
  { title: 'Batch Dashboard', hash: '#/batch', text: /Batch dashboard/ },
  { title: 'Command Builder', hash: '#/commands', text: /Command builder/ },
  { title: 'Protocol Comparison', hash: '#/protocols/compare', text: /Protocol comparison/ },
  { title: 'Running Processes', hash: '#/processes', text: /Process/i },
  { title: 'Module Editor', hash: '#/moduleeditor', text: /Module/i },
  { title: 'Documentations', hash: '#/docs', text: /DTIPlayground|Documentation/i },
  { title: 'Home', hash: '#/', text: /DMRI Prep/ },
];

test('side menu navigates to every page', async ({ page }) => {
  await openRoute(page, '/');
  const drawer = page.locator('.q-drawer');
  await expect(drawer).toBeVisible(); // show-if-above: open on a wide window
  for (const m of MENU) {
    await drawer.locator('.q-item').filter({ has: page.getByText(m.title, { exact: true }) }).click();
    await expect(page).toHaveURL(new RegExp(`${m.hash.replace(/[/]/g, '\\/')}$`));
    await expect(page.locator('.q-page-container'), m.title).toContainText(m.text);
  }
  await page.waitForLoadState('networkidle');
});

test('menu button toggles the drawer', async ({ page }) => {
  await openRoute(page, '/qc');
  const drawer = page.locator('.q-drawer');
  await expect(drawer).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(drawer).toBeHidden();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(drawer).toBeVisible();
});
