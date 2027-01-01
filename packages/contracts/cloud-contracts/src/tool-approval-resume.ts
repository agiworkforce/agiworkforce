import { z } from 'zod';
import { ToolApprovalActionHashSchema } from './tool-approval-action-hash';
import {
  CLOUD_COMPUTER_ACTION_CLASSES,
  type CloudComputerActionClass,
} from './cloud-computer-safety';
import { MAX_JSON_NESTING_DEPTH, withinJsonBounds } from './bounded-json';
import { MAX_HOSTED_TOOL_CALLS_PER_STEP, TOOL_CALL_ID_MAX_LENGTH } from './tool-call-limits';
import {
  ManagedCloudAgentRunReferenceSchema,
  type ManagedCloudAgentRunReference,
} from './managed-cloud-agent-run-reference';

export { TOOL_CALL_ID_MAX_LENGTH } from './tool-call-limits';

export const TOOL_APPROVAL_DECISIONS = [
  'approved',
  'approved-for-session',
  'approved-always',
  'approved-for-task',
  'rejected',
] as const;
export type ToolApprovalDecisionValue = (typeof TOOL_APPROVAL_DECISIONS)[number];

/**
 * "Allow for this task": the call runs, and later calls of the same tool in the
 * same run run without asking until the run ends. Offered only when the request
 * says so (`task_scope`), never as one of the review's remembered scopes.
 */
export const TOOL_APPROVAL_TASK_DECISION: ToolApprovalDecisionValue = 'approved-for-task';

export const TOOL_APPROVAL_SCOPES = ['once', 'session', 'always'] as const;
export type ToolApprovalScope = (typeof TOOL_APPROVAL_SCOPES)[number];

export function isApprovingToolDecision(decision: ToolApprovalDecisionValue): boolean {
  return decision !== 'rejected';
}

export { ToolApprovalActionHashSchema } from './tool-approval-action-hash';

export const ToolApprovalDecisionSchema = z.object({
  tool_call_id: z.string().min(1).max(TOOL_CALL_ID_MAX_LENGTH),
  decision: z.enum(TOOL_APPROVAL_DECISIONS),
  action_hash: ToolApprovalActionHashSchema.optional(),
  /** The `hash` of the email the surface showed; without it a send by id is refused. */
  mail_hash: ToolApprovalActionHashSchema.optional(),
});
export type ToolApprovalDecisionWire = z.infer<typeof ToolApprovalDecisionSchema>;

export const TOOL_APPROVAL_GUIDANCE_MAX_LENGTH = 4_000;

export const ToolApprovalResumeRequestSchema = z.object({
  run_id: z.string().uuid(),
  tool_approvals: z.array(ToolApprovalDecisionSchema).min(1).max(MAX_HOSTED_TOOL_CALLS_PER_STEP),
  guidance: z.string().trim().min(1).max(TOOL_APPROVAL_GUIDANCE_MAX_LENGTH).optional(),
  detached: z.boolean().optional(),
});
export type ToolApprovalResumeRequest = z.infer<typeof ToolApprovalResumeRequestSchema>;

export const PausedRunResumeRequestSchema = z
  .object({
    guidance: z.string().trim().min(1).max(TOOL_APPROVAL_GUIDANCE_MAX_LENGTH).optional(),
  })
  .strict();
export type PausedRunResumeRequest = z.infer<typeof PausedRunResumeRequestSchema>;

export const MAX_TOOL_INPUT_RESPONSES_SERIALIZED_LENGTH = 16_000;

// One paused connector call's user-supplied responses to an MCP `input_required`
// pause. The values are echoed verbatim to the remote server on resume, so the
// host bounds their serialized size before accepting them.
export const ToolInputResponseSchema = z.object({
  tool_call_id: z.string().min(1).max(TOOL_CALL_ID_MAX_LENGTH),
  input_responses: z
    .record(z.string(), z.unknown())
    .refine(
      (value) =>
        withinJsonBounds(value, MAX_TOOL_INPUT_RESPONSES_SERIALIZED_LENGTH, MAX_JSON_NESTING_DEPTH),
      'input_responses exceed the size limit',
    ),
});
export type ToolInputResponseWire = z.infer<typeof ToolInputResponseSchema>;

