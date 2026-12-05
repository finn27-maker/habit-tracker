import { describe, expect, it } from 'vitest';
import {
  STALE_AFTER_MS,
  assistantWarning,
  warningText,
  type AssistantWarningState,
} from './assistant-warning';

const HOUR = 60 * 60 * 1000;
const DEC_1 = new Date(2026, 11, 1, 9, 0).getTime();

const state = (over: Partial<AssistantWarningState> = {}): AssistantWarningState => ({
  expected: false,
  paired: true,
  connected: true,
  lastSyncAt: DEC_1,
  pairedAt: null,
  lastAttemptAt: DEC_1,
  ...over,
});

describe('assistantWarning (s35)', () => {
  it('never warns a phone that was never paired and restored no marker (family installs)', () => {
    expect(assistantWarning(state({ paired: false, connected: false, lastSyncAt: null }))).toBeNull();
  });

  it('asks to pair again after restoring a paired backup', () => {
    expect(assistantWarning(state({ expected: true, paired: false, connected: false }))).toEqual({
      kind: 'unpaired',
    });
  });

  it('warns when the code was refused', () => {
    expect(assistantWarning(state({ connected: false }))).toEqual({ kind: 'refused' });
  });

  it('warns after more than two days of failed online attempts', () => {
    expect(assistantWarning(state({ lastAttemptAt: DEC_1 + 3 * 24 * HOUR }))).toEqual({
      kind: 'stale',
      since: DEC_1,
    });
  });

  it('stays quiet at 47 hours and at exactly two days', () => {
    expect(assistantWarning(state({ lastAttemptAt: DEC_1 + 47 * HOUR }))).toBeNull();
    expect(assistantWarning(state({ lastAttemptAt: DEC_1 + STALE_AFTER_MS }))).toBeNull();
  });

  it('stays quiet when the last attempt succeeded', () => {
    expect(assistantWarning(state({ lastSyncAt: DEC_1 + 5 * 24 * HOUR, lastAttemptAt: DEC_1 + 5 * 24 * HOUR }))).toBeNull();
  });

  it('measures from pairing when nothing has arrived yet', () => {
    expect(
      assistantWarning(state({ lastSyncAt: null, pairedAt: DEC_1, lastAttemptAt: DEC_1 + 3 * 24 * HOUR })),
    ).toEqual({ kind: 'stale', since: DEC_1 });
  });

  it('stays quiet with no reference time or no attempt (offline only)', () => {
    expect(assistantWarning(state({ lastSyncAt: null, pairedAt: null }))).toBeNull();
    expect(assistantWarning(state({ lastAttemptAt: null }))).toBeNull();
  });
});

describe('warningText', () => {
  it('names each case', () => {
    expect(warningText({ kind: 'unpaired' }).title).toBe('Not connected to your assistant');
    expect(warningText({ kind: 'unpaired' }).body).toContain("won't arrive until this phone is paired again");
    expect(warningText({ kind: 'refused' }).title).toBe("Your assistant didn't accept this phone's code");
    expect(warningText({ kind: 'stale', since: DEC_1 }).title).toBe("Can't reach your assistant since Dec 1");
    expect(warningText({ kind: 'stale', since: DEC_1 }).body).toContain('tap Pair');
  });
});
