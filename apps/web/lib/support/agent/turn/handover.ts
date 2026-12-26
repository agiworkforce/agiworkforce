import type {
  SupportAssistantPayload,
  SupportCaseHandover,
} from '@agiworkforce/cloud-contracts/support';
import type { SupportToolResult } from '@/lib/support/tools/types';
import type { SupportTurnRecommendation, SupportTurnThreadMessage } from '../turn-types';
import type { SupportTurnClassification } from './intent';

/** What a specialist reads first: the customer's words, what was checked and what was tried. */
export function buildHandover(
  thread: readonly SupportTurnThreadMessage[],
  checks: readonly Pick<SupportToolResult, 'tool' | 'summary'>[],
  verifiedFacts: SupportAssistantPayload['verifiedFacts'],
): Partial<SupportCaseHandover> {
  const customer = thread
    .filter((message) => message.author === 'user' && message.kind === 'message')
    .map((message) => message.body.trim())
    .filter(Boolean);
  const issue = customer.slice(-3).join('\n').slice(0, 2_000);
  const findings = [
    ...verifiedFacts,
    ...checks
      .filter((check) => check.summary)
      .map((check) => ({ label: check.tool.slice(0, 80), value: check.summary.slice(0, 200) })),
  ].slice(0, 20);
  const stepsTried = thread
    .filter((message) => message.author === 'ai' && message.kind === 'message')
    .slice(-5)
    .map((message) => message.body.replace(/\s+/g, ' ').trim().slice(0, 300))
    .filter(Boolean);
  return { issue, findings, stepsTried };
}

export function offerHuman(
  classification: SupportTurnClassification,
  reason: 'ai_unable' | 'ai_recommended',
  thread: readonly SupportTurnThreadMessage[],
  checks: readonly SupportToolResult[],
  verifiedFacts: SupportAssistantPayload['verifiedFacts'],
): SupportTurnRecommendation {
  return {
    kind: 'offer_human',
    reason,
    category: classification.category,
    priority: classification.priority,
    handover: buildHandover(thread, checks, verifiedFacts),
  };
}