export const ToolInputResumeRequestSchema = z.object({
  run_id: z.string().uuid(),
  tool_inputs: z.array(ToolInputResponseSchema).min(1).max(MAX_HOSTED_TOOL_CALLS_PER_STEP),
  guidance: z.string().trim().min(1).max(TOOL_APPROVAL_GUIDANCE_MAX_LENGTH).optional(),
  detached: z.boolean().optional(),
});
export type ToolInputResumeRequest = z.infer<typeof ToolInputResumeRequestSchema>;

export const CloudToolApprovalProjectionSchema = z.object({
  schemaVersion: z.literal(1),
  runId: z.string().uuid(),
  calls: z
    .array(
      z.object({
        toolCallId: z.string().min(1).max(TOOL_CALL_ID_MAX_LENGTH),
        name: z.string().min(1).max(200),
        input: z.string().max(100_000).optional(),
        actionHash: ToolApprovalActionHashSchema.optional(),
        approvalDecision: z.enum(['approved', 'rejected']).optional(),
        approvalScope: z.enum(TOOL_APPROVAL_SCOPES).optional(),
      }),
    )
    .min(1)
    .max(MAX_HOSTED_TOOL_CALLS_PER_STEP),
});
export type CloudToolApprovalProjection = z.infer<typeof CloudToolApprovalProjectionSchema>;

export interface PersistedCloudToolApproval {
  runReference: ManagedCloudAgentRunReference;
  projection: CloudToolApprovalProjection;
}

export function readPersistedCloudToolApproval(
  metadata: unknown,
): PersistedCloudToolApproval | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const record = metadata as Record<string, unknown>;
  const runReference = ManagedCloudAgentRunReferenceSchema.safeParse(record['cloudAgentRun']);
  const projection = CloudToolApprovalProjectionSchema.safeParse(record['cloudApproval']);
  if (
    !runReference.success ||
    !projection.success ||
    runReference.data.runId !== projection.data.runId
  ) {
    return null;
  }
  return { runReference: runReference.data, projection: projection.data };
}

export const ToolApprovalResumeErrorResponseSchema = z.object({
  error: z.object({
    message: z.string(),
    type: z.string(),
    code: z.string(),
  }),
});
export type ToolApprovalResumeErrorResponse = z.infer<typeof ToolApprovalResumeErrorResponseSchema>;

export const TOOL_APPROVAL_RISK_TIERS = ['low', 'medium', 'high', 'critical'] as const;
export type ToolApprovalRiskTier = (typeof TOOL_APPROVAL_RISK_TIERS)[number];

export const ToolApprovalReviewWireSchema = z.object({
  risk_tier: z.enum(TOOL_APPROVAL_RISK_TIERS),
  destructive: z.boolean(),
  approval_scopes: z.array(z.enum(TOOL_APPROVAL_SCOPES)).min(1).max(3),
});
export type ToolApprovalReviewWire = z.infer<typeof ToolApprovalReviewWireSchema>;

// Why a call stopped for approval, in the words the card shows.
export const TOOL_APPROVAL_REQUEST_REASONS = [
  'approval_level',
  'tool_set_to_ask',
  'untrusted_content_can_send',
  'always_asks',
  'cloud_computer_action',
] as const;
export type ToolApprovalRequestReason = (typeof TOOL_APPROVAL_REQUEST_REASONS)[number];

export const TOOL_APPROVAL_MAIL_MAX_ADDRESSES = 500;
export const TOOL_APPROVAL_MAIL_MAX_SUBJECT_CHARS = 1_000;
export const TOOL_APPROVAL_MAIL_MAX_TEXT_CHARS = 20_000;
export const TOOL_APPROVAL_MAX_NAMED_FILES = 50;

