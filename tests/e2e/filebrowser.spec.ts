// Server file browser (RemoteFileSelectDialog): opened from page fields, navigated by tree, breadcrumbs and typed paths,
// filtered, with file / folder / multiple selection, favorites and keyboard navigation. The listings come from the
// fixture folders under tests/ (see support/mockApi.ts).
import type { Locator, Page } from '@playwright/test';
import { test, expect, openRoute } from './support/test';
import { PATHS, fx } from './support/paths';
import { listDirectory } from './support/mockApi';

const FIXTURES = fx('fixtures');

// The browse button of the RemoteFileInput whose label matches.
function browseButton(page: Page, label: RegExp): Locator {
  return page.locator('.q-field').filter({ hasText: label }).getByRole('button', { name: /^Browse server (files|folders)$/ });
}
const browser = (page: Page) => page.locator('.remote-file-dialog');
const lastCrumb = (b: Locator) => b.locator('[data-crumb]').last();
const row = (b: Locator, name: string) => b.locator('.file-row').filter({ has: b.page().locator('.file-row__name', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });

// Type a path in the address bar (Ctrl+L) and press Enter.
async function typePath(b: Locator, path: string) {
  await b.getByRole('button', { name: 'Type a path' }).click();
  const input = b.getByLabel('Path', { exact: true });
  await expect(input).toBeFocused();
  await input.fill(path);
  await input.press('Enter');
}
async function expectFolder(b: Locator, path: string) {
  await expect(lastCrumb(b)).toHaveAttribute('data-crumb', path);
}

test('folder picker of QC Results: tree, breadcrumbs, typed paths, filter, folder selection', async ({ page }) => {
  await openRoute(page, '/qc');
  await browseButton(page, /^Output folder/).click();
  const b = browser(page);
  await expect(b).toBeVisible();
  await expect(b).toContainText('Select a folder');

  // typed path of a folder
  await typePath(b, FIXTURES);
  await expectFolder(b, FIXTURES);
  await expect(row(b, 'qc')).toBeVisible();
  await expect(row(b, 'batch')).toBeVisible();

  // the tree reveals and highlights the current folder; clicking a folder of the tree opens it
  const tree = b.locator('.file-tree');
  await expect(tree.locator('.q-tree__node--selected')).toContainText('fixtures');
  await tree.getByText('qc', { exact: true }).click();
  await expectFolder(b, PATHS.qc);
  await expect(tree.locator('.q-tree__node--selected')).toContainText('qc');
  await expect(row(b, 'registration_qc.csv')).toBeVisible();

  // breadcrumb back to fixtures
  await b.locator(`[data-crumb="${FIXTURES}"]`).click();
  await expectFolder(b, FIXTURES);

  // a missing path: error, the folder stays
  await typePath(b, `${FIXTURES}/does-not-exist`);
  await expect(b.getByRole('alert')).toContainText(/does not exist or cannot be read/);
  await expectFolder(b, FIXTURES);

  // Tab completion in the address bar
  await b.getByRole('button', { name: 'Type a path' }).click();
  const input = b.getByLabel('Path', { exact: true });
  await input.fill(`${FIXTURES}/vol`);
  await input.press('Tab');
  await expect(input).toHaveValue(`${FIXTURES}/volsel/`);
  // suggestions: the folders and files of volsel
  await expect(b.getByRole('option', { name: 'run/' })).toBeVisible();
  await input.press('Escape'); // closes the suggestions
  await expect(b.getByRole('option', { name: 'run/' })).toBeHidden();
  await input.press('Escape'); // leaves the path field
  await expect(b).toBeVisible(); // Escape in the path field does not close the dialog
  await expectFolder(b, FIXTURES);

  // filter: substring, case-insensitive; Escape clears it (and keeps the dialog open)
  const filter = b.getByLabel('Filter names');
  await filter.fill('QC');
  await expect(row(b, 'qc')).toBeVisible();
  await expect(row(b, 'batch')).toHaveCount(0);
  await filter.press('Escape');
  await expect(filter).toHaveValue('');
  await expect(row(b, 'batch')).toBeVisible();
  await expect(b).toBeVisible();

  // directory mode: files are not selectable; selecting a subfolder offers it, "Use this folder" the current one
  await row(b, 'qc').click();
  const select = b.getByRole('button', { name: 'Select folder “qc”' });
  await expect(select).toBeVisible();
  await expect(b.getByRole('button', { name: 'Use this folder' })).toBeVisible();
  await select.click();
  await expect(b).toBeHidden();
  await expect(page.getByLabel(/^Output folder/)).toHaveValue(PATHS.qc);
  // the QC page opens the picked folder at once
  await expect(page).toHaveURL(/[?&]dir=/);
  await expect(page.locator('.qc-results')).toContainText(/\d+ QC file\(s\)/);

  // reopening starts at the field's folder with it selected; "Use this folder" returns the current folder
  await browseButton(page, /^Output folder/).click();
  await expectFolder(b, FIXTURES);
  await expect(row(b, 'qc')).toHaveClass(/file-row--selected/);
  await row(b, 'batch').dblclick();
  await expectFolder(b, fx('fixtures', 'batch'));
  await b.getByRole('button', { name: 'Use this folder' }).click();
  await expect(b).toBeHidden();
  await expect(page.getByLabel(/^Output folder/)).toHaveValue(fx('fixtures', 'batch'));
  await page.waitForLoadState('networkidle');
});

test('file picker of Protocol Compare: extensions, typed file path, double-click', async ({ page }) => {
  await openRoute(page, '/protocols/compare');
  await browseButton(page, /^A \(old\)/).click();
  const b = browser(page);
  await expect(b).toContainText('Select a file (.yml, .yaml)');

  // a typed file path opens its folder with the file selected
  await typePath(b, PATHS.protocolB);
  await expectFolder(b, fx('e2e', 'fixtures', 'protocols'));
  await expect(row(b, 'protocol_b.yml')).toHaveClass(/file-row--selected/);
  await expect(b.getByRole('button', { name: 'Select “protocol_b.yml”' })).toBeEnabled();

  // only matching files are listed; turning that off shows the others greyed out (not selectable)
  await typePath(b, PATHS.qc);
  await expect(b).toContainText('No .yml / .yaml files here.');
  await b.getByText('Only .yml .yaml').click();
  await expect(row(b, 'registration_qc.csv')).toHaveClass(/file-row--dim/);
  await row(b, 'registration_qc.csv').click();
  await expect(b.getByRole('button', { name: /^Select$/ })).toBeDisabled();

  // double-click a file: selected and confirmed
  await typePath(b, fx('fixtures', 'batch', 'real', 'batch', 'protocols'));
  await row(b, 'sub-9007_ses-60mo.yml').dblclick();
  await expect(b).toBeHidden();
  await expect(page.getByLabel(/^A \(old\)/)).toHaveValue(PATHS.protocolA);

  // the folder where the selection was made is a recent folder now
  await browseButton(page, /^B \(new\)/).click();
  await expect(b.locator('.file-side__recent')).toContainText('protocols');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape'); // cancels
  await expect(b).toBeHidden();
});

test('multiple selection: ctrl/shift-click, checkboxes, Ctrl+A', async ({ page }) => {
  await openRoute(page, '/commands?tool=dmriprep&command=bids');
  const field = page.getByLabel(/^--protocols/);
  if (!(await field.isVisible())) await page.getByText(/^Advanced options/).click();
  await browseButton(page, /^--protocols/).click();
  const b = browser(page);
  await expect(b).toContainText('Select files');
  await typePath(b, PATHS.qc);

  await row(b, 'EDDY_QC.tsv').click();
  await row(b, 'IMAGE_QC.tsv').click({ modifiers: ['Control'] });
  await expect(b).toContainText('2 selected');
  await row(b, 'EDDY_motion.tsv').click({ modifiers: ['Shift'] });
  // the range from the anchor (IMAGE_QC.tsv) up to EDDY_motion.tsv, in name order (EDDY_motion.tsv, EDDY_QC.tsv,
  // excluded_cases.csv, IMAGE_ndc.tsv, IMAGE_QC.tsv)
  await expect(b.locator('.file-row--selected')).toHaveCount(5);
  await expect(b).toContainText('5 selected');
  // a checkbox toggles one entry
  await row(b, 'EDDY_QC.tsv').getByRole('checkbox').click();
  await expect(b).toContainText('4 selected');
  await expect(row(b, 'EDDY_QC.tsv')).not.toHaveClass(/file-row--selected/);
  // clear, then Ctrl+A selects all files
  await b.getByRole('button', { name: 'Clear' }).click();
  await expect(b.locator('.file-row--selected')).toHaveCount(0);
  await row(b, 'excluded_cases.csv').click();
  await page.keyboard.press('Control+a');
  await expect(b).toContainText('8 selected');
  await b.getByRole('button', { name: 'Select 8 files' }).click();
  await expect(b).toBeHidden();
  const value = await field.inputValue();
  expect(value.split(',')).toHaveLength(8);
  expect(value).toContain(`${PATHS.qc}/registration_qc.csv`);
  await expect(page.locator('pre.command')).toContainText('registration_qc.csv');
});

test('favorites: add, persist across reopening and reloads, remove; legacy favorites are migrated', async ({ page }) => {
  // favorites of the old dialog (dragged listing entries under 'favoriteFiles')
  await page.addInitScript((p) => {
    if (!localStorage.getItem('e2e-init')) {
      localStorage.setItem('e2e-init', '1');
      localStorage.setItem('favoriteFiles', JSON.stringify([{ path: p, is_dir: true, name: 'batch_qc', is_real: true }]));
    }
  }, PATHS.batchQc);
  await openRoute(page, '/qc');
  await browseButton(page, /^Output folder/).click();
  const b = browser(page);
  const favs = b.locator('.file-side__fav');
  await expect(favs).toHaveCount(1);
  await expect(favs.first()).toContainText('batch_qc');
  await favs.first().click();
  await expectFolder(b, PATHS.batchQc);

  // add the current folder and a file of a list row
  await typePath(b, PATHS.qc);
  await b.getByRole('button', { name: 'Add this folder to favorites' }).click();
  await expect(b.getByRole('button', { name: 'Remove this folder from favorites' })).toBeVisible();
  await row(b, 'registration_qc.csv').hover();
  await b.getByRole('button', { name: 'Add registration_qc.csv to favorites', exact: true }).click();
  await expect(favs).toHaveCount(3);

  // reopen, and reload the page: still there
  await b.getByRole('button', { name: 'Cancel' }).click();
  await expect(b).toBeHidden();
  await page.reload();
  await page.waitForLoadState('networkidle');
  await browseButton(page, /^Output folder/).click();
  await expect(favs).toHaveCount(3);
  await expect(b.locator(`.file-side__fav[data-path="${PATHS.qc}"]`)).toHaveCount(1);

  // a favorite file opens its folder with the file selected
  await b.locator(`.file-side__fav[data-path="${PATHS.qc}/registration_qc.csv"]`).click();
  await expectFolder(b, PATHS.qc);
  // (focused only: files are not selectable in this folder picker)
  await expect(row(b, 'registration_qc.csv')).toHaveClass(/file-row--focus/);

  // remove from the side panel and with the star of the current folder
  await b.locator(`.file-side__fav[data-path="${PATHS.batchQc}"]`).hover();
  await b.getByRole('button', { name: 'Remove batch_qc from favorites', exact: true }).click();
  await b.getByRole('button', { name: 'Remove this folder from favorites' }).click();
  await expect(favs).toHaveCount(1);
  await b.getByRole('button', { name: 'Cancel' }).click();
  await expect(b).toBeHidden();
  await page.reload();
  await page.waitForLoadState('networkidle');
  await browseButton(page, /^Output folder/).click();
  await expect(favs).toHaveCount(1);
  await expect(favs.first()).toContainText('registration_qc.csv');
  const stored = await page.evaluate(() => localStorage.getItem('dtiplayground.favorites'));
  expect(JSON.parse(stored as string).items).toEqual([{ path: `${PATHS.qc}/registration_qc.csv`, name: 'registration_qc.csv', is_dir: false }]);
});

test('keyboard: arrows, type-ahead, Enter, Backspace, Alt+Up, Ctrl+L, Escape', async ({ page }) => {
  await openRoute(page, '/qc');
  await browseButton(page, /^Output folder/).click();
  const b = browser(page);
  await typePath(b, FIXTURES);
  await expectFolder(b, FIXTURES);
  const list = b.locator('.file-list');
  await expect(list).toBeFocused();

  // first entry: batch (folders first, by name)
  await page.keyboard.press('ArrowDown');
  await expect(row(b, 'batch')).toHaveClass(/file-row--focus/);
  await expect(row(b, 'batch')).toHaveClass(/file-row--selected/);
  await page.keyboard.press('ArrowDown');
  await expect(row(b, 'qc')).toHaveClass(/file-row--focus/);
  await page.keyboard.press('ArrowUp');
  await expect(row(b, 'batch')).toHaveClass(/file-row--focus/);

  // type-ahead jumps to "volsel"
  await page.keyboard.type('vo');
  await expect(row(b, 'volsel')).toHaveClass(/file-row--focus/);
  // Enter opens the folder, Backspace goes back with it selected
  await page.keyboard.press('Enter');
  await expectFolder(b, fx('fixtures', 'volsel'));
  await expect(list).toBeFocused();
  await page.keyboard.press('Backspace');
  await expectFolder(b, FIXTURES);
  await expect(row(b, 'volsel')).toHaveClass(/file-row--selected/);
  await page.keyboard.press('Alt+ArrowUp');
  await expectFolder(b, fx());

  // Ctrl+L: path field; Escape leaves it, a second Escape cancels the dialog
  await page.keyboard.press('Control+l');
  const input = b.getByLabel('Path', { exact: true });
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(input).toBeHidden();
  await b.locator('.file-list').focus();
  // '/' starts a typed path
  await page.keyboard.press('/');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('/');
  await input.press('Escape');
  await expect(list).toBeFocused();
  await page.mouse.move(0, 0); // no tooltip open (Escape would close it first)
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(b).toBeHidden();
  await expect(page.getByLabel(/^Output folder/)).toHaveValue('');
});

test('a folder with thousands of entries: virtual list, filter, End key', async ({ page, api }) => {
  test.skip(!api, 'needs the mocked API');
  const big = fx('fixtures', 'big');
  const N = 5000;
  api!.override('GET', '/files', (route, url) => {
    const dir = url.searchParams.get('root_dir') || '/';
    const data = dir === big
      ? [{ path: fx('fixtures'), is_dir: true, name: '..', is_real: false },
        ...Array.from({ length: N }, (_, i) => ({ path: `${big}/scan_${String(i).padStart(4, '0')}.nrrd`, is_dir: false, name: `scan_${String(i).padStart(4, '0')}.nrrd`, is_real: true }))]
      : listDirectory(dir);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ request_id: 'big', data }) });
  });
  await openRoute(page, '/protocols/compare');
  await browseButton(page, /^A \(old\)/).click();
  const b = browser(page);
  await b.getByText('Only .yml .yaml').click(); // show the .nrrd files (greyed out)
  await typePath(b, big);
  await expect(b).toContainText(`0 folders, ${N} files`);
  // only the visible slice is rendered
  await expect(row(b, 'scan_0000.nrrd')).toBeVisible();
  await expect.poll(() => b.locator('.file-row').count()).toBeGreaterThan(5);
  expect(await b.locator('.file-row').count()).toBeLessThan(200);
  await page.keyboard.press('End');
  await expect(row(b, 'scan_4999.nrrd')).toHaveClass(/file-row--focus/);
  await b.getByLabel('Filter names').fill('SCAN_499');
  await expect(b).toContainText(`0 folders, 10 files (${N - 10} not shown)`);
});
