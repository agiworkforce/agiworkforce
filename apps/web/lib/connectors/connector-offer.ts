import 'server-only';

import {
  CONNECTOR_DISPLAY_NAMES,
  CONNECTOR_OFFER_MAX_APPS,
  type ConnectorOffer,
  type ConnectorOfferEntry,
} from '@agiworkforce/cloud-contracts';
import { evaluateConnectorAccess } from '@agiworkforce/client-runtime';
import { connectorReleased } from '@agiworkforce/types';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { agentAllowsConnector } from '@/lib/agents/agent-turn-config';
import { isDeviceLocalConnector } from '@/lib/connectors/catalog';
import {
  GITHUB_CONNECTOR_ID,
  getAvailableConnectorIds,
} from '@/lib/connectors/available-connectors';
import {
  connectorKillSwitchOpenForTurn,
  planIncludesConnectors,
} from '@/lib/connectors/connector-capability';
import {
  googleAccountGateState,
  isGoogleSignInConnector,
} from '@/lib/connectors/google-account-gate';
import { getUserConnectorOAuthGrantSummaries } from '@/lib/connectors/oauth-store';
import { connectorUnavailableOnSurface } from '@/lib/connectors/plaid-config';
import { sensitiveDataRegionRefusal } from '@/lib/connectors/sensitive-data-connectors';
import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { readConnectorPolicy } from '@/lib/services/connector-policy-service';
import { isHealthSpaceConnector } from '@/lib/services/health-space-service';
import { getUserActiveConnectorIds, getUserGithubInstallations } from '@/lib/user-connector-tools';
import { suggestedConnectorsFor } from '@/lib/web-search/personal-data-intent';

/**
 * The inline Connect card's trigger: a turn that names an app, or asks about
 * the user's own mail, calendar or files, is offered the apps that would
 * answer it. The match reads the request text only, so it costs no model
 * tokens and works on turns that never run the tool loop, Free included.
 */

const MAX_SCANNED_CHARS = 2_000;

/** Surfaces that draw the card. Others would pay the lookups for nothing. */
const OFFER_SURFACES: ReadonlySet<CloudChatSurface> = new Set<CloudChatSurface>(['web', 'desktop']);

/**
 * App names that are also ordinary words ("linear regression", "on Monday",
 * "zoom in", "cut me some slack"). They count only in a frame that cannot be
 * read any other way.
 */
const COMMON_WORD_NAMES: ReadonlySet<string> = new Set([
  'linear',
  'notion',
  'monday',
  'zoom',
  'slack',
  'stripe',
  'discord',
  'box',
  'teams',
  'outlook',
  'calendly',
  'intercom',
  'canva',
  'asana',
  'square',
  'segment',
  'replicate',
  'snowflake',
  'telegram',
]);

