import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  inspectOutboundContent,
  type OutboundFinding,
  type OutboundVerdict,
} from '@/lib/security/outbound-content-inspection';
import {
  UPLOAD_INSPECTION_BYTES,
  uploadFindingRejects,
  type UploadScanFinding,
} from '@/lib/security/upload-scan';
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
    priorFindings: reportedUploadFindings(input.findings),
    resolveMode: async () => {
      const policy = await resolveSecretHandlingPolicy(input.db, input.userId);
      return policy.mode === 'redact' ? { ...policy, mode: 'block' } : policy;
    },
  });
}
