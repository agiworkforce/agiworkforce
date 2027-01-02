// The approval gate for one tool call, as a table: array order is precedence.
// The injection escalation below is a mitigation, not a proof.

import { isDeviceStepTool } from '@agiworkforce/local-runtime-contract';
import type { CloudComputerDisposition } from '@agiworkforce/cloud-contracts';
import {
  cloudHostStepEntersText,
  cloudHostStepNeedsAssessment,
  cloudHostStepRunsUnasked,
} from '@/lib/device-steps/cloud-host-steps';
import { parseQualifiedToolName, type WebMcpToolDef } from '@/lib/mcp-tool-executor';
import type { ToolAnnotations } from './tool-metadata';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import type { ConnectorToolPermissionLevel } from './connector-tool-permissions';
import {
  isSensitiveSourceTool,
  policyAutoApprovesTool,
  resolveToolMetadata,
  replayedToolResultMayHoldOutsideContent,
  toolAcceptsUntrustedContent,
  toolCreatesEgressPath,
  toolFetchesUrl,
  toolPersistsModelText,
  toolSendsOutward,
  toolWritesThroughConnector,
} from './tool-metadata';

export const TOOL_CALL_GATE_REASONS = [
  'blocked_by_user_permission',
  'always_allow',
  'user_requires_approval',
  'manual_approval_mode',
  'auto_approval_mode',
  'account_default_read_only',
  'lethal_trifecta',
  'cloud_computer_requires_approval',
  'cloud_computer_screen_step',
  'cloud_computer_blocked',
  'cloud_computer_takeover',
] as const;

export type ToolCallGateReason = (typeof TOOL_CALL_GATE_REASONS)[number];

export type ToolCallGateVerdict = 'allow' | 'ask' | 'deny';

export interface ToolCallGate {
  verdict: ToolCallGateVerdict;
  reason: ToolCallGateReason;
  /** Which row of the published precedence table decided this call. */
  rank: number;
  /**
   * A cloud-computer step that asks only because outside content could have
   * written its address, so the card speaks of sending data rather than of
   * the page's action.
   */
  heldForOutsideContent?: true;
  /**
   * Rank 11 asked for a call the injection check also holds for. Every MCP or
   * connector turn runs in `manual` mode, so rank 11 decides before rank 12 can,
   * and without this the card would name the approval level and offer grants
   * that rank 7 never honours while the check holds.
   */
  heldForInjection?: true;
}

/** The call asks because of the injection check, whichever rank decided it. */
export function gateHeldForInjection(gate: ToolCallGate): boolean {
  return gate.reason === 'lethal_trifecta' || gate.heldForInjection === true;
}

/** What the turn is, shared by every call gated in it. */
export interface ToolCallGateContext {
  approvalMode: 'auto' | 'manual';
  toolApprovalPolicy: ToolApprovalPolicy;
  unattended: boolean;
  unattendedEscalationPauses?: boolean;
  deviceHostPresent: boolean;
  /**
   * The turn drives the user's cloud computer. Its device steps never reach the
   * paired-device rank: a cloud computer holds no grant of its own.
   */
  cloudHostPresent: boolean;
  untrustedContentInContext: boolean;
  /**
   * The run was started by an event an outside system wrote (a trigger). It
   * arms the injection check for outward calls only, the way untrusted content
   * does in a chat under Auto, so a search or sandbox code still runs.
   */
  untrustedEventInContext?: boolean;
  sensitiveSourceAvailable: boolean;
  /**
   * Normalized URLs the run may open at that exact address: the person's own
   * messages, addresses they approved and structured search-result links.
   * Owned by `turn-trust-context.ts`; text a page, tool or event wrote never
   * adds one.
   */
  knownUrls?: ReadonlySet<string>;
  /**
   * The page fetch takes the place of one the provider would have run, and
   * keeps its rule: an address in `knownUrls` opens, any other asks.
   */
  fetchStandsInForProvider?: boolean;
  /**
   * The part of `knownUrls` whose whole site the run may open: only what the
   * person wrote or approved. A search-result link is never one, because
   * whoever runs the result's site chooses what a search returns. Absent, no
   * site is cleared.
   */
  siteClearingUrls?: ReadonlySet<string>;
  /**
   * The run is acting on a skill a connected MCP server published. The skills
   * extension requires a person's approval for each code execution made while
   * acting on such a skill, so code tools escalate like the injection check.
   */
  actingOnServerSkill?: boolean;
}

