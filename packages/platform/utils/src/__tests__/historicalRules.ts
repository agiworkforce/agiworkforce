import { SECRET_PATTERN_RULES } from '../secretRedaction';

const HEADER_NAMES = String.raw`[^\n]{0,60}(?:Proc-Type|DEK-Info|Version|Comment):`;
const HEADER_REST = String.raw`(?:[^\n=]{0,60}[|:>]|[ \t]*\d{1,6}\t)?[ \t\r]*`;

/** The cut key rule as it was when a header line was matched by its parts, in several ways. */
export function cutKeyRuleByParts(): RegExp {
  const { source, flags } = SECRET_PATTERN_RULES['private-key-cut-short'].pattern;
  const lookedAt = String.raw`(?=${HEADER_NAMES}|${HEADER_REST}\n)[^\n]*`;
  if (!source.includes(lookedAt)) throw new Error('the header line of the cut key rule changed');
  return new RegExp(
    source.replace(lookedAt, () => String.raw`(?:${HEADER_NAMES}[^\n]*|${HEADER_REST})`),
    flags,
  );
}
