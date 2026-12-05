// Meta keys shared by assistant-repo and backup-repo. Kept in a module with no imports so the
// two repos never import each other.

/** The pairing code. Never exported by a backup and never written by a restore (decision a0c65724). */
export const CODE = 'assistantCode';
/**
 * A restored backup said this phone was paired; cleared by pairing or Remove (s35). A backup
 * carries only this marker, never the code (decision 4df33c34).
 */
export const EXPECTED = 'assistantExpected';