const HOW_TO =
  /^\s*(?:how\s+(?:do|can|to|would|should)\b|what(?:'s|\s+is)\s+the\s+best\s+way\b|is\s+there\s+a\s+way\b)/iu;
const CONNECT_WORDS = /\b(?:connect|link|integrate|hook\s+up)\b/iu;

/**
 * Only frames that say the request is about the person's own account count:
 * connecting it ("connect Notion"), owning it ("my Notion", "in our Jira") or
 * its data ("Jira tickets", "our Linear issues"). A bare verb or preposition
 * ("deploy to Cloudflare", "send errors to Sentry", "using linear regression")
 * is how people talk about building software, not a request to connect it.
 */
const CONNECT_VERB =
  '(?:connect(?:\\s+(?:to|with))?|link|integrate|hook\\s+up|sign\\s+in\\s+to|log\\s+in\\s+to)';
const OWNER = '(?:my|our)';
const DATA_NOUN =
  '(?:account|workspace|boards?|pages?|databases?|issues?|tickets?|tasks?|projects?|' +
  'channels?|repos?|repositor(?:y|ies)|inbox|notes|files|docs|deals|contacts|' +
  'calendar|events|emails?|messages|designs?|spreadsheets?|sheets?)';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

interface NamePattern {
  readonly connectorId: string;
  readonly pattern: RegExp;
}

function namesOf(displayName: string): string[] {
  const names = new Set<string>();
  for (const part of displayName.replace(/\([^)]*\)/gu, ' ').split('/')) {
    const name = part.trim().toLowerCase();
    if (name.length < 3) continue;
    names.add(name);
    if (name.endsWith('.com')) names.add(name.slice(0, -'.com'.length));
  }
  return [...names];
}

function buildNamePatterns(): NamePattern[] {
  const seen = new Set<string>();
  const patterns: NamePattern[] = [];
  for (const [connectorId, displayName] of Object.entries(CONNECTOR_DISPLAY_NAMES)) {
    // Device-local tools run on the user's own machine; there is nothing to connect.
    if (isDeviceLocalConnector(connectorId)) continue;
    for (const name of namesOf(displayName)) {
      if (seen.has(name)) continue;
      seen.add(name);
      const escaped = escapeRegExp(name).replace(/\s+/gu, '\\s+');
      const app = `${escaped}\\b`;
      const frames = COMMON_WORD_NAMES.has(name)
        ? [
            `\\b${CONNECT_VERB}\\s+(?:${OWNER}\\s+|the\\s+)?${app}`,
            `\\b(?:${OWNER}|the)\\s+${app}\\s+${DATA_NOUN}\\b`,
          ]
        : [
            `\\b${CONNECT_VERB}\\s+(?:${OWNER}\\s+|the\\s+)?${app}`,
            `\\b${OWNER}\\s+${app}`,
            `\\b${escaped}\\s+${DATA_NOUN}\\b`,
          ];
      patterns.push({ connectorId, pattern: new RegExp(`(?:${frames.join('|')})`, 'iu') });
    }
  }
  return patterns;
}

let namePatterns: NamePattern[] | null = null;

/**
 * The catalog apps a request names, in the order it names them. Empty for a
 * how-to question about a product, unless it asks how to connect one.
 */
export function connectorsNamedIn(text: string): string[] {
  const message = text.slice(0, MAX_SCANNED_CHARS);
  if (message.trim().length === 0) return [];
  if (HOW_TO.test(message) && !CONNECT_WORDS.test(message)) return [];
  namePatterns ??= buildNamePatterns();
  const found: Array<{ connectorId: string; index: number }> = [];
  for (const { connectorId, pattern } of namePatterns) {
    const match = pattern.exec(message);
    if (match && !found.some((entry) => entry.connectorId === connectorId)) {
      found.push({ connectorId, index: match.index });
    }
  }
  return found.sort((a, b) => a.index - b.index).map((entry) => entry.connectorId);
}

/**
 * The apps a request would be offered before any gate: the ones it names, or,
 * when it names none, the ones that answer a question about the user's own
 * mail, calendar, files or contacts.
 */
export function connectorOfferCandidates(text: string): string[] {
  const named = connectorsNamedIn(text);
  return named.length > 0 ? named : suggestedConnectorsFor(text);
}

export interface ConnectorOfferTurn {
  request: Request;
  userId: string;
  db: DatabaseAdapter;
  /** No conversation, or one not saved as managed cloud, gets no offer. */
  conversationId: string | undefined;
  userText: string;
  planTier: string | null | undefined;
  organizationId: string | null | undefined;
  surface: CloudChatSurface;
  agentConfig: Parameters<typeof agentAllowsConnector>[0];
}

export interface ConnectorOfferDeps {
  /** Local and own-key chats never reach this route; this holds even if one did. */
  managedCloudConversation: (turn: ConnectorOfferTurn) => Promise<boolean>;
  killSwitchOpen: (turn: ConnectorOfferTurn) => Promise<boolean>;
  /** `false` when the workspace policy could not be read; `null` when ungoverned. */
  workspaceAllows: (organizationId: string) => Promise<((connectorId: string) => boolean) | false>;
  connectedIds: (userId: string) => Promise<ReadonlySet<string>>;
  availableIds: () => ReadonlySet<string>;
  /** False when Google's limit on users of the unverified app holds this account back. */
  googleConnectionsOpen: (userId: string, holdsGoogleGrant: boolean) => Promise<boolean>;
}

async function readConnectedIds(userId: string): Promise<ReadonlySet<string>> {
  const [grants, active, installations] = await Promise.all([
    getUserConnectorOAuthGrantSummaries(userId),
    getUserActiveConnectorIds(userId),
    getUserGithubInstallations(userId),
  ]);
  const ids = new Set<string>(active);
  for (const grant of grants) ids.add(grant.connectorId);
  if (installations.length > 0) ids.add(GITHUB_CONNECTOR_ID);
  return ids;
}

const DEFAULT_DEPS: ConnectorOfferDeps = {
  // Loaded on a matched turn only: the mail module is heavy and most turns
  // never get this far.
  managedCloudConversation: async (turn) => {
    if (!turn.conversationId) return false;
    const { conversationIsManagedCloud } = await import('@/lib/connectors/mail-send');
    return conversationIsManagedCloud({
      db: turn.db,
      userId: turn.userId,
      organizationId: turn.organizationId ?? null,
      conversationId: turn.conversationId,
    });
  },
  killSwitchOpen: (turn) =>
    connectorKillSwitchOpenForTurn(turn.request, turn.userId, {
      organizationId: turn.organizationId ?? null,
      subscriptionTier: turn.planTier ?? undefined,
      chatSurface: turn.surface,
    }),
  workspaceAllows: async (organizationId) => {
    try {
      const policy = await readConnectorPolicy(getNeonDb(), organizationId);
      if (!policy) return () => true;
      return (connectorId) =>
        evaluateConnectorAccess(policy, { connectorId, isCustom: false }).allowed;
    } catch (error) {
      logger.error({ error, organizationId }, '[connector-offer] workspace policy unreadable');
      return false;
    }
  },
  connectedIds: readConnectedIds,
  availableIds: () => new Set(getAvailableConnectorIds()),
  googleConnectionsOpen: async (userId, holdsGoogleGrant) =>
    (await googleAccountGateState({
      userId,
      ...(holdsGoogleGrant ? { holdsGoogleGrant } : {}),
    })) === 'open',
};

/**
 * The apps this turn offers to connect, each with the state its row shows,
 * or null for no card. Release, plan, kill switch, workspace policy, surface,
 * agent and grant are read from their owners; anything unreadable withholds
 * the card rather than offering a connection the start route would refuse.
 *
 * Order of the states: an app that is not released reads "Coming soon" on
 * every plan, so no one is asked to upgrade for something they still could
 * not connect; a released app on a plan without connectors offers Upgrade.
 */
export async function connectorOfferForTurn(
  turn: ConnectorOfferTurn,
  deps: ConnectorOfferDeps = DEFAULT_DEPS,
): Promise<ConnectorOffer | null> {
  if (!OFFER_SURFACES.has(turn.surface)) return null;
  try {
    const candidates = connectorOfferCandidates(turn.userText).filter(
      (connectorId) =>
        !connectorUnavailableOnSurface(connectorId, turn.surface) &&
        !isHealthSpaceConnector(connectorId) &&
        agentAllowsConnector(turn.agentConfig, connectorId) &&
        sensitiveDataRegionRefusal(connectorId, turn.request) === null,
    );
    if (candidates.length === 0) return null;

    const available = deps.availableIds();
    const offerable = candidates.filter(
      (connectorId) => !connectorReleased(connectorId) || available.has(connectorId),
    );
    if (offerable.length === 0) return null;
    if (!turn.conversationId || !(await deps.managedCloudConversation(turn))) return null;
    if (!(await deps.killSwitchOpen(turn))) return null;

    const allows = turn.organizationId ? await deps.workspaceAllows(turn.organizationId) : null;
    if (allows === false) return null;
    const connected = await deps.connectedIds(turn.userId);
    const onPlan = planIncludesConnectors(turn.planTier);
    const holdsGoogleGrant = [...connected].some(isGoogleSignInConnector);
    const googleOpen = offerable.some(
      (connectorId) =>
        connectorReleased(connectorId) &&
        isGoogleSignInConnector(connectorId) &&
        !connected.has(connectorId),
    )
      ? await deps.googleConnectionsOpen(turn.userId, holdsGoogleGrant)
      : true;

    const offer: ConnectorOfferEntry[] = [];
    for (const connectorId of offerable) {
      if (allows && !allows(connectorId)) continue;
      if (connected.has(connectorId)) continue;
      // Withheld, not shown as connectable: the start route would refuse it (google-account-gate.ts).
      if (!googleOpen && connectorReleased(connectorId) && isGoogleSignInConnector(connectorId)) {
        continue;
      }
      offer.push({
        id: connectorId,
        state: !connectorReleased(connectorId) ? 'coming_soon' : onPlan ? 'connect' : 'upgrade',
      });
      if (offer.length === CONNECTOR_OFFER_MAX_APPS) break;
    }
    return offer.length > 0 ? offer : null;
  } catch (error) {
    logger.error({ error, userId: turn.userId }, '[connector-offer] offer withheld');
    return null;
  }
}
