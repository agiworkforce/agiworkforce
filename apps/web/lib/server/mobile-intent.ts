import 'server-only';

import { randomBytes } from 'node:crypto';

import { classifyTaskLocally, estimateTokens } from '@agiworkforce/routing';
import { isFlagshipModel } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { SIRI_MESSAGE_SOURCE } from '@agiworkforce/cloud-contracts';
import { setActiveLeaf } from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import { applySecretHandlingToTexts } from '@/app/api/llm/v1/chat/completions/lib/secret-handling-gate';
import { accountAccessDecision } from '@/lib/auth/account-status';
import { orderInstructionBlocks } from '@/lib/prompts/instruction-precedence';
import { readAccountStatus } from '@/lib/auth/account-lifecycle';
import { assertCapabilityAvailable } from '@/lib/feature-flags/capability-gate';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
import { logger } from '@/lib/logger';
import { moderateManagedPrompt } from '@/lib/moderation';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { getNeonDb } from '@/lib/server/neon-db';
import type { MobileIntentTokenOwner } from '@/lib/server/mobile-intent-tokens';
import { mustAcceptTerms } from '@/lib/server/terms';
import { refuseWithoutAdultEligibility } from '@/lib/server/adult-eligibility-gate';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { evaluateManagedComputeAccess } from '@/lib/services/managed-compute-access';
import {
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  markManagedUsageProviderStarted,
  reserveManagedUsageRequest,
} from '@/lib/services/managed-usage-request-service';
import {
  MAX_OUTPUT_TOKENS,
  runScheduledCompletion,
  NoTrainingRouteError,
  UnattendedPolicyUnreadableError,
  selectUnattendedRoute,
  unreportedCallMicrousd,
} from '@/lib/services/scheduled-agent-executor';
import { failedRunSettlement } from '@/lib/services/managed-usage-accounting-service';
import { errorIsProviderFailure } from '@/lib/services/uncharged-day';
import { publicOrigin } from '@/lib/server/public-origin';

const TITLE_MAX_CHARS = 60;
const SAVE_ATTEMPTS = 2;
const NO_TRAINING_ANSWER =
  'No model on your plan keeps your chats out of training right now, so AGI could not answer. Try again later in the app.';
const SECRET_REFUSAL =
  'That question includes a secret, so AGI did not send it. Remove it and ask again.';
const ASK_DIRECTIVE =
  'The person asked this through Siri and will hear the answer spoken. Answer in plain sentences without markdown, lists, tables, links or code, in at most a few short paragraphs.';

export const MOBILE_INTENT_SIGN_IN_MESSAGE = 'Open AGI Mobile to sign in.';

export class MobileIntentRefusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'MobileIntentRefusal';
  }
}

async function saveAskConversation(
  db: DatabaseAdapter,
  owner: MobileIntentTokenOwner,
  input: { prompt: string; answer: string; model: string },
): Promise<string> {
  const title =
    input.prompt.length > TITLE_MAX_CHARS
      ? `${input.prompt.slice(0, TITLE_MAX_CHARS).trim()}…`
      : input.prompt;
  return db.transaction(async (tx) => {
    const [conversation] = await tx.query<{ id: string }>(
      `insert into web_conversations (user_id, organization_id, title, model, is_temporary)
       values ($1, $2, $3, $4, false)
       returning id`,
      [owner.userId, owner.organizationId, title, input.model],
    );
    if (!conversation) throw new Error('The Siri conversation was not created');
    const [question] = await tx.query<{ id: string }>(
      `insert into web_messages (conversation_id, role, content, model, metadata)
       values ($1, 'user', $2, $3, $4::jsonb)
       returning id`,
      [conversation.id, input.prompt, input.model, JSON.stringify({ source: SIRI_MESSAGE_SOURCE })],
    );
    const [answer] = await tx.query<{ id: string }>(
      `insert into web_messages (conversation_id, role, content, model, metadata, parent_id)
       values ($1, 'assistant', $2, $3, $4::jsonb, $5::uuid)
       returning id`,
      [
        conversation.id,
        input.answer,
        input.model,
        JSON.stringify({ source: SIRI_MESSAGE_SOURCE }),
        question?.id ?? null,
      ],
    );
    // A message that names its parent makes the chat a tree, which needs its end recorded.
    await setActiveLeaf(
      tx,
      {
        conversationId: conversation.id,
        userId: owner.userId,
        organizationId: owner.organizationId,
      },
      answer?.id ?? null,
    );
    return conversation.id;
  });
}

async function saveAskConversationOrNull(
  db: DatabaseAdapter,
  owner: MobileIntentTokenOwner,
  input: { prompt: string; answer: string; model: string },
): Promise<string | null> {
  for (let attempt = 1; attempt <= SAVE_ATTEMPTS; attempt += 1) {
    try {
      return await saveAskConversation(db, owner, input);
    } catch (error) {
      logger.error(
        { error, tokenId: owner.tokenId, attempt },
        '[mobile-intent] the answered conversation could not be saved',
      );
    }
  }
  return null;
}

