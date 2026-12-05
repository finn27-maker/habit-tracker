import { FALLBACK_LIST, matchList, type IncomingTodo } from '../domain/assistant';
import type { AssistantWarningState } from '../domain/assistant-warning';
import { ok, type Result } from '../domain/result';
import { CODE, EXPECTED } from './assistant-keys';
import { businessesOf, type HabitDb, type ItemRecord, type ListRecord } from './db';
import { SAVE_ERROR, guard } from './errors';
import { newId as defaultNewId } from './ids';

export const ASSISTANT_LOAD_ERROR = "Couldn't read the assistant settings. Close and reopen the app.";

// Meta keys. The meta table is never exported by a backup and a restore never writes the code,
// so it stays on this phone only (decision a0c65724).
const CONNECTED = 'assistantConnected';
const LAST_SYNC = 'assistantLastSync';
/** Ids of items the assistant added since the owner last tapped OK on the Today card. */
const UNSEEN = 'assistantUnseen';
const PAIRED_AT = 'assistantPairedAt';
/** The last time a check-in was actually tried online. */
const LAST_ATTEMPT = 'assistantLastAttempt';

const ASSISTANT_LIST = { name: FALLBACK_LIST, emoji: '📥', color: 'blue' } as const;
/** How a list made for a new Scribe business starts (the owner chose these). */
const BUSINESS_LIST = { emoji: '💼', color: 'blue' } as const;

export interface AssistantStatus {
  paired: boolean;
  /** False after the assistant refused the code (401) until a new one is pasted. */
  connected: boolean;
  lastSyncAt: number | null;
}

export interface SaveOutcome {
  /** Every received id now stored, new or already there: all of them can be acknowledged. */
  ids: string[];
  /** How many were new. */
  added: number;
}

export interface AssistantRepo {
  /** The stored code, or null when unpaired or storage can't be read. */
  code(): Promise<string | null>;
  pair(code: string): Promise<Result<void>>;
  unpair(): Promise<Result<void>>;
  status(): Promise<Result<AssistantStatus>>;
  markNotConnected(): Promise<void>;
  markSynced(at: number): Promise<void>;
  /** Called just before a check-in is tried online. */
  markAttempted(at: number): Promise<void>;
  /** What the not-connected card on Today needs (s35). */
  warningState(): Promise<Result<AssistantWarningState>>;
  /** Adds each to-do once, in one transaction: all of them or none. */
  save(todos: IncomingTodo[]): Promise<Result<SaveOutcome>>;
  /** Arrivals not yet dismissed that still exist, in the order they came, with current titles. */
  unseen(): Promise<Result<{ id: string; title: string }[]>>;
  /** OK on the Today card. */
  dismissUnseen(): Promise<Result<void>>;
}

export interface AssistantRepoDeps {
  newId?: () => string;
  now?: () => number;
}

