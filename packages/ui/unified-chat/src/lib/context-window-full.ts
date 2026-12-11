import { chatContextUpgradeAvailable, isContextWindowFullCode } from '@agiworkforce/types';
import { translateUi } from '@agiworkforce/ui';

/**
 * A chat that reached its plan's context cap (`context_window_full`, spec
 * plan-context-window R2 and R4), or came close to it. Every surface reads this
 * one shape, so the card's copy and its actions cannot drift between them. The
 * code is not a managed quota block: it offers a new chat first and never
 * becomes an Upgrade-only paywall.
 */
export interface ContextWindowFullState {
  /**
   * `'almost_full'` when the chat passed the share of its budget at which a
   * new chat is offered and still takes messages; absent or `'full'` when the
   * turn was refused.
   */
  stage?: 'full' | 'almost_full';
  /** False for a temporary chat: a new chat opens blank, with no summary to carry. */
  continueWithSummary: boolean;
  /** True only when a self-serve plan above the caller's holds longer chats. */
  showUpgrade: boolean;
  /**
   * The chat holds a Local or own-key message. Its summary would be written on
   * a managed route, so the server refuses it (spec plan-context-window R3) and
   * a new chat with a summary is not offered; the card says why instead.
   */
  holdsLocalOrOwnKey?: true;
}

/** Reads `error.context_window` from a refusal body, or null when it is absent or malformed. */
export function readContextWindowFullDetails(value: unknown): ContextWindowFullState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const continueWithSummary = record['continue_with_summary'];
  const showUpgrade = record['show_upgrade_cta'];
  if (typeof continueWithSummary !== 'boolean' || typeof showUpgrade !== 'boolean') return null;
  return { continueWithSummary, showUpgrade };
}

export interface ResolveContextWindowFullInput {
  /** The error code the failed turn carries. */
  errorCode: unknown;
  /** `error.context_window` when the client kept it; the plan and chat decide otherwise. */
  details?: unknown;
  isTemporary: boolean;
  planTier: string | null | undefined;
  /** The transcript the client holds has a Local or own-key message. */
  holdsLocalOrOwnKeyMessages?: boolean;
}

/**
 * The card for a turn refused as full, or null for any other turn. Without the
 * server's details (a reloaded transcript, a client that does not keep them),
 * it answers from the same catalog function the server used.
 */
export function resolveContextWindowFull(
  input: ResolveContextWindowFullInput,
): ContextWindowFullState | null {
  if (typeof input.errorCode !== 'string' || !isContextWindowFullCode(input.errorCode)) {
    return null;
  }
  const state = readContextWindowFullDetails(input.details) ?? {
    continueWithSummary: !input.isTemporary,
    showUpgrade: chatContextUpgradeAvailable(input.planTier),
  };
  // A temporary chat's New chat carries no summary, so it stays on offer.
  if (input.holdsLocalOrOwnKeyMessages && !input.isTemporary) {
    return { ...state, continueWithSummary: false, holdsLocalOrOwnKey: true };
  }
  return state;
}

/**
 * The card for an answered turn the server marked as close to the cap
 * (`metadata.contextWindow`, from the `X-AGI-Context-Window` header), or null.
 * The chat still works, so the card is an offer the person can dismiss.
 */
export function resolveContextWindowAlmostFull(input: {
  notice: unknown;
  holdsLocalOrOwnKeyMessages?: boolean;
  isTemporary: boolean;
}): ContextWindowFullState | null {
  if (!input.notice || typeof input.notice !== 'object' || Array.isArray(input.notice)) return null;
  if ((input.notice as Record<string, unknown>)['stage'] !== 'almost_full') return null;
  const details = readContextWindowFullDetails(input.notice);
  if (!details) return null;
  if (input.holdsLocalOrOwnKeyMessages && !input.isTemporary) {
    return {
      ...details,
      stage: 'almost_full',
      continueWithSummary: false,
      holdsLocalOrOwnKey: true,
    };
  }
  return { ...details, stage: 'almost_full' };
}

/**
 * One short clause for every variant: the buttons name what happens next, so
 * the notice stays under one line (experience contract, principle 13). A
 * temporary chat reads the same; its New chat just carries no summary.
 */
export function contextWindowFullMessage(state?: ContextWindowFullState): string {
  if (state?.stage === 'almost_full') {
    return translateUi('chat', 'contextWindowFull.almostFull', 'This chat is almost full.');
  }
  if (state?.holdsLocalOrOwnKey) {
    return translateUi(
      'chat',
      'contextWindowFull.localOrOwnKey',
      "Full. This chat can't be summarized.",
    );
  }
  return translateUi('chat', 'contextWindowFull.full', 'This chat is full.');
}

/** The action that opens a new chat carrying a summary of this one. */
export function contextWindowNewChatWithSummaryLabel(): string {
  return translateUi('chat', 'contextWindowFull.newChatWithSummary', 'New chat with summary');
}

/**
 * The upgrade action. A paid plan summarises in place, so upgrading is how this
 * chat goes on; the label says so and names no plan (D-2026-12-07-01).
 */
export function contextWindowUpgradeLabel(): string {
  return translateUi('chat', 'contextWindowFull.upgradeToContinue', 'Upgrade to continue here');
}

export function contextWindowFullSummaryFailedMessage(): string {
  return translateUi('chat', 'contextWindowFull.summaryFailed', "Couldn't summarize this chat.");
}

export interface ContinuedFromLabel {
  /** The words before the link, or the whole line when there is no link. */
  before: string;
  /** The original's title, shown as the link; null when the original is gone or unreadable. */
  linkText: string | null;
  /** The words after the link, for a locale that puts the title first. */
  after: string;
}

/** Stands in for the title so the translated sentence can be split around it. */
const TITLE_SENTINEL = '\u0001';

/**
 * The continuation header's words. The original's title is the link, so the
 * translated sentence is split around its slot rather than concatenated, which
 * keeps the word order each locale chose.
 */
export function continuedFromLabel(
  original: { conversationId: string | null; title: string | null } | null | undefined,
): ContinuedFromLabel {
  const title = original?.title?.trim();
  const earlier = translateUi('chat', 'continuedFrom.earlier', 'Continued from an earlier chat');
  if (!original?.conversationId) return { before: earlier, linkText: null, after: '' };
  // An original that still exists but has no title yet is still linked: the
  // whole line is the link.
  if (!title) return { before: '', linkText: earlier, after: '' };
  const template = translateUi('chat', 'continuedFrom.withTitle', 'Continued from {{title}}', {
    title: TITLE_SENTINEL,
    interpolation: { escapeValue: false },
  });
  const slot = template.indexOf(TITLE_SENTINEL);
  if (slot === -1) return { before: template, linkText: title, after: '' };
  // The template's own spacing is kept: some locales attach a particle to the title.
  return {
    before: template.slice(0, slot),
    linkText: title,
    after: template.slice(slot + TITLE_SENTINEL.length),
  };
}