export async function answerMobileIntentAsk(input: {
  request: Request;
  owner: MobileIntentTokenOwner;
  prompt: string;
  signal: AbortSignal;
}): Promise<{ text: string; conversationId: string | null }> {
  const { owner, prompt, request, signal } = input;
  const access = accountAccessDecision(await readAccountStatus(owner.userId));
  if (!access.allowed) throw new MobileIntentRefusal(403, 'account_unavailable', access.message);
  if (await mustAcceptTerms(owner.userId, 'mobile_intent')) {
    throw new MobileIntentRefusal(
      403,
      'terms_acceptance_required',
      'Open AGI Mobile to review the updated terms.',
    );
  }
  const ageRefusal = await refuseWithoutAdultEligibility({
    userId: owner.userId,
    origin: publicOrigin(request),
    returnTo: '/chat',
    gate: 'mobile_intent',
  });
  if (ageRefusal) {
    throw new MobileIntentRefusal(ageRefusal.status, ageRefusal.code, ageRefusal.message);
  }
  const moderation = moderateManagedPrompt({ userId: owner.userId, segments: [prompt] });
  if (!moderation.allowed) {
    throw new MobileIntentRefusal(400, 'content_policy_violation', moderation.refusal);
  }
  const secrets = await applySecretHandlingToTexts(owner.userId, [prompt]);
  if (secrets.action === 'blocked') {
    throw new MobileIntentRefusal(400, 'secret_handling_blocked', SECRET_REFUSAL);
  }
  const providerPrompt = secrets.texts[0] ?? prompt;

  const db = createClaimedUserScopedDb(getNeonDb(), {
    userId: owner.userId,
    organizationId: owner.organizationId,
  });
  const entitlement = await resolveEntitlementBundle(db, owner.userId, {
    workspaceOrganizationId: owner.organizationId,
  });
  await assertCapabilityAvailable(
    buildFlagSubject(request, {
      userId: owner.userId,
      workspaceId: owner.organizationId,
      role: null,
      plan: entitlement.plan,
      surface: 'mobile',
    }),
    'canChat',
    'Chat',
  );
  const decision = await evaluateManagedComputeAccess(
    db,
    owner.userId,
    entitlement.subscription,
    'mobile',
    { organizationId: owner.organizationId },
  );
  if (!decision.allowed) throw new MobileIntentRefusal(403, decision.code, decision.reason);

  const taskType = classifyTaskLocally(prompt, []).type;
  const routeScope = { db, userId: owner.userId, organizationId: owner.organizationId };
  const routeTo = (selection: string) =>
    selectUnattendedRoute(routeScope, selection, taskType, entitlement.plan, false);
  let route: Awaited<ReturnType<typeof routeTo>>;
  try {
    route = owner.defaultModelId
      ? await routeTo(owner.defaultModelId).catch(() => routeTo('auto'))
      : await routeTo('auto');
  } catch (error) {
    if (error instanceof NoTrainingRouteError) {
      throw new MobileIntentRefusal(503, 'no_training_model_available', NO_TRAINING_ANSWER);
    }
    if (error instanceof UnattendedPolicyUnreadableError) {
      throw new MobileIntentRefusal(503, error.code, error.message);
    }
    throw error;
  }
  const messages = [
    ...orderInstructionBlocks([{ layer: 'system', text: ASK_DIRECTIVE }]).map(({ text }) => ({
      role: 'system' as const,
      content: text,
    })),
    { role: 'user' as const, content: providerPrompt },
  ];
  const estimatedPromptTokens =
    estimateTokens(messages.map(({ content }) => content).join('\n'), route.modelKey) + 32;
  const estimatedCostMicrousd = LLMCostCalculator.estimateCostMicrousd(
    route.provider,
    route.modelKey,
    estimatedPromptTokens,
    MAX_OUTPUT_TOKENS,
  );
  const requestId = randomBytes(16).toString('hex');
  const reservation = await reserveManagedUsageRequest({
    db,
    userId: owner.userId,
    organizationId: owner.organizationId,
    idempotencyKey: `mobile-intent:${owner.tokenId}:${requestId}`,
    requestHash: fingerprintManagedUsageRequest({
      kind: 'mobile_intent_ask',
      tokenId: owner.tokenId,
      requestId,
      prompt,
      provider: route.provider,
      model: route.modelKey,
    }),
    provider: route.provider,
    model: route.modelKey,
    estimatedCostMicrousd,
    leaseSeconds: 120,
    planTier: entitlement.plan,
    isFlagship: isFlagshipModel(route.modelKey),
  });

  let completed = false;
  let emptyAnswerMicrousd = 0;
  try {
    await markManagedUsageProviderStarted(reservation);
    const completion = await runScheduledCompletion({ messages, route, signal });
    if (!completion.text) {
      emptyAnswerMicrousd =
        completion.costMicrousd || unreportedCallMicrousd(route, estimatedPromptTokens);
      throw new Error('The model returned no answer');
    }
    completed = true;
    await finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'completed',
      actualCostMicrousd: completion.costMicrousd,
      usage: {
        type: 'mobile_intent_ask',
        provider: route.provider,
        model: route.modelKey,
        promptTokens: completion.promptTokens,
        completionTokens: completion.completionTokens,
        totalTokens: completion.totalTokens,
      },
    });
    const conversationId = await saveAskConversationOrNull(db, owner, {
      prompt,
      answer: completion.text,
      model: route.modelKey,
    });
    return { text: completion.text, conversationId };
  } catch (error) {
    if (!completed) {
      await finalizeManagedUsageRequest({
        ...reservation,
        ...failedRunSettlement({
          spentMicrousd:
            emptyAnswerMicrousd ||
            unreportedCallMicrousd(route, estimatedPromptTokens, { error, signal }),
          delivered: false,
          neverCharged: !signal.aborted && errorIsProviderFailure(error),
        }),
        usage: {
          type: 'mobile_intent_ask',
          reason: error instanceof Error ? error.message : String(error),
        },
      }).catch((releaseError: unknown) => {
        logger.error(
          { error: releaseError, tokenId: owner.tokenId },
          '[mobile-intent] the usage reservation could not be released',
        );
      });
    }
    throw error;
  }
}
