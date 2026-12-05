import type { BackupData, BackupList } from '../domain/backup';
import { ok, type Result } from '../domain/result';
import { CODE, EXPECTED } from './assistant-keys';
import type { HabitDb } from './db';
import { SAVE_ERROR, guard } from './errors';
import { STARTERS_SEEDED } from './lists-repo';

export const BACKUP_READ_ERROR = "Couldn't prepare the backup. Close and reopen the app.";

const LAST_BACKUP_AT = 'lastBackupAt';
const BACKUP_SNOOZED_UNTIL = 'backupSnoozedUntil';

export interface BackupStatus {
  lastBackupAt: number | null;
  snoozedUntil: number | null;
}

export interface BackupRepo {
  /** Everything a backup file holds: all lists, items (archived too), completions and targets. */
  read(): Promise<Result<BackupData>>;
  /**
   * Replaces all of it with `data` in one transaction: if anything fails, nothing changes.
   * This phone's backup date and reminder snooze are kept.
   */
  restore(data: BackupData): Promise<Result<void>>;
  /**
   * Adds records from a backup (see domain/restore.ts) in one transaction, skipping any whose
   * id is already on the phone, so nothing there is ever replaced. Resolves to how many items
   * were added.
   */
  addBack(data: BackupData): Promise<Result<number>>;
  status(): Promise<Result<BackupStatus>>;
  markBackedUp(at: number): Promise<Result<void>>;
  snooze(until: number): Promise<Result<void>>;
}

export function createBackupRepo(db: HabitDb): BackupRepo {
  const numberOrNull = (value: unknown) => (typeof value === 'number' ? value : null);
  const setMeta = (key: string, value: number) =>
    guard(SAVE_ERROR, async () => {
      await db.meta.put({ key, value });
      return ok(undefined);
    });
  const wasPaired = async () =>
    (await db.meta.get(CODE)) !== undefined || (await db.meta.get(EXPECTED))?.value === true;

  return {
    read: () =>
      guard(BACKUP_READ_ERROR, () =>
        db.transaction(
          'r',
          [db.lists, db.items, db.completions, db.targetHistory, db.meta],
          async () => {
            const [lists, items, completions, targetHistory, paired] = await Promise.all([
              db.lists.orderBy('order').toArray(),
              db.items.toArray(),
              db.completions.toArray(),
              db.targetHistory.toArray(),
              wasPaired(),
            ]);
            items.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
            return ok({
              lists: lists as BackupList[],
              items,
              completions,
              targetHistory,
              // Only that this phone was paired, never the code (s35).
              ...(paired ? { paired: true as const } : {}),
            });
          },
        ),
      ),

    restore: (data) =>
      guard(SAVE_ERROR, () =>
        db.transaction(
          'rw',
          [db.lists, db.items, db.completions, db.targetHistory, db.meta],
          async () => {
            await Promise.all([
              db.lists.clear(),
              db.items.clear(),
              db.completions.clear(),
              db.targetHistory.clear(),
            ]);
            await db.lists.bulkAdd(data.lists);
            await db.items.bulkAdd(data.items);
            await db.completions.bulkAdd(data.completions);
            await db.targetHistory.bulkAdd(data.targetHistory);
            await db.meta.put({ key: STARTERS_SEEDED, value: true });
            // A paired phone's backup restored here asks, on Today, to pair again (s35).
            if (data.paired && (await db.meta.get(CODE)) === undefined) {
              await db.meta.put({ key: EXPECTED, value: true });
            } else {
              await db.meta.delete(EXPECTED);
            }
            return ok(undefined);
          },
        ),
      ),

    addBack: (data) =>
      guard(SAVE_ERROR, () =>
        db.transaction('rw', [db.lists, db.items, db.completions, db.targetHistory], async () => {
          const absent = async <T extends { id: string }>(
            table: { bulkGet(keys: string[]): Promise<(unknown | undefined)[]> },
            records: T[],
          ) => {
            const found = await table.bulkGet(records.map((record) => record.id));
            return records.filter((_, index) => found[index] === undefined);
          };
          const lists = await absent(db.lists, data.lists);
          const items = await absent(db.items, data.items);
          const added = new Set(items.map((item) => item.id));
          const completions = await absent(
            db.completions,
            data.completions.filter((completion) => added.has(completion.itemId)),
          );
          await db.lists.bulkAdd(lists);
          await db.items.bulkAdd(items);
          await db.completions.bulkAdd(completions);
          await db.targetHistory.bulkPut(data.targetHistory.filter((point) => added.has(point.itemId)));
          return ok(items.length);
        }),
      ),

    status: () =>
      guard(BACKUP_READ_ERROR, async () => {
        const [last, snoozed] = await Promise.all([
          db.meta.get(LAST_BACKUP_AT),
          db.meta.get(BACKUP_SNOOZED_UNTIL),
        ]);
        return ok({
          lastBackupAt: numberOrNull(last?.value),
          snoozedUntil: numberOrNull(snoozed?.value),
        });
      }),

    markBackedUp: (at) => setMeta(LAST_BACKUP_AT, at),
    snooze: (until) => setMeta(BACKUP_SNOOZED_UNTIL, until),
  };
}