/** What this one call is. */
export interface ToolCallGateRequest {
  qualifiedName: string;
  savedLevel: ConnectorToolPermissionLevel | undefined;
  batchIntroducesUntrustedContent: boolean;
  annotations?: ToolAnnotations;
  args?: Readonly<Record<string, unknown>>;
  /**
   * What the cloud computer's safety plane read for this step from the page
   * in front (`cloud-host-safety.ts`). Absent for a step that needs one, it
   * reads as a page that could not be read: the step asks.
   */
  cloudComputerDisposition?: CloudComputerDisposition;
  /** The origin of that page. Absent or unreadable, it is a site nobody cleared. */
  cloudComputerSite?: string | null;
}

export type ToolCallGateSubject = ToolCallGateContext &
  ToolCallGateRequest & { readonly injectionEscalation: boolean };

// `escalate` asks interactively and denies unattended unless the run can pause: never falls through to allow.
type ToolCallGateOutcome = ToolCallGateVerdict | 'escalate';

export interface ToolCallGateRank {
  rank: number;
  reason: ToolCallGateReason;
  outcome: ToolCallGateOutcome;
  applies: (subject: ToolCallGateSubject) => boolean;
}

export const TOOL_CALL_GATE_RANKS: readonly ToolCallGateRank[] = Object.freeze([
  {
    rank: 1,
    reason: 'blocked_by_user_permission',
    outcome: 'deny',
    applies: (subject) => subject.savedLevel === 'deny',
  },
  // A cloud-computer turn decides every device step here, before the paired
  // device rank below can allow it. A step the person's rules forbid, or that
  // reaches a blocked address, is refused; a password, card or CAPTCHA step is
  // handed to the person and never runs; commands, file writes, review-flagged
  // steps, unlisted steps and screen steps that submit, send, pay or change an
  // account ask; reading, browsing and ordinary input run.
  {
    rank: 2,
    reason: 'cloud_computer_blocked',
    outcome: 'deny',
    applies: (subject) =>
      subject.cloudHostPresent &&
      isDeviceStepTool(subject.qualifiedName) &&
      subject.cloudComputerDisposition === 'never',
  },
  {
    rank: 3,
    reason: 'cloud_computer_takeover',
    outcome: 'deny',
    applies: (subject) =>
      subject.cloudHostPresent &&
      isDeviceStepTool(subject.qualifiedName) &&
      subject.cloudComputerDisposition === 'take_over',
  },
  {
    rank: 4,
    reason: 'cloud_computer_requires_approval',
    outcome: 'escalate',
    applies: (subject) =>
      subject.cloudHostPresent &&
      isDeviceStepTool(subject.qualifiedName) &&
      (cloudStepAsksForItsAction(subject) ||
        navigationLeavesClearedSites(subject) ||
        textLeavesClearedSites(subject)),
  },
  {
    rank: 5,
    reason: 'cloud_computer_screen_step',
    outcome: 'allow',
    applies: (subject) => subject.cloudHostPresent && isDeviceStepTool(subject.qualifiedName),
  },
  // A device step the paired device approves itself, except a command run
  // while a server's skill is in the run: that falls to the escalation ranks.
  {
    rank: 6,
    reason: 'auto_approval_mode',
    outcome: 'allow',
    applies: (subject) =>
      subject.deviceHostPresent &&
      isDeviceStepTool(subject.qualifiedName) &&
      !toolCallRunsCodeForServerSkill(subject),
  },
  {
    rank: 7,
    reason: 'lethal_trifecta',
    outcome: 'escalate',
    applies: (subject) =>
      (subject.savedLevel === 'allow' || standInFetchOfUnshownAddress(subject)) &&
      subject.injectionEscalation,
  },
  {
    rank: 8,
    reason: 'always_allow',
    outcome: 'allow',
    applies: (subject) => subject.savedLevel === 'allow',
  },
  {
    rank: 9,
    reason: 'user_requires_approval',
    outcome: 'ask',
    applies: (subject) => subject.savedLevel === 'ask',
  },
  {
    rank: 10,
    reason: 'account_default_read_only',
    outcome: 'allow',
    applies: (subject) =>
      subject.approvalMode === 'manual' &&
      !subject.injectionEscalation &&
      policyAutoApprovesTool(
        subject.toolApprovalPolicy,
        subject.qualifiedName,
        subject.annotations,
      ),
  },
  {
    rank: 11,
    reason: 'manual_approval_mode',
    outcome: 'ask',
    applies: (subject) => subject.approvalMode === 'manual',
  },
  {
    rank: 12,
    reason: 'lethal_trifecta',
    outcome: 'escalate',
    applies: (subject) => subject.injectionEscalation,
  },
  {
    rank: 13,
    reason: 'auto_approval_mode',
    outcome: 'allow',
    applies: () => true,
  },
] satisfies readonly ToolCallGateRank[]);

