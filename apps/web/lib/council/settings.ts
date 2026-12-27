import 'server-only';

import {
  COUNCIL_LIMITS,
  type CouncilConfig,
  type CouncilFunction,
  type CouncilOverviewReply,
  type CouncilSeat,
} from '@agiworkforce/cloud-contracts';
import { resolveModelFamilySlot } from '@agiworkforce/types';

import { decodeCouncilFamilies, decodeCouncilFamily } from '@/features/admin/lib/council-families';
import { readSetting } from '@/lib/server/settings-registry';

/** What staff set for every council, read when it is needed so a change needs no release. */
export interface CouncilSettings {
  preferred: Partial<Record<CouncilFunction, string[]>>;
  defaultResponders: number;
  defaultReviewers: number;
  defaultReviewRounds: number;
  maxAgents: number;
  maxReviewRounds: number;
  maxParallel: number;
  maxMinutes: number;
  callTimeoutMs: number;
  callAttempts: number;
  runCeilingMicrousd: number;
  reuseMinutes: number;
  replaceAdjudicator: boolean;
}

export async function readCouncilSettings(): Promise<CouncilSettings> {
  const [
    architect,
    adjudicator,
    responders,
    reviewers,
    defaultResponders,
    defaultReviewers,
    defaultReviewRounds,
    maxAgents,
    maxReviewRounds,
    maxParallel,
    maxMinutes,
    callTimeoutSeconds,
    callAttempts,
    runCeilingMicrousd,
    reuseMinutes,
    replaceAdjudicator,
  ] = await Promise.all([
    readSetting('council_architect_family'),
    readSetting('council_adjudicator_family'),
    readSetting('council_responder_families'),
    readSetting('council_reviewer_families'),
    readSetting('council_default_responders'),
    readSetting('council_default_reviewers'),
    readSetting('council_default_review_rounds'),
    readSetting('council_max_agents'),
    readSetting('council_max_review_rounds'),
    readSetting('council_max_parallel'),
    readSetting('council_max_minutes'),
    readSetting('council_call_timeout_seconds'),
    readSetting('council_call_attempts'),
    readSetting('council_run_ceiling_microusd'),
    readSetting('council_reuse_minutes'),
    readSetting('council_replace_adjudicator'),
  ]);
  const one = (value: string): string[] => {
    const slot = decodeCouncilFamily(value);
    return slot ? [resolveModelFamilySlot(slot)] : [];
  };
  const many = (value: readonly string[]): string[] =>
    decodeCouncilFamilies(value).map((slot) => resolveModelFamilySlot(slot));
  return {
    preferred: {
      architect: one(architect),
      adjudicator: one(adjudicator),
      responder: many(responders),
      reviewer: many(reviewers),
    },
    defaultResponders,
    defaultReviewers,
    defaultReviewRounds,
    maxAgents,
    maxReviewRounds,
    maxParallel,
    maxMinutes,
    callTimeoutMs: callTimeoutSeconds * 1_000,
    callAttempts,
    runCeilingMicrousd,
    reuseMinutes,
    replaceAdjudicator,
  };
}

function seats(fn: CouncilFunction, role: string, count: number): CouncilSeat[] {
  return Array.from({ length: count }, (_, index) => ({
    id: count === 1 && (fn === 'architect' || fn === 'adjudicator') ? role : `${role}-${index + 1}`,
    function: fn,
    role,
    model: null,
  }));
}

/** The council a person gets without choosing anything. */
export function defaultCouncilConfig(settings: CouncilSettings): CouncilConfig {
  const lineup = [
    ...seats('architect', 'architect', 1),
    ...seats('responder', 'responder', settings.defaultResponders),
    ...seats('reviewer', 'critic', settings.defaultReviewers),
    ...seats('adjudicator', 'adjudicator', 1),
  ];
  return {
    version: 1,
    seats: lineup,
    priority: 'balanced',
    diversity: 'different_makers',
    webResearch: true,
    codeExecution: false,
    delegation: true,
    approvePlan: false,
    limits: {
      reviewRounds: Math.min(settings.defaultReviewRounds, settings.maxReviewRounds),
      // Room for a researcher and one more specialist when the request needs them.
      maxAgents: Math.max(lineup.length, Math.min(settings.maxAgents, lineup.length + 2)),
      maxParallel: Math.min(settings.maxParallel, Math.max(settings.defaultResponders, 3)),
      maxMinutes: Math.min(settings.maxMinutes, 45),
      maxInputTokens: null,
      maxOutputTokens: null,
      spend: null,
      agentSharePercent: null,
    },
  };
}

/** Holds a configuration to what staff allow today, whenever it was saved. */
export function withinCouncilBounds(
  config: CouncilConfig,
  settings: CouncilSettings,
): CouncilConfig {
  return {
    ...config,
    limits: {
      ...config.limits,
      reviewRounds: Math.min(config.limits.reviewRounds, settings.maxReviewRounds),
      maxAgents: Math.max(
        config.seats.length,
        Math.min(config.limits.maxAgents, settings.maxAgents),
      ),
      maxParallel: Math.min(config.limits.maxParallel, settings.maxParallel),
      maxMinutes: Math.min(config.limits.maxMinutes, settings.maxMinutes),
    },
  };
}

/** Why a configuration has more agents than staff allow, or null when it does not. */
export function overCouncilBounds(config: CouncilConfig, settings: CouncilSettings): string | null {
  return config.seats.length > settings.maxAgents
    ? `A council can have at most ${settings.maxAgents} agents. This one has ${config.seats.length}.`
    : null;
}

export function councilBounds(
  settings: CouncilSettings,
  tools: { webResearch: boolean; codeExecution: boolean },
): CouncilOverviewReply['bounds'] {
  return {
    maxResponders: Math.min(COUNCIL_LIMITS.maxResponders, settings.maxAgents - 3),
    maxAgents: settings.maxAgents,
    maxReviewRounds: settings.maxReviewRounds,
    maxParallel: settings.maxParallel,
    maxMinutes: settings.maxMinutes,
    ...tools,
  };
}