export function createAssistantRepo(db: HabitDb, deps: AssistantRepoDeps = {}): AssistantRepo {
  const newId = deps.newId ?? defaultNewId;
  const now = deps.now ?? Date.now;

  const readCode = async () => {
    const row = await db.meta.get(CODE);
    return typeof row?.value === 'string' ? row.value : null;
  };

  const readUnseen = async (): Promise<string[]> => {
    const value = (await db.meta.get(UNSEEN))?.value;
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  };

  /** Best effort: a status flag that fails to save is retried by the next sync. */
  const putQuietly = async (key: string, value: unknown) => {
    try {
      await db.meta.put({ key, value });
    } catch {
      // ignored on purpose
    }
  };

  /** Appends a list and returns its id. */
  async function addList(lists: readonly ListRecord[], list: Omit<ListRecord, 'id' | 'order'>) {
    const last = lists.at(-1);
    const id = newId();
    await db.lists.add({ id, ...list, order: last ? last.order + 1 : 0 });
    return id;
  }

  /**
   * The list the business belongs to; else the list with its name, which it now joins (a list
   * can hold several businesses, like MWCN and WTA in Boards); else a new one. Linked by id, so a
   * rename in Scribe or on the phone keeps the same list.
   */
  async function listForBusiness(business: NonNullable<IncomingTodo['business']>): Promise<string> {
    const lists = await db.lists.orderBy('order').toArray();
    const linked = lists.find((list) => businessesOf(list).includes(business.id));
    if (linked) return linked.id;
    const named = matchList(lists, business.name);
    if (named) {
      await db.lists.update(named.id, { businessIds: [...businessesOf(named), business.id] });
      return named.id;
    }
    return addList(lists, { ...BUSINESS_LIST, name: business.name, businessIds: [business.id] });
  }

  async function listFor(todo: IncomingTodo): Promise<string> {
    if (todo.business) return listForBusiness(todo.business);
    const lists = await db.lists.orderBy('order').toArray();
    const found = matchList(lists, todo.list) ?? matchList(lists, FALLBACK_LIST);
    return found ? found.id : addList(lists, ASSISTANT_LIST);
  }

  async function nextOrder(listId: string): Promise<number> {
    const siblings = await db.items.where('listId').equals(listId).toArray();
    return siblings.reduce((highest, item) => Math.max(highest, item.order), -1) + 1;
  }

  return {
    code: async () => {
      try {
        return await readCode();
      } catch {
        return null;
      }
    },

    pair: (code) =>
      guard(SAVE_ERROR, () =>
        db.transaction('rw', db.meta, async () => {
          await db.meta.put({ key: CODE, value: code });
          await db.meta.put({ key: CONNECTED, value: true });
          await db.meta.put({ key: PAIRED_AT, value: now() });
          await db.meta.bulkDelete([LAST_SYNC, LAST_ATTEMPT, EXPECTED]);
          return ok(undefined);
        }),
      ),

    unpair: () =>
      guard(SAVE_ERROR, async () => {
        await db.meta.bulkDelete([
          CODE,
          CONNECTED,
          LAST_SYNC,
          UNSEEN,
          EXPECTED,
          PAIRED_AT,
          LAST_ATTEMPT,
        ]);
        return ok(undefined);
      }),

    status: () =>
      guard(ASSISTANT_LOAD_ERROR, async () => {
        const [code, connected, last] = await Promise.all([
          readCode(),
          db.meta.get(CONNECTED),
          db.meta.get(LAST_SYNC),
        ]);
        return ok({
          paired: code !== null,
          connected: code !== null && connected?.value === true,
          lastSyncAt: code !== null && typeof last?.value === 'number' ? last.value : null,
        });
      }),

    markNotConnected: () => putQuietly(CONNECTED, false),
    markSynced: (at) => putQuietly(LAST_SYNC, at),
    markAttempted: (at) => putQuietly(LAST_ATTEMPT, at),

    warningState: () =>
      guard(ASSISTANT_LOAD_ERROR, async () => {
        const [code, connected, last, expected, pairedAt, attempt] = await Promise.all(
          [CODE, CONNECTED, LAST_SYNC, EXPECTED, PAIRED_AT, LAST_ATTEMPT].map((key) =>
            db.meta.get(key),
          ),
        );
        const time = (row: typeof last) => (typeof row?.value === 'number' ? row.value : null);
        const paired = typeof code?.value === 'string';
        return ok({
          expected: expected?.value === true,
          paired,
          connected: paired && connected?.value === true,
          lastSyncAt: time(last),
          pairedAt: time(pairedAt),
          lastAttemptAt: time(attempt),
        });
      }),

    save: (todos) =>
      guard(SAVE_ERROR, () =>
        db.transaction('rw', db.lists, db.items, db.meta, async () => {
          const ids: string[] = [];
          const arrived: string[] = [];
          let added = 0;
          for (const todo of todos) {
            ids.push(todo.id);
            if (await db.items.where('assistantId').equals(todo.id).count()) continue;
            const listId = await listFor(todo);
            const record: ItemRecord = {
              id: newId(),
              listId,
              type: 'todo',
              title: todo.title,
              order: await nextOrder(listId),
              assistantId: todo.id,
              ...(todo.due ? { dueDate: todo.due } : {}),
              ...(todo.note ? { note: todo.note } : {}),
            };
            await db.items.add(record);
            arrived.push(record.id);
            added++;
          }
          // In the same transaction, so the Today card never names a to-do that wasn't saved.
          if (arrived.length > 0) {
            await db.meta.put({ key: UNSEEN, value: [...(await readUnseen()), ...arrived] });
          }
          return ok({ ids, added });
        }),
      ),

    unseen: () =>
      guard(ASSISTANT_LOAD_ERROR, async () => {
        const items = await db.items.bulkGet(await readUnseen());
        return ok(
          items
            .filter((item) => item !== undefined && item.archivedAt === undefined)
            .map((item) => ({ id: item!.id, title: item!.title })),
        );
      }),

    dismissUnseen: () =>
      guard(SAVE_ERROR, async () => {
        await db.meta.delete(UNSEEN);
        return ok(undefined);
      }),
  };
}
