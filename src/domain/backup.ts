import { isDayKey } from './dates';
import { ITEM_TYPES, type ItemType } from './items';
import { LIST_COLORS, type ListColor } from './lists';
import { err, ok, type Result } from './result';

export const BACKUP_APP = 'habit-tracker';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export const NOT_A_BACKUP = "This file isn't a Habit Tracker backup.";
export const BACKUP_NEWER = 'This backup is from a newer version of the app. Update the app first.';
/** Why a backup was refused as damaged: the rule it breaks, never its data (s34). */
export const DAMAGED = {
  version: 'its version or export date is missing',
  shape: 'its lists, items, check-ins or targets are missing',
  list: 'a list is incomplete',
  listTwice: 'two lists share an id',
  item: 'a habit, goal or to-do is incomplete',
  itemList: "a habit, goal or to-do belongs to a list that isn't in the file",
  itemTwice: 'two habits, goals or to-dos share an id',
  checkIn: 'a check-in is incomplete',
  checkInItem: "a check-in belongs to a habit or goal that isn't in the file",
  checkInTwice: 'two check-ins share an id',
  target: 'a weekly target is incomplete',
  targetItem: "a weekly target belongs to a goal that isn't in the file",
  targetTwice: 'a goal has two targets for the same week',
  paired: 'its paired marker is incomplete',
} as const;
export const damagedMessage = (reason: string) => `This backup file is damaged and can't be restored: ${reason}.`;
export const BACKUP_TOO_LARGE = 'This file is too large to be a Habit Tracker backup.';

const DAY = 24 * 60 * 60 * 1000;
/** Remind once the last backup is more than a week old (the user chose weekly). */
export const REMINDER_AFTER_MS = 7 * DAY;
/** "Not now" hides the reminder until the same time tomorrow. */
export const SNOOZE_MS = 1 * DAY;

export interface BackupList {
  id: string;
  name: string;
  emoji: string;
  color: ListColor;
  order: number;
  businessIds?: string[];
  /** The single business link written by the previous version; still restored. */
  businessId?: string;
  manualTodoOrder?: boolean;
}

export interface BackupItem {
  id: string;
  listId: string;
  type: ItemType;
  title: string;
  order: number;
  archivedAt?: number;
  dueDate?: string;
  completedAt?: number;
  assistantId?: string;
  note?: string;
  startedOn?: string;
}

export interface BackupCompletion {
  id: string;
  itemId: string;
  dayKey: string;
  createdAt: number;
}

export interface BackupTarget {
  itemId: string;
  effectiveWeekStart: string;
  target: number;
}

/** Everything the app stores about the user's habits, as plain records. */
export interface BackupData {
  lists: BackupList[];
  items: BackupItem[];
  completions: BackupCompletion[];
  targetHistory: BackupTarget[];
  /** Set when the phone was paired with the assistant; never the code itself (s35). */
  paired?: true;
}

export interface Backup {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  /** ISO time the file was made. */
  exportedAt: string;
  data: BackupData;
}

export function createBackup(data: BackupData, now: Date): Backup {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

export const backupFileName = (today: string) => `habit-tracker-backup-${today}.json`;

// --- Validation: every field is checked and copied, so unknown fields never get stored. ---

type Json = Record<string, unknown>;

/**
 * Thrown inside parsing only; parseBackup turns it into a Result. A field check leaves the
 * reason empty and the section it is in supplies one.
 */
class Damaged extends Error {
  constructor(readonly reason = '') {
    super(reason);
  }
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function check(condition: boolean, reason?: string): asserts condition {
  if (!condition) throw new Damaged(reason);
}

/** Runs one section's checks, naming `reason` for any field check that fails inside it. */
function section<T>(reason: string, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof Damaged && error.reason === '') throw new Damaged(reason);
    throw error;
  }
}

const text = (value: unknown, allowEmpty = true): string => {
  check(typeof value === 'string' && (allowEmpty || value !== ''));
  return value as string;
};
const id = (value: unknown) => text(value, false);
const ids = (value: unknown): string[] => {
  check(Array.isArray(value));
  return (value as unknown[]).map(id);
};
const num = (value: unknown): number => {
  check(typeof value === 'number' && Number.isFinite(value));
  return value as number;
};
const flag = (value: unknown): boolean => {
  check(typeof value === 'boolean');
  return value as boolean;
};
const day = (value: unknown): string => {
  check(typeof value === 'string' && isDayKey(value));
  return value as string;
};
const records = (value: unknown): Json[] => {
  check(Array.isArray(value) && value.every(isObject), DAMAGED.shape);
  return value as Json[];
};

/** Throws if any key appears twice. */
function unique(keys: string[], reason: string) {
  check(new Set(keys).size === keys.length, reason);
}

