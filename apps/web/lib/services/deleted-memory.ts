/**
 * A deleted memory keeps its row so other devices learn of the deletion, and
 * nothing else: import_key is a normalised copy of the text, so it goes too.
 */
export const DELETED_MEMORY_ASSIGNMENTS =
  "is_deleted = true, content = '', category = null, import_key = null, updated_at = now()";