const MailAddressesSchema = z
  .array(z.string().min(1).max(320))
  .max(TOOL_APPROVAL_MAIL_MAX_ADDRESSES)
  .nullable();
const FileNameSchema = z.string().min(1).max(255);

/**
 * The email a call sends by id, as the mail service held it when the question was asked.
 * `null` is a part that could not be read. Text other people wrote: shown, never obeyed.
 */
export const ToolApprovalMailSchema = z.object({
  service: z.string().min(1).max(100),
  kind: z.enum(['draft', 'reply']),
  to: MailAddressesSchema,
  cc: MailAddressesSchema,
  bcc: MailAddressesSchema,
  subject: z.string().max(TOOL_APPROVAL_MAIL_MAX_SUBJECT_CHARS).nullable(),
  text: z.string().max(TOOL_APPROVAL_MAIL_MAX_TEXT_CHARS).nullable(),
  /** The text goes on after what is here. */
  cut: z.boolean(),
  files: z.array(FileNameSchema).max(TOOL_APPROVAL_MAX_NAMED_FILES).nullable(),
  /** Names exactly this email; absent when it could not be read. */
  hash: ToolApprovalActionHashSchema.optional(),
});
export type ToolApprovalMail = z.infer<typeof ToolApprovalMailSchema>;

export const ToolApprovalRequestContextWireSchema = z.object({
  action_hash: ToolApprovalActionHashSchema.optional(),
  reason: z.enum(TOOL_APPROVAL_REQUEST_REASONS).optional(),
  expires_at: z.string().datetime({ offset: true }).optional(),
  agent: z.object({ id: z.string().min(1).max(200), name: z.string().min(1).max(200) }).optional(),
  /** What a cloud-computer screen step acts on, as the page in front reads. Page-provided text. */
  cloud_computer: z
    .object({
      action: z.enum(CLOUD_COMPUTER_ACTION_CLASSES),
      origin: z.string().max(2_000).nullable(),
      text: z.string().max(400).nullable(),
      form_action_origin: z.string().max(2_000).nullable(),
    })
    .optional(),
  task_scope: z.literal(true).optional(),
  mail: ToolApprovalMailSchema.optional(),
  /** What the files an argument names by address are called. */
  file_names: z
    .record(z.string().min(1).max(200), FileNameSchema)
    .refine((names) => Object.keys(names).length <= TOOL_APPROVAL_MAX_NAMED_FILES)
    .optional(),
});
export type ToolApprovalRequestContextWire = z.infer<typeof ToolApprovalRequestContextWireSchema>;

export interface ToolApprovalRequestContext {
  actionHash?: string;
  reason?: ToolApprovalRequestReason;
  expiresAt?: string;
  agent?: { id: string; name: string };
  cloudComputer?: {
    action: CloudComputerActionClass;
    origin: string | null;
    text: string | null;
    formActionOrigin: string | null;
  };
  /** The request offers Allow for this task. */
  taskScope?: true;
  mail?: ToolApprovalMail;
  fileNames?: Record<string, string>;
}

export interface ToolApprovalReview {
  riskTier: ToolApprovalRiskTier;
  destructive: boolean;
  scopes: ToolApprovalScope[];
}

export function readToolApprovalReview(raw: unknown): ToolApprovalReview | undefined {
  const parsed = ToolApprovalReviewWireSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  return {
    riskTier: parsed.data.risk_tier,
    destructive: parsed.data.destructive,
    scopes: [...new Set(parsed.data.approval_scopes)],
  };
}

export const TOOL_APPROVAL_SCOPE_DECISIONS: Readonly<
  Record<ToolApprovalScope, ToolApprovalDecisionValue>
> = Object.freeze({
  once: 'approved',
  session: 'approved-for-session',
  always: 'approved-always',
});