function readData(raw: unknown): BackupData {
  check(isObject(raw), DAMAGED.shape);

  const lists = records(raw.lists).map((r) =>
    section(DAMAGED.list, (): BackupList => {
      const color = text(r.color);
      check(color in LIST_COLORS);
      return {
        id: id(r.id),
        name: text(r.name),
        emoji: text(r.emoji),
        color: color as ListColor,
        order: num(r.order),
        ...(r.businessIds !== undefined ? { businessIds: ids(r.businessIds) } : {}),
        ...(r.businessId !== undefined ? { businessId: id(r.businessId) } : {}),
        ...(r.manualTodoOrder !== undefined ? { manualTodoOrder: flag(r.manualTodoOrder) } : {}),
      };
    }),
  );
  unique(
    lists.map((list) => list.id),
    DAMAGED.listTwice,
  );
  const listIds = new Set(lists.map((list) => list.id));

  const items = records(raw.items).map((r) =>
    section(DAMAGED.item, (): BackupItem => {
    const type = text(r.type);
    check(ITEM_TYPES.includes(type as ItemType));
    const listId = id(r.listId);
    // Deleting a list keeps its items in Recently deleted, still pointing at the gone list;
    // restoring one there picks another list. So only active items need their list here.
    check(listIds.has(listId) || r.archivedAt !== undefined, DAMAGED.itemList);
    return {
      id: id(r.id),
      listId,
      type: type as ItemType,
      title: text(r.title),
      order: num(r.order),
      ...(r.archivedAt !== undefined ? { archivedAt: num(r.archivedAt) } : {}),
      ...(r.dueDate !== undefined ? { dueDate: day(r.dueDate) } : {}),
      ...(r.completedAt !== undefined ? { completedAt: num(r.completedAt) } : {}),
      ...(r.assistantId !== undefined ? { assistantId: id(r.assistantId) } : {}),
      ...(r.note !== undefined ? { note: text(r.note) } : {}),
      ...(r.startedOn !== undefined ? { startedOn: day(r.startedOn) } : {}),
    };
    }),
  );
  unique(
    items.map((item) => item.id),
    DAMAGED.itemTwice,
  );
  const itemIds = new Set(items.map((item) => item.id));

  const completions = records(raw.completions).map((r) =>
    section(DAMAGED.checkIn, (): BackupCompletion => {
      const itemId = id(r.itemId);
      check(itemIds.has(itemId), DAMAGED.checkInItem);
      return { id: id(r.id), itemId, dayKey: day(r.dayKey), createdAt: num(r.createdAt) };
    }),
  );
  unique(
    completions.map((completion) => completion.id),
    DAMAGED.checkInTwice,
  );

  const targetHistory = records(raw.targetHistory).map((r) =>
    section(DAMAGED.target, (): BackupTarget => {
      const itemId = id(r.itemId);
      check(itemIds.has(itemId), DAMAGED.targetItem);
      const target = num(r.target);
      check(Number.isInteger(target) && target >= 1);
      return { itemId, effectiveWeekStart: day(r.effectiveWeekStart), target };
    }),
  );
  unique(
    targetHistory.map((point) => `${point.itemId} ${point.effectiveWeekStart}`),
    DAMAGED.targetTwice,
  );

  check(raw.paired === undefined || raw.paired === true, DAMAGED.paired);

  return { lists, items, completions, targetHistory, ...(raw.paired ? { paired: true } : {}) };
}

/**
 * Reads a backup file's text, refusing anything that isn't exactly a backup this app can
 * restore. `size` (bytes) lets a huge file be refused before it is read.
 */
export function parseBackup(json: string, size = json.length): Result<Backup> {
  if (size > MAX_BACKUP_BYTES) return err(BACKUP_TOO_LARGE);

  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return err(NOT_A_BACKUP);
  }
  if (!isObject(raw) || raw.app !== BACKUP_APP) return err(NOT_A_BACKUP);
  if (typeof raw.version === 'number' && raw.version > BACKUP_VERSION) return err(BACKUP_NEWER);
  if (
    raw.version !== BACKUP_VERSION ||
    typeof raw.exportedAt !== 'string' ||
    Number.isNaN(Date.parse(raw.exportedAt))
  ) {
    return err(damagedMessage(DAMAGED.version));
  }

  try {
    return ok({
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: raw.exportedAt,
      data: readData(raw.data),
    });
  } catch (error) {
    /* v8 ignore next -- only validation failures are thrown inside readData */
    if (!(error instanceof Damaged)) throw error;
    return err(damagedMessage(error.reason));
  }
}

export interface BackupSummary {
  lists: number;
  habitsAndGoals: number;
  todos: number;
  checkIns: number;
}

/** What the confirmation tells the user they are about to restore (deleted items left out). */
export function summarizeBackup({ data }: Backup): BackupSummary {
  const active = data.items.filter((item) => item.archivedAt === undefined);
  return {
    lists: data.lists.length,
    habitsAndGoals: active.filter((item) => item.type !== 'todo').length,
    todos: active.filter((item) => item.type === 'todo').length,
    checkIns: data.completions.length,
  };
}

const dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** "Oct 12, 2026" in the phone's time zone. */
export const backupDateLabel = (time: number) => dateLabel.format(new Date(time));

export type BackupReminder = 'none' | 'never' | 'overdue';

/** Whether the Lists tab should nudge the user to back up. */
export function backupReminder(state: {
  lastBackupAt: number | null;
  snoozedUntil: number | null;
  hasItems: boolean;
  now: number;
}): BackupReminder {
  if (!state.hasItems) return 'none';
  if (state.snoozedUntil !== null && state.now < state.snoozedUntil) return 'none';
  if (state.lastBackupAt === null) return 'never';
  return state.now - state.lastBackupAt > REMINDER_AFTER_MS ? 'overdue' : 'none';
}
