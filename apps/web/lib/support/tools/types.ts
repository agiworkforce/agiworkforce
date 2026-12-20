import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportActionProposal } from '@agiworkforce/cloud-contracts/support';
import type { z } from 'zod';

import type { StaffContext } from '@/lib/server/staff-access';

/**
 * The support tool seam (docs/specs/support-ecosystem/README.md, "Seams"). The
 * assistant's turn runner and the desk call tools only through an invoker bound
 * to one conversation and one verified viewer; a tool never takes an account,
 * a user id or a provider id as input, so a model cannot point a tool at
 * another account by naming it.
 */

/**
 * read: looks only. propose: offers a card the customer must confirm. action: runs
 * at once, reserved for a change that cannot charge, refund or remove anything
 * (its definition says why it needs no card).
 */
export type SupportToolKind = 'read' | 'propose' | 'action';

/** Who is asking. The account a tool reads is always the conversation's verified owner. */
export type SupportToolViewer =
  /**
   * The customer's turn (the assistant acting for them), as the server resolved
   * the caller: `sessionKey` is the account id when signed in, else the
   * `__Host-anon-session-id` value; `userId` is null when signed out.
   */
  | { kind: 'customer'; userId: string | null; sessionKey: string }
  /** A specialist working the case, with the capability the staff console resolved. */
  | { kind: 'staff'; userId: string; staff: StaffContext };

/** A flat value a model may read. No objects, so nothing unreviewed rides along. */
export type SupportToolScalar = string | number | boolean | null;

/** A table row inside findings, flat like the findings themselves. */
export type SupportToolRow = Readonly<Record<string, SupportToolScalar>>;

/** At most this many rows in one findings list. */
export const SUPPORT_TOOL_MAX_ROWS = 10;

/**
 * What a tool verified, safe for the model and for staff: no card numbers, no
 * email addresses, no provider ids, no fraud signals, no internal notes. A list
 * value holds at most SUPPORT_TOOL_MAX_ROWS rows; a row that a propose tool can
 * act on carries a server-made `ref` (such as `charge_1`) in place of the
 * provider's id.
 */
export type SupportToolFindings = Readonly<
  Record<string, SupportToolScalar | readonly SupportToolRow[]>
>;

export type SupportToolRunStatus = 'succeeded' | 'failed' | 'refused';

export interface SupportToolResult {
  /** support_tool_runs.id: every run, refused ones included, is recorded. */
  runId: string;
  tool: string;
  status: SupportToolRunStatus;
  /** One customer-safe sentence saying what was verified, or why not. */
  summary: string;
  findings: SupportToolFindings;
  /**
   * A propose tool's confirmation card, computed on the server. It never holds
   * a confirmation token: the owner's client mints one when it opens the card.
   */
  proposal?: SupportActionProposal;
  errorCode?: string;
  /** True when this result is the stored outcome of an earlier run with the same idempotency key. */
  replayed?: boolean;
}

export interface SupportToolDefinitionView {
  /** `^[a-z][a-z0-9_.]{0,63}$`, such as `billing.transactions`. */
  name: string;
  kind: SupportToolKind;
  /** Model-facing description. */
  description: string;
  /** JSON Schema of the input object. Never has a user, account or provider id field. */
  inputSchema: Readonly<Record<string, unknown>>;
}

export interface SupportToolInvokeOptions {
  /** 8 to 120 characters; the same key in the same conversation returns the first result. */
  idempotencyKey: string;
}

export interface SupportToolInvoker {
  readonly conversationId: string;
  /** Only the tools this viewer may use now (a signed-out customer gets no account tools). */
  definitions(): SupportToolDefinitionView[];
  invoke(
    name: string,
    rawInput: unknown,
    options: SupportToolInvokeOptions,
  ): Promise<SupportToolResult>;
}

/** The verified subject of a run, resolved by the registry from the conversation row. */
export interface SupportToolSubject {
  conversationId: string;
  ticketId: string | null;
  /** The account the conversation belongs to, or null for a signed-out conversation. */
  accountUserId: string | null;
}

export interface SupportToolContext {
  /** Service connection; every account query names the subject explicitly. */
  db: DatabaseAdapter;
  viewer: SupportToolViewer;
  subject: SupportToolSubject;
  now: Date;
}

/** What a tool returns before the registry records it. */
export interface SupportToolOutcome {
  status: SupportToolRunStatus;
  summary: string;
  findings: SupportToolFindings;
  proposal?: SupportActionProposal;
  errorCode?: string;
}

export interface SupportToolDefinition<TInput = unknown> {
  name: string;
  kind: SupportToolKind;
  description: string;
  input: z.ZodType<TInput>;
  /** True when the tool reads the subject's account: refused for a signed-out conversation. */
  needsAccount: boolean;
  run(context: SupportToolContext, input: TInput): Promise<SupportToolOutcome>;
  /**
   * A propose tool's card for a replayed run, rebuilt from the stored proposal
   * the recorded findings name (the card itself is not stored in the run).
   */
  rebuildProposal?(
    context: SupportToolContext,
    findings: SupportToolFindings,
  ): Promise<SupportActionProposal | undefined>;
}

export class SupportToolRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'SupportToolRefusal';
  }
}
