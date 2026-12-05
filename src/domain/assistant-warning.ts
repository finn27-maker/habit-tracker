const DAY = 24 * 60 * 60 * 1000;
/** A paired phone that has tried but not reached the assistant for this long warns (owner's choice). */
export const STALE_AFTER_MS = 2 * DAY;

export type AssistantWarning =
  | { kind: 'unpaired' }
  | { kind: 'refused' }
  | { kind: 'stale'; since: number };

export interface AssistantWarningState {
  /** A restored backup said this phone was paired, and it has not been paired since. */
  expected: boolean;
  paired: boolean;
  connected: boolean;
  lastSyncAt: number | null;
  pairedAt: number | null;
  /** The last time a check-in was actually tried online. */
  lastAttemptAt: number | null;
}

/**
 * Whether Today shows the not-connected card, and which one (s35). A phone that was never
 * paired and restored no marker (every family copy) never warns. Staleness is measured to the
 * last online attempt, not the clock, so a phone that is simply offline never warns.
 */
export function assistantWarning(state: AssistantWarningState): AssistantWarning | null {
  if (!state.paired) return state.expected ? { kind: 'unpaired' } : null;
  if (!state.connected) return { kind: 'refused' };
  const since = state.lastSyncAt ?? state.pairedAt;
  if (since === null || state.lastAttemptAt === null) return null;
  return state.lastAttemptAt - since > STALE_AFTER_MS ? { kind: 'stale', since } : null;
}

const dayLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

export function warningText(warning: AssistantWarning): { title: string; body: string } {
  switch (warning.kind) {
    case 'unpaired':
      return {
        title: 'Not connected to your assistant',
        body: "To-dos from your assistant won't arrive until this phone is paired again. Get a pairing code from your assistant, then tap Pair.",
      };
    case 'refused':
      return {
        title: "Your assistant didn't accept this phone's code",
        body: "To-dos won't arrive until you pair again. Get a new pairing code from your assistant, then tap Pair.",
      };
    case 'stale':
      return {
        title: `Can't reach your assistant since ${dayLabel.format(new Date(warning.since))}`,
        body: 'New to-dos may not be arriving. If this keeps up, get a new pairing code from your assistant and tap Pair.',
      };
  }
}