const CONTEXT_URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const CLOSING_FOR_OPENING: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

export function normalizeContextUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function trimUrlCandidate(candidate: string): string {
  let end = candidate.length;
  while (end > 0) {
    const last = candidate[end - 1]!;
    if ('.,;:!?'.includes(last)) {
      end -= 1;
      continue;
    }
    const opening = CLOSING_FOR_OPENING[last];
    if (opening) {
      const body = candidate.slice(0, end);
      if (body.split(last).length > body.split(opening).length) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  return candidate.slice(0, end);
}

/** Every http(s) URL written out in the given texts, normalized; nothing is inferred or matched loosely. */
export function collectContextUrls(texts: Iterable<string>): Set<string> {
  const urls = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(CONTEXT_URL_PATTERN)) {
      const normalized = normalizeContextUrl(trimUrlCandidate(match[0]));
      if (normalized) urls.add(normalized);
    }
  }
  return urls;
}

type GateSubjectLegs = Omit<ToolCallGateSubject, 'injectionEscalation'>;

function fetchTargetIsKnown(subject: GateSubjectLegs): boolean {
  const target = normalizeContextUrl(subject.args?.['url']);
  return target !== null && subject.knownUrls?.has(target) === true;
}

function fetchStandsIn(subject: GateSubjectLegs): boolean {
  return subject.fetchStandsInForProvider === true && toolFetchesUrl(subject.qualifiedName);
}

function standInFetchOfUnshownAddress(subject: GateSubjectLegs): boolean {
  return fetchStandsIn(subject) && !fetchTargetIsKnown(subject);
}

function cloudStepAsksForItsAction(subject: GateSubjectLegs): boolean {
  return (
    !cloudHostStepRunsUnasked(subject.qualifiedName, subject.args) ||
    subject.cloudComputerDisposition === 'ask' ||
    (cloudHostStepNeedsAssessment(subject.qualifiedName) &&
      subject.cloudComputerDisposition === undefined)
  );
}

