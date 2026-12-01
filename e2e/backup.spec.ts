import { expect, test, type Page } from '@playwright/test';
import { completionCount, startAdding } from './helpers';

type Shared = { name: string; type: string; text: string };

/** Replaces the share sheet with a recorder (or with "can't share files"). */
async function stubShare(page: Page, canShareFiles: boolean) {
  await page.addInitScript((can) => {
    const shared: Shared[] = [];
    Object.assign(window, { __shared: shared });
    Object.defineProperty(navigator, 'canShare', { value: () => can, configurable: true });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        for (const file of data.files ?? []) {
          shared.push({ name: file.name, type: file.type, text: await file.text() });
        }
      },
    });
  }, canShareFiles);
}

const sharedFiles = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shared: Shared[] }).__shared);

async function addHabit(page: Page, name: string) {
  await startAdding(page, 'Daily habit');
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

async function openLists(page: Page) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Lists' }).click();
  await expect(page.getByRole('button', { name: 'Export backup' })).toBeEnabled();
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-14T09:00:00-05:00') });
});

test('a shared backup restores the data it was made from', async ({ page }) => {
  await stubShare(page, true);
  await page.goto('./');
  await addHabit(page, 'Meditate');
  await page.getByRole('checkbox', { name: 'Meditate' }).click();
  await expect.poll(() => completionCount(page)).toBe(1);

  await openLists(page);
  await expect(page.getByRole('complementary', { name: 'Backup reminder' })).toContainText(
    "You haven't backed up yet.",
  );
  await page.getByRole('button', { name: 'Export backup' }).click();
  await expect(page.getByRole('region', { name: 'Backup' })).toContainText('Last backup: Oct 14, 2026');
  await expect(page.getByRole('complementary', { name: 'Backup reminder' })).toHaveCount(0);
  const [file] = await sharedFiles(page);
  expect(file!.name).toBe('habit-tracker-backup-2026-10-14.json');
  expect(file!.type).toBe('application/json');

  // Change things after the backup: delete Meditate, add Stretch.
  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByRole('link', { name: 'Meditate details' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await addHabit(page, 'Stretch');

  await openLists(page);
  await page.locator('input[type=file]').setInputFiles({
    name: file!.name,
    mimeType: 'application/json',
    buffer: Buffer.from(file!.text),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Replace everything instead' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText(
    'Replace everything on this phone with the backup from Oct 14, 2026? It has 4 lists, 1 habit or goal, 0 to-dos and 1 check-in.',
  );
  await dialog.getByRole('button', { name: 'Replace' }).click();
  await expect(page.getByText('Restored the backup from Oct 14, 2026.')).toBeVisible();

  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('checkbox', { name: 'Meditate' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('checkbox', { name: 'Stretch' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('img', { name: '1 day streak' })).toBeVisible();
});

test('a picked list gets back what was lost, and today’s changes stay', async ({ page }) => {
  await stubShare(page, true);
  await page.goto('./');
  await addHabit(page, 'Meditate');
  await page.getByRole('checkbox', { name: 'Meditate' }).click();
  await expect.poll(() => completionCount(page)).toBe(1);
  await openLists(page);
  await page.getByRole('button', { name: 'Export backup' }).click();
  await expect(page.getByRole('region', { name: 'Backup' })).toContainText('Last backup: Oct 14, 2026');
  const [file] = await sharedFiles(page);

  // Lose Meditate for good, and add Stretch after the backup.
  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByRole('link', { name: 'Meditate details' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await page.goto('./#/deleted');
  await page.getByRole('button', { name: 'Delete Meditate' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^Delete/ }).click();
  await expect(page.getByText('Nothing deleted.')).toBeVisible();
  await page.getByRole('link', { name: 'Today' }).click();
  await addHabit(page, 'Stretch');

  await openLists(page);
  await page.locator('input[type=file]').setInputFiles({
    name: file!.name,
    mimeType: 'application/json',
    buffer: Buffer.from(file!.text),
  });
  const sheet = page.getByRole('dialog', { name: 'Restore from backup (Oct 14, 2026)' });
  await expect(sheet.getByText('1 to add back (1 check-in)')).toBeVisible();
  await sheet.getByRole('checkbox', { name: /Health/ }).check();
  await sheet.getByRole('button', { name: 'Add back 1 item' }).click();
  await expect(page.getByText('Added back 1 item from the backup of Oct 14, 2026.')).toBeVisible();

  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('checkbox', { name: 'Meditate' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('checkbox', { name: 'Stretch' })).toBeVisible();
});

test('without file sharing the backup downloads instead', async ({ page }) => {
  await stubShare(page, false);
  await page.goto('./');
  await openLists(page);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  expect((await download).suggestedFilename()).toBe('habit-tracker-backup-2026-10-14.json');
  await expect(page.getByRole('region', { name: 'Backup' })).toContainText('Last backup: Oct 14, 2026');
  expect(await sharedFiles(page)).toEqual([]);
});

test('a file that is not a backup is refused and nothing changes', async ({ page }) => {
  await stubShare(page, true);
  await page.goto('./');
  await openLists(page);

  await page.locator('input[type=file]').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('hello'),
  });
  await expect(page.getByText("This file isn't a Habit Tracker backup.")).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.locator('.name')).toHaveText(['Health', 'Home', 'Work', 'Personal']);
});

test('a damaged backup says which rule it breaks, without showing its data (s34)', async ({ page }) => {
  await stubShare(page, true);
  await page.goto('./');
  await openLists(page);

  const data = {
    lists: [{ id: 'r1', name: 'Reading', emoji: '📚', color: 'teal', order: 0 }],
    items: [{ id: 't-123', listId: 'gone', type: 'todo', title: 'Call the bank', order: 0 }],
    completions: [],
    targetHistory: [],
  };
  await page.locator('input[type=file]').setInputFiles({
    name: 'habit-tracker-backup-2026-11-30.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ app: 'habit-tracker', version: 1, exportedAt: '2026-11-30T20:00:00.000Z', data }),
    ),
  });
  const backup = page.getByRole('region', { name: 'Backup' });
  await expect(backup).toContainText(
    "This backup file is damaged and can't be restored: a habit, goal or to-do belongs to a list that isn't in the file.",
  );
  await expect(backup).not.toContainText('Call the bank');
  await expect(backup).not.toContainText('t-123');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.name')).toHaveText(['Health', 'Home', 'Work', 'Personal']);
});

// The time is recorded, but only a pathological slowdown fails: Linux WebKit on GitHub's runner
// took ~7 s where macOS WebKit took under 3 s, and neither is an iPhone. Real-phone timing is a
// manual check (see features/s7-backup.feature).
test('three years of history restores, showing Restoring… meanwhile', async ({ page }, testInfo) => {
  await stubShare(page, true);
  await page.goto('./');
  await openLists(page);
  const data = {
    lists: [{ id: 'r1', name: 'Reading', emoji: '📚', color: 'teal', order: 0 }],
    items: [{ id: 'h1', listId: 'r1', type: 'daily', title: 'Read', order: 0 }],
    completions: Array.from({ length: 20000 }, (_, i) => ({
      id: `c${i}`,
      itemId: 'h1',
      dayKey: new Date(Date.UTC(2023, 9, 1 + (i % 1100))).toISOString().slice(0, 10),
      createdAt: i,
    })),
    targetHistory: [],
  };
  await page.locator('input[type=file]').setInputFiles({
    name: 'big.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ app: 'habit-tracker', version: 1, exportedAt: '2026-10-12T20:00:00.000Z', data }),
    ),
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Replace everything instead' }).click();
  const replace = page.getByRole('alertdialog').getByRole('button', { name: 'Replace' });
  await expect(replace).toBeVisible();

  const started = Date.now();
  await replace.click();
  await expect(page.getByText(/^Restored the backup from /)).toBeVisible({ timeout: 20_000 });
  const ms = Date.now() - started;
  testInfo.annotations.push({ type: 'restore-ms', description: String(ms) });
  expect(ms).toBeLessThan(15_000);
  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByRole('checkbox', { name: 'Read' })).toBeVisible();
});

test('a week after a backup, Today shows a one-tap Back up now card', async ({ page }) => {
  await stubShare(page, true);
  await page.goto('./');
  await addHabit(page, 'Meditate');
  // The card reads backup status when Today opens; with something to save, it shows next open.
  await page.reload();
  const card = page.getByRole('complementary', { name: 'Backup reminder' });
  await expect(card).toContainText("You haven't backed up yet.");
  await card.getByRole('button', { name: 'Back up now' }).click();
  await expect(card).toHaveCount(0);
  expect(await sharedFiles(page)).toHaveLength(1);

  // Six days later: still fresh. Eight days later: the card is back on Today.
  const DAY = 24 * 60 * 60 * 1000;
  await page.clock.fastForward(6 * DAY);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Meditate' })).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.clock.fastForward(2 * DAY);
  await page.reload();
  await expect(card).toContainText("It's been over a week since your last backup.");
  for (const name of ['Back up now', 'Not now']) {
    expect((await card.getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  }

  await card.getByRole('button', { name: 'Not now' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Meditate' })).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('backup controls are large enough, and Not now hides the reminder', async ({ page }) => {
  await stubShare(page, true);
  await page.goto('./');
  await addHabit(page, 'Meditate');
  await openLists(page);

  for (const name of ['Export backup', 'Restore from file', 'Back up now', 'Not now']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(43.5);
  }
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByRole('complementary', { name: 'Backup reminder' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Export backup' })).toBeEnabled();
  await expect(page.getByRole('complementary', { name: 'Backup reminder' })).toHaveCount(0);
});
