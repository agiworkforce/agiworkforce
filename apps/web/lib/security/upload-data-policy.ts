import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { SECRET_PATTERN_RULES } from '@agiworkforce/utils/secret-redaction';

import {
  inspectOutboundContent,
  type OutboundFinding,
  type OutboundVerdict,
} from '@/lib/security/outbound-content-inspection';
import {
  UPLOAD_INSPECTION_BYTES,
  credentialFindingName,
  credentialScanReadsContent,
  uploadFindingRejects,
  type UploadScanFinding,
} from '@/lib/security/upload-scan';
import { credentialScanMimeType } from '@/lib/server/chat-file-intake/full-inspection';
import { notebookScanApplies } from '@/lib/server/chat-file-intake/notebook-inspection';
import { resolveSecretHandlingPolicy } from '@/lib/services/organization-policy-gate';

export interface UploadDataPolicyInput {
  db: DatabaseAdapter;
  userId: string;
  organizationId: string | null;
  /** The stored object the audit row names. */
  resourceId: string;
  fileName: string;
  mimeType: string;
  content: Uint8Array;
  /** What the upload scan reported, the findings that refuse a file by themselves included. */
  findings: readonly UploadScanFinding[];
  /**
   * What a workspace that asks for redaction refuses. A chat attachment is
   * refused for anything reported. A project's and an agent's files are kept
   * unless a detector names a key format: lock files, source and exports are
   * full of digests, field names and long numbers the others report.
   */
  refusedUnderRedact: 'anything_reported' | 'named_key_formats';
}

/** The detectors of the scan that know the key they found; its others know a shape or a field name. */
const KEY_NAMING_DETECTORS: ReadonlySet<string> = new Set(
  (['generic-api-key-32', 'stripe-test-key', 'jwt-header-payload'] as const).map(
    (id) => SECRET_PATTERN_RULES[id].label,
  ),
);
/**
 * What a key looks like in a text. The provider key rule here wants a word's
 * start and a dense part, because the scan's own matches the slug of a linked
 * page too, `risk-management-and-internal-control`.
 */
const KEY_FORMATS: readonly RegExp[] = (
  [
    'generic-api-key-dense',
    'stripe-key',
    'webhook-secret',
    'aws-access-key',
    'github-token-any',
    'gitlab-token',
    'npm-token',
    'slack-token-any-type',
    'groq-api-key',
    'xai-api-key',
    'sandbox-provider-key',
    'jwt-header-payload',
  ] as const
).map((id) => new RegExp(SECRET_PATTERN_RULES[id].pattern.source, 'u'));
/** `\n` before a key in source is the end of a line, not a letter the key continues. */
const ESCAPED_LINE_END = /\\[nrt]/gu;

/** Whether what the scan reported is a key in a format somebody issues, and not only a likely shape. */
function holdsNamedKey({ fileName, mimeType, content, findings }: UploadDataPolicyInput): boolean {
  const readsAsText = credentialScanReadsContent(credentialScanMimeType({ fileName, mimeType }));
  const namedByScan = findings.some((finding) =>
    KEY_NAMING_DETECTORS.has(credentialFindingName(finding)),
  );
  if (!readsAsText) return namedByScan;
  if (namedByScan && notebookScanApplies({ fileName, mimeType })) return true;
  const text = new TextDecoder()
    .decode(content)
    .replaceAll('\u0000', '')
    .replace(ESCAPED_LINE_END, ' ');
  return KEY_FORMATS.some((format) => format.test(text));
}

function findingsRefusedUnderRedact(input: UploadDataPolicyInput): readonly UploadScanFinding[] {
  if (input.refusedUnderRedact === 'anything_reported' || holdsNamedKey(input)) {
    return input.findings;
  }
  return input.findings.filter((finding) => finding.code !== 'credential_material');
}

function reportedUploadFindings(findings: readonly UploadScanFinding[]): OutboundFinding[] {
  const counts = new Map<string, OutboundFinding>();
  for (const finding of findings) {
    if (uploadFindingRejects(finding)) continue;
    const existing = counts.get(finding.code);
    if (existing) existing.count += 1;
    else
      counts.set(finding.code, {
        scanner: 'upload_scan',
        name: finding.code,
        severity: 'medium',
        count: 1,
      });
  }
  return [...counts.values()];
}

/**
 * Holds an upload to the workspace's policy for sensitive data, for what the
 * scan reported without refusing the file. A stored file cannot be redacted, so
 * a workspace that asks for redaction gets a refusal.
 */
export async function inspectUploadDataPolicy(
  input: UploadDataPolicyInput,
): Promise<OutboundVerdict<unknown>> {
  const readPolicy = () => resolveSecretHandlingPolicy(input.db, input.userId);
  const reported = reportedUploadFindings(input.findings);
  // A failed read is left to the inspection, which refuses when it cannot learn the policy.
  const known = reported.length > 0 ? await readPolicy().catch(() => null) : null;
  return inspectOutboundContent<unknown>({
    channel: 'upload',
    value: {
      fileName: input.fileName,
      mimeType: input.mimeType,
      content: input.content.subarray(0, UPLOAD_INSPECTION_BYTES),
    },
    userId: input.userId,
    organizationId: input.organizationId,
    resourceId: input.resourceId,
    priorFindings:
      known?.mode === 'redact'
        ? reportedUploadFindings(findingsRefusedUnderRedact(input))
        : reported,
    resolveMode: async () => {
      const policy = known ?? (await readPolicy());
      return policy.mode === 'redact' ? { ...policy, mode: 'block' } : policy;
    },
  });
}