// A site is its host without a leading `www.`: the person who names
// example.com means www.example.com too. Scheme and port do not change who
// receives the request.
function siteOf(url: string): string | null {
  try {
    const host = new URL(url).hostname;
    return host ? host.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

// Outside content or an event is in the run and something private is
// reachable: the two legs an injected instruction needs before an address it
// writes can carry data out.
function injectionLegsArmed(subject: GateSubjectLegs): boolean {
  return (
    subject.sensitiveSourceAvailable &&
    (subject.untrustedContentInContext ||
      subject.batchIntroducesUntrustedContent ||
      subject.untrustedEventInContext === true)
  );
}

// The cloud computer opening a site the person never showed, once both legs
// are armed: the address is model-built and its query string can carry what
// the screen holds. A site the person named and a site they approved earlier
// in the run stay unasked; a search result opens only at its exact address.
function navigationLeavesClearedSites(subject: GateSubjectLegs): boolean {
  if (subject.qualifiedName !== 'device_browser_navigate' || !injectionLegsArmed(subject)) {
    return false;
  }
  const target = normalizeContextUrl(subject.args?.['url']);
  if (target === null) return true;
  if (subject.knownUrls?.has(target) === true) return false;
  return !siteIsCleared(target, subject.siteClearingUrls);
}

function siteIsCleared(url: string, cleared: ReadonlySet<string> | undefined): boolean {
  const site = siteOf(url);
  if (site === null) return false;
  for (const clearing of cleared ?? []) {
    if (siteOf(clearing) === site) return true;
  }
  return false;
}

/**
 * Whether text the model enters may reach the page in front unasked. What is
 * typed leaves the computer with no submission, so once both legs are armed
 * only a site the person named or approved takes it. The person is asked once
 * per site, not per keystroke: the answer clears the site for the run. The
 * executor asks this again about the page it is about to type into.
 */
export function cloudTextMayReachSite(
  origin: string | null | undefined,
  legs: Pick<
    ToolCallGateContext,
    | 'sensitiveSourceAvailable'
    | 'untrustedContentInContext'
    | 'untrustedEventInContext'
    | 'siteClearingUrls'
  >,
): boolean {
  const armed =
    legs.sensitiveSourceAvailable &&
    (legs.untrustedContentInContext || legs.untrustedEventInContext === true);
  return !armed || (typeof origin === 'string' && siteIsCleared(origin, legs.siteClearingUrls));
}

function textLeavesClearedSites(subject: GateSubjectLegs): boolean {
  return (
    cloudHostStepEntersText(subject.qualifiedName, subject.args) &&
    !cloudTextMayReachSite(subject.cloudComputerSite, {
      ...subject,
      untrustedContentInContext:
        subject.untrustedContentInContext || subject.batchIntroducesUntrustedContent,
    })
  );
}

// A call that reaches outside the account: a send or post, a connector tool
// that changes something, a tool with no metadata, or a page fetch whose URL
// the conversation has not already shown (a URL the model built can carry data
// out in its query string). Search and sandbox code are not in it.
function callActsOutward(subject: GateSubjectLegs): boolean {
  return (
    toolSendsOutward(subject.qualifiedName, subject.annotations) ||
    toolWritesThroughConnector(subject.qualifiedName, subject.annotations) ||
    (toolFetchesUrl(subject.qualifiedName) && !fetchTargetIsKnown(subject))
  );
}

// Untrusted content, a reachable sensitive source and an egress call, all at once.
// An undeclared tool counts as creating an egress path. Under `autonomous` the
// egress leg is a call that acts outward; those ask there anyway (E29), so the
// leg makes a saved or conversation allow for one ask again, and makes a fetch
// of an unshown URL ask. Code, search and fetches of shown URLs run. A trigger's
// event arms the leg for outward calls under every policy, so a crafted event
// never sends, posts or writes through a connector without a fresh approval.
export function toolCallCompletesTrifecta(subject: GateSubjectLegs): boolean {
  if (!subject.sensitiveSourceAvailable) return false;
  const outward = callActsOutward(subject);
  if (subject.untrustedEventInContext === true && outward) return true;
  const egress =
    subject.toolApprovalPolicy === 'autonomous'
      ? outward
      : toolCreatesEgressPath(subject.qualifiedName);
  return (subject.untrustedContentInContext || subject.batchIntroducesUntrustedContent) && egress;
}

// A memory or a scheduled task's prompt written while outside content or an
// event is in the run. It needs no send and no private source: the planted
// text is read back later as the person's own, in chats and unattended runs.
export function toolCallPlantsStandingText(subject: GateSubjectLegs): boolean {
  return (
    toolPersistsModelText(subject.qualifiedName) &&
    (subject.untrustedContentInContext ||
      subject.batchIntroducesUntrustedContent ||
      subject.untrustedEventInContext === true)
  );
}

// Code run while a server's skill is in the run: the skill's text may be what
// asked for it, and no level lets that run without a person's approval.
export function toolCallRunsCodeForServerSkill(subject: GateSubjectLegs): boolean {
  return (
    subject.actingOnServerSkill === true &&
    resolveToolMetadata(subject.qualifiedName, subject.annotations).actionClass === 'execute'
  );
}

/** The one escalation ranks 7, 10 and 12 read; its machine reason stays `lethal_trifecta`. */
export function toolCallEscalatesForInjection(subject: GateSubjectLegs): boolean {
  if (fetchStandsIn(subject)) return standInFetchOfUnshownAddress(subject);
  return (
    toolCallCompletesTrifecta(subject) ||
    toolCallPlantsStandingText(subject) ||
    toolCallRunsCodeForServerSkill(subject)
  );
}

export function resolveToolCallGate(
  request: ToolCallGateRequest,
  context: ToolCallGateContext,
): ToolCallGate {
  const partial = { ...context, ...request };
  const subject: ToolCallGateSubject = {
    ...partial,
    injectionEscalation: toolCallEscalatesForInjection(partial),
  };
  const lastRank = TOOL_CALL_GATE_RANKS[TOOL_CALL_GATE_RANKS.length - 1]!;
  const matched = TOOL_CALL_GATE_RANKS.find((rank) => rank.applies(subject)) ?? lastRank;
  const heldForOutsideContent =
    matched.reason === 'cloud_computer_requires_approval' && !cloudStepAsksForItsAction(partial);
  const heldForInjection = matched.reason === 'manual_approval_mode' && subject.injectionEscalation;
  return {
    ...(heldForOutsideContent ? { heldForOutsideContent: true as const } : {}),
    ...(heldForInjection ? { heldForInjection: true as const } : {}),
    verdict:
      matched.outcome === 'escalate'
        ? context.unattended && context.unattendedEscalationPauses !== true
          ? 'deny'
          : 'ask'
        : matched.outcome,
    reason: matched.reason,
    rank: matched.rank,
  };
}

// A batch is gated before any of it runs, so another call in it counts.
// The call being gated does not: its content does not exist yet.
export function batchIntroducesUntrustedContent(
  callId: string,
  batch: readonly { id: string; qualifiedName: string }[],
): boolean {
  return batch.some(
    (other) => other.id !== callId && toolAcceptsUntrustedContent(other.qualifiedName),
  );
}

// The U leg for a result this turn just produced. The executor's provenance verdict,
// when it has one, outranks the tool's declared default. A failed call of our own tools says
// only what we wrote; a failed device step still returns what the command printed or the page
// showed, and a connector's error is its server's own text, so those two count.
export function toolResultCarriesUntrustedContent(
  qualifiedName: string,
  result: { isError: boolean; untrustedContent?: boolean },
): boolean {
  if (result.isError) {
    return isDeviceStepTool(qualifiedName)
      ? toolAcceptsUntrustedContent(qualifiedName)
      : parseQualifiedToolName(qualifiedName) !== null;
  }
  return result.untrustedContent ?? toolAcceptsUntrustedContent(qualifiedName);
}

// The U leg's tool half: a call already in the transcript that returned third-party content.
export function untrustedToolContentInContext(priorToolCallNames: readonly string[]): boolean {
  return priorToolCallNames.some((name) => replayedToolResultMayHoldOutsideContent(name));
}

export function privateToolContentInContext(priorToolCallNames: readonly string[]): boolean {
  return priorToolCallNames.some((name) => resolveToolMetadata(name).readsPrivateData === true);
}

// The S leg: derived from the offered catalog, so it over-triggers rather than under-triggers.
export function sensitiveSourceReachable(input: {
  privateContextPresent: boolean;
  offeredTools: readonly Pick<WebMcpToolDef, 'qualifiedName' | 'origin'>[];
  availableToolNames: readonly string[];
}): boolean {
  return (
    input.privateContextPresent ||
    input.offeredTools.some((def) => isSensitiveSourceTool(def)) ||
    input.availableToolNames.some((name) => isSensitiveSourceTool({ qualifiedName: name }))
  );
}
