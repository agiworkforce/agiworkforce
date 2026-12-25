export type ClaimKind = 'done' | 'part' | 'not';

export interface Claim {
  id: string;
  label: string;
  state: string;
  detail: string;
  /** The day the row was last checked, or null when its figure is measured at every build. */
  checked: string | null;
  kind: ClaimKind;
}

const AS_OF = /\s*As of (\d{4}-\d{2}-\d{2})\.$/u;
const QUALIFIED =
  /^(?:Partial|Partially|Summarised|Public alpha)\b|\b(?:exemption|gaps? named|as a role|on macOS|in the CLI)\b/u;

function kindOf(state: string): ClaimKind {
  if (/^Not\b/u.test(state)) return 'not';
  return QUALIFIED.test(state) ? 'part' : 'done';
}

/**
 * Reads a published row into its columns: the first sentence is the state, the closing date is when
 * it was checked, and the rest is the reason. Nothing in the row is dropped.
 */
export function readClaim(row: { label: string; value: string }): Claim {
  const checked = AS_OF.exec(row.value)?.[1] ?? null;
  const text = row.value.replace(AS_OF, '');
  const end = text.search(/\.\s/u);
  const state = (end < 0 ? text : text.slice(0, end)).replace(/\.$/u, '');
  return {
    id: `row-${row.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-|-$/gu, '')}`,
    label: row.label,
    state,
    detail: end < 0 ? '' : text.slice(end + 2),
    checked,
    kind: kindOf(state),
  };
}
