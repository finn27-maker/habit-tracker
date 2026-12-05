import { fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { createBackupRepo } from '../data/backup-repo';
import { routerProps, setupApp } from '../testing/app-fixture';
import Router from './Router.svelte';

const CODE = 'Ab3_-defghijklmnopqrstuvwxyz0123456789ABCDE';
const CARD = { name: 'Assistant connection' } as const;

async function onToday(name: string) {
  const ctx = setupApp(new Date(2026, 11, 5, 9, 0), name);
  await ctx.listsRepo.ensureStarterLists();
  location.hash = '#/today';
  return ctx;
}

/** Restores, on this phone, a backup that says the phone was paired (s35). */
async function restorePairedBackup(ctx: Awaited<ReturnType<typeof onToday>>) {
  await createBackupRepo(ctx.db).restore({
    lists: [],
    items: [],
    completions: [],
    targetHistory: [],
    paired: true,
  });
}

describe('the not-connected card on Today (s35)', () => {
  it('never shows on a phone that was never paired (family installs)', async () => {
    const ctx = await onToday('warning-family');
    render(Router, { props: routerProps(ctx) });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', CARD)).toBeNull();
    expect(ctx.syncCalls).toEqual([]);
  });

  it('asks to pair again after restoring a paired backup, and Pair opens the Assistant sheet', async () => {
    const ctx = await onToday('warning-restored');
    await restorePairedBackup(ctx);
    render(Router, { props: routerProps(ctx) });
    const card = await screen.findByRole('region', CARD);
    expect(card).toHaveTextContent('Not connected to your assistant');
    expect(card).toHaveTextContent("won't arrive until this phone is paired again");
    await fireEvent.click(screen.getByRole('button', { name: 'Pair' }));
    expect(await screen.findByRole('dialog', { name: 'Assistant' })).toBeInTheDocument();
  });

  it('is gone after pairing and closing the sheet', async () => {
    const ctx = await onToday('warning-paired');
    await restorePairedBackup(ctx);
    render(Router, { props: routerProps(ctx) });
    await fireEvent.click(await screen.findByRole('button', { name: 'Pair' }));
    await ctx.assistantRepo.pair(CODE);
    await fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('region', CARD)).toBeNull());
  });

  it('appears after a check-in is refused, without reopening the app', async () => {
    const ctx = await onToday('warning-refused');
    await ctx.assistantRepo.pair(CODE);
    const view = render(Router, { props: { ...routerProps(ctx), syncs: 0 } });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('region', CARD)).toBeNull();
    await ctx.assistantRepo.markNotConnected();
    await view.rerender({ ...routerProps(ctx), syncs: 1 });
    expect(await screen.findByRole('region', CARD)).toHaveTextContent(
      "Your assistant didn't accept this phone's code",
    );
  });

  it('names the day of the last check-in after two days without one', async () => {
    const ctx = await onToday('warning-stale');
    await ctx.assistantRepo.pair(CODE);
    const dec1 = new Date(2026, 11, 1, 9, 0).getTime();
    await ctx.assistantRepo.markSynced(dec1);
    await ctx.assistantRepo.markAttempted(dec1 + 3 * 24 * 60 * 60 * 1000);
    render(Router, { props: routerProps(ctx) });
    expect(await screen.findByRole('region', CARD)).toHaveTextContent("Can't reach your assistant since Dec 1");
  });

  it('shows nothing when the state cannot be read', async () => {
    const ctx = await onToday('warning-error');
    vi.spyOn(ctx.assistantRepo, 'warningState').mockResolvedValue({ ok: false, error: 'lost' });
    render(Router, { props: routerProps(ctx) });
    await screen.findByRole('heading', { level: 1 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('region', CARD)).toBeNull();
  });
});
