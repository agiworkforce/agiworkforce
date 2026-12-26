'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useCurrentUser } from '@/lib/identity/client';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { z } from 'zod';
import {
  CONNECTOR_CONNECT_INTENT_PARAM,
  CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM,
  CONNECTOR_OAUTH_RESULT_PREVIOUS_ACCOUNT_PARAM,
  CONNECTOR_OAUTH_RESULT_REASON_PARAM,
  CONNECTOR_OAUTH_RESULT_STATUS_PARAM,
  ConnectConflictResponseSchema,
  ConnectorConnectionSchema,
  ConnectorDirectoryEntrySchema,
  DisconnectResponseSchema,
  ListConnectorsResponseSchema,
  MANAGED_CLOUD_CONNECTORS_PATH,
  connectorDirectoryEntryPath,
  connectorErrorMessage,
  type ConnectRequest,
  type ConnectorOAuthResultStatus,
  type ConnectorPreviousAccountState,
  type ConnectorSetupEntry,
  type ConnectorSource,
} from '@agiworkforce/cloud-contracts';
import type { ConnectorConnectHandler } from '@agiworkforce/unified-chat';
import { getCsrfToken } from '@/lib/client/csrf';
import {
  CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE,
  CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE,
  CONNECTORS_COMING_SOON_DETAIL,
  connectorReleased,
  describeCapabilityDenial,
  type CapabilityDecision,
} from '@agiworkforce/types';
import { useCapabilityDecision } from '@agiworkforce/unified-chat';
import { openUpgrade } from '@shared/lib/app-commands';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { buildSettingsBrowseHash } from '@/features/directory/routing';
import {
  connectBankAccountsWithPlaid,
  plaidLinkRoutesOf,
} from '@/features/connectors/lib/plaid-link';
import { toUserMessage } from '@/lib/user-error-message';
import { announceBankConnected } from '@features/finance/lib/announce-bank-connected';
import {
  openConnectorAuthorization,
  requestConnectorConsent,
} from '../lib/open-connector-authorization';
import {
  RequestedConnectorPermissionsSchema,
  type RequestedConnectorPermissions,
} from '../lib/requested-permissions';
import {
  beginConnectIntent,
  clearConnectIntent,
  consumeConnectLandingOutcome,
  setConnectIntentAccount,
  supersedeConnectIntent,
  withConnectIntentParam,
  type ConnectIntentTarget,
} from '../lib/connect-intent';
import { clearConnectorOfferDismissals } from '../lib/connector-offer-dismissals';

export interface ConnectOptions {
  /**
   * The reply whose Connect card was pressed. Present only for a press on
   * that card; it is what lets the reply continue once the app is connected.
   */
  intent?: ConnectIntentTarget;
}

export interface ConnectorStatus {
  connectedIds: Set<string>;
  connectedAtMap: Record<string, string>;
  sources: Record<string, ConnectorSource>;
  customNames: Record<string, string>;
  toolConnectorIds: Record<string, string>;
  grantedScopes: Record<string, string[]>;
  needsReauthorizationIds: Set<string>;
  notRespondingIds: Set<string>;
  availableIds: Set<string>;
  /** What each connector's authorize request will carry; null until the server says. */
  requestedPermissions: RequestedConnectorPermissions | null;
  setupRequirements: Record<string, ConnectorSetupEntry>;
  loading: boolean;
  error: string | null;
  mutatingIds: Set<string>;
  connect: (id: string, authType: string, options?: ConnectOptions) => Promise<void>;
  reconnect: (id: string) => Promise<void>;
  disconnect: (id: string) => Promise<void>;
  retry: () => void;
}

const ConnectorRowSchema = ConnectorConnectionSchema.pick({
  connectorId: true,
  toolConnectorId: true,
  connectedAt: true,
  source: true,
  name: true,
  scopes: true,
  needsReauthorization: true,
  health: true,
}).partial({ connectedAt: true, source: true });

const ConnectorsResponseSchema = ListConnectorsResponseSchema.pick({
  available: true,
  setup: true,
})
  .partial({ available: true })
  .extend({
    connectors: z.array(ConnectorRowSchema),
    requestedPermissions: RequestedConnectorPermissionsSchema.optional().catch(undefined),
  });

type ConnectorsResponse = z.infer<typeof ConnectorsResponseSchema>;

const DirectoryIdentitySchema = z.object({
  entry: ConnectorDirectoryEntrySchema.pick({ name: true, documentationUrl: true }).partial(),
});

const CONNECTORS_CACHE_TTL_MS = 5000;
let connectorsInFlight: Promise<ConnectorsResponse> | null = null;
let connectorsCache: { data: ConnectorsResponse; fetchedAt: number } | null = null;
/**
 * Bumped by every invalidation. A request that was already in flight carries the
 * generation it started in, so its response can no longer write a cache that has
 * since been cleared: an account switch during a fetch would otherwise be
 * followed, within the TTL, by the previous account's connectors.
 */
let connectorsGeneration = 0;

/**
 * Force the next useConnectors() fetch (in any mounted component) to hit the
 * network. Exported so callers that mutate connector state OUTSIDE this
 * hook's own connect()/disconnect(), e.g. saving a custom connector via
 * /api/connectors/custom, can make the shared cache reflect it immediately
 * instead of waiting out the 5s TTL.
 */
export function invalidateConnectorsCache() {
  connectorsCache = null;
  connectorsInFlight = null;
  connectorsGeneration += 1;
}

function fetchConnectorsShared(): Promise<ConnectorsResponse> {
  if (connectorsCache && Date.now() - connectorsCache.fetchedAt < CONNECTORS_CACHE_TTL_MS) {
    return Promise.resolve(connectorsCache.data);
  }
  if (connectorsInFlight) {
    return connectorsInFlight;
  }
  const generation = connectorsGeneration;
  const request = fetch(MANAGED_CLOUD_CONNECTORS_PATH)
    .then(async (res) => {
      if (!res.ok) {
        throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
      }
      const json = ConnectorsResponseSchema.parse(await res.json());
      if (generation === connectorsGeneration) {
        connectorsCache = { data: json, fetchedAt: Date.now() };
      }
      return json;
    })
    .finally(() => {
      // Only retire this request's own registration. Clearing it blindly
      // de-registered a newer fetch that had already replaced it, so the next
      // caller opened a third request instead of joining the one in flight.
      if (connectorsInFlight === request) connectorsInFlight = null;
    });
  connectorsInFlight = request;
  return request;
}

/**
 * What each connector's authorize request will carry, from the shared
 * connectors read. Needs no signed-in identity of its own, so a card can ask
 * from any page; a read that fails leaves it null, which lists nothing.
 */
export function useRequestedConnectorPermissions(
  enabled: boolean,
): RequestedConnectorPermissions | null {
  const [value, setValue] = useState<RequestedConnectorPermissions | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchConnectorsShared()
      .then((json) => {
        if (!cancelled) setValue(json.requestedPermissions ?? null);
      })
      .catch(() => {
        if (!cancelled) setValue(null);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return value;
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  return connectorErrorMessage(await res.json().catch(() => null), fallback);
}

/**
 * A disconnect that the vendor did not confirm leaves access live there, which
 * the person can only end on the vendor's side, so the notice stays until it
 * is dismissed rather than timing out unread.
 */
export async function announceVendorNotice(res: Response, connectorId: string): Promise<void> {
  const parsed = DisconnectResponseSchema.safeParse(await res.json().catch(() => null));
  const notice = parsed.success ? parsed.data.vendorNotice : undefined;
  if (!notice) return;
  toast.warning(notice, { id: `connector-vendor-notice-${connectorId}`, duration: Infinity });
}

const BROKER_OUTCOME_PARAMS = [
  CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM,
  CONNECTOR_OAUTH_RESULT_STATUS_PARAM,
  CONNECTOR_OAUTH_RESULT_REASON_PARAM,
  CONNECTOR_OAUTH_RESULT_PREVIOUS_ACCOUNT_PARAM,
  CONNECTOR_CONNECT_INTENT_PARAM,
] as const;
const BANK_CONNECT_FAILED = 'Could not connect your bank account. Try again.';
const FALLBACK_CONNECTOR_NAME = 'This connector';
const DOCUMENTATION_ACTION_LABEL = 'Open documentation';
const DIRECTORY_ID_MARKERS = ['.', '/'] as const;

type BrokerOutcome = {
  tone: 'success' | 'error' | 'info';
  message: (name: string) => string;
  offersDocumentation?: boolean;
};

const BROKER_OUTCOMES: Readonly<Partial<Record<string, BrokerOutcome>>> = {
  registration_rejected: {
    tone: 'error',
    message: (name) => `${name} refused to register this app, so it cannot be connected here.`,
    offersDocumentation: true,
  },
  reauthorize: {
    tone: 'error',
    message: (name) =>
      `${name} moved to a different authorization server. Connect it again to continue.`,
  },
  connected: { tone: 'success', message: (name) => `${name} is connected.` },
  open: { tone: 'info', message: (name) => `${name} needs no authorization and is ready to use.` },
  denied: {
    tone: 'error',
    message: (name) => `Authorization for ${name} was declined. Nothing was connected.`,
  },
  failed: {
    tone: 'error',
    message: (name) => `${name} did not finish authorizing. Try connecting it again.`,
  },
  invalid_state: {
    tone: 'error',
    message: (name) =>
      `The authorization for ${name} expired before it completed. Start the connection again.`,
  },
  unavailable: {
    tone: 'error',
    message: (name) => `${name} cannot be connected right now. Try again later.`,
  },
  error: {
    tone: 'error',
    message: (name) => `Something went wrong connecting ${name}. Try again.`,
  },
  not_configured: {
    tone: 'error',
    message: (name) => `${name} is not set up on this deployment yet.`,
  },
} satisfies Partial<Record<ConnectorOAuthResultStatus, BrokerOutcome>>;

/** The status comes from the address of the page, so only a name written above counts. */
function brokerOutcome(status: string): BrokerOutcome | undefined {
  return Object.hasOwn(BROKER_OUTCOMES, status) ? BROKER_OUTCOMES[status] : undefined;
}

const PREVIOUS_ACCOUNT_NOTES: Readonly<
  Record<ConnectorPreviousAccountState, (name: string) => string>
> = {
  removed: () =>
    'The account you used before was disconnected, and the approvals you saved for it were cleared.',
  remains: (name) =>
    `The account you used before was disconnected here, but ${name} did not confirm that its access was removed. Remove it in that account's settings.`,
  in_use: () =>
    'The approvals you saved for the account you used before were cleared. That account stays signed in for another connector that uses it.',
  unknown: (name) =>
    `${name} does not say which account signed in, so the approvals you saved for it were cleared. If you changed accounts, remove this app's access in the settings of the account you used before.`,
};

function isPreviousAccountState(value: string | null): value is ConnectorPreviousAccountState {
  return value !== null && Object.hasOwn(PREVIOUS_ACCOUNT_NOTES, value);
}

function withPreviousAccount(outcome: BrokerOutcome, previous: string | null): BrokerOutcome {
  if (outcome.tone !== 'success' || !isPreviousAccountState(previous)) return outcome;
  const note = PREVIOUS_ACCOUNT_NOTES[previous];
  return { ...outcome, message: (name) => `${outcome.message(name)} ${note(name)}` };
}

interface ConnectorIdentity {
  name: string;
  documentationUrl: string | null;
}

export function connectorDisplayName(id: string): string {
  return CONNECTORS.find((c) => c.id === id)?.name ?? FALLBACK_CONNECTOR_NAME;
}

function looksLikeDirectoryId(id: string): boolean {
  return DIRECTORY_ID_MARKERS.some((marker) => id.includes(marker));
}

async function fetchDirectoryIdentity(id: string): Promise<ConnectorIdentity> {
  const fallback = { name: FALLBACK_CONNECTOR_NAME, documentationUrl: null };
  try {
    const res = await fetch(connectorDirectoryEntryPath(id), { cache: 'no-store' });
    if (!res.ok) return fallback;
    const parsed = DirectoryIdentitySchema.safeParse(await res.json());
    if (!parsed.success) return fallback;
    return {
      name: parsed.data.entry.name ?? FALLBACK_CONNECTOR_NAME,
      documentationUrl: parsed.data.entry.documentationUrl ?? null,
    };
  } catch {
    return fallback;
  }
}

export function brokerOutcomeMessage(status: string, name: string): string | null {
  return brokerOutcome(status)?.message(name) ?? null;
}

function announceBrokerOutcome(
  outcome: BrokerOutcome,
  identity: ConnectorIdentity,
  onConnected: () => void,
): void {
  const message = outcome.message(identity.name);
  if (outcome.tone === 'success') {
    toast.success(message);
    onConnected();
    return;
  }
  if (outcome.tone === 'info') {
    toast.info(message);
    return;
  }
  const documentationUrl = outcome.offersDocumentation ? identity.documentationUrl : null;
  if (!documentationUrl) {
    toast.error(message);
    return;
  }
  toast.error(message, {
    action: {
      label: DOCUMENTATION_ACTION_LABEL,
      onClick: () => window.open(documentationUrl, '_blank', 'noopener,noreferrer'),
    },
  });
}

const REFUSED_STATUS = 'policy_blocked';
const UPGRADE_ACTION_LABEL = 'Upgrade';
const SEE_WHY_ACTION_LABEL = 'See why';
const BROWSE_CONNECTORS_ACTION_LABEL = 'Browse connectors';

export interface ConnectorRefusalNotice {
  message: string;
  action: { label: string; onClick: () => void };
}

function openSettingsAt(hash: string): void {
  window.location.hash = hash;
}

/**
 * A sign-in the server refused before it began comes back with a status and,
 * for a refusal the page cannot work out, its code. Otherwise the reason is
 * read from what this page already knows: the connector not open yet, the plan
 * or another capability decision for connectors, and failing those the
 * workspace's rules or the account's state, whose exact words the connector's
 * page in Settings shows when Connect is tried there.
 */
export function connectorRefusalNotice(
  connectorId: string,
  name: string,
  decision: CapabilityDecision | null,
  code: string | null = null,
): ConnectorRefusalNotice {
  if (code === CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE) {
    return {
      message: `${name} was not connected. ${CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE}`,
      action: {
        label: BROWSE_CONNECTORS_ACTION_LABEL,
        onClick: () => openSettingsAt(buildSettingsBrowseHash('connectors')),
      },
    };
  }
  if (!connectorReleased(connectorId)) {
    return {
      message: `${name} cannot be connected yet. ${CONNECTORS_COMING_SOON_DETAIL}`,
      action: {
        label: BROWSE_CONNECTORS_ACTION_LABEL,
        onClick: () => openSettingsAt(buildSettingsBrowseHash('connectors')),
      },
    };
  }
  if (decision && !decision.allowed && decision.reason) {
    const copy = describeCapabilityDenial(decision.reason);
    return {
      message: `${name} was not connected. ${copy.message} ${copy.suggestion}`,
      action:
        decision.reason === 'requires_upgrade'
          ? {
              label: UPGRADE_ACTION_LABEL,
              onClick: () => openUpgrade((href) => window.location.assign(href)),
            }
          : {
              label: SEE_WHY_ACTION_LABEL,
              onClick: () => openSettingsAt(buildSettingsBrowseHash('connectors', connectorId)),
            },
    };
  }
  return {
    message: `${name} was not connected. Your workspace's connector rules or an unconfirmed email address can block it.`,
    action: {
      label: SEE_WHY_ACTION_LABEL,
      onClick: () => openSettingsAt(buildSettingsBrowseHash('connectors', connectorId)),
    },
  };
}

export function useBrokerOutcome(onConnected: () => void): void {
  const connectorsDecision = useCapabilityDecision('canUseConnectors');
  const decisionRef = useRef(connectorsDecision);
  decisionRef.current = connectorsDecision;
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // A sign-in return is read off the address when the page loads, before
    // anything renders; a bare status from the address is the older form.
    const landed = consumeConnectLandingOutcome();
    const params = landed ?? new URLSearchParams(window.location.search);
    const status = params.get(CONNECTOR_OAUTH_RESULT_STATUS_PARAM);
    if (!status) return;

    const known = brokerOutcome(status);
    const outcome =
      known &&
      withPreviousAccount(known, params.get(CONNECTOR_OAUTH_RESULT_PREVIOUS_ACCOUNT_PARAM));
    const connectorId = params.get(CONNECTOR_OAUTH_RESULT_CONNECTOR_PARAM) ?? '';
    const refusalCode = params.get(CONNECTOR_OAUTH_RESULT_REASON_PARAM);

    if (!landed) {
      for (const key of BROKER_OUTCOME_PARAMS) params.delete(key);
      const query = params.toString();
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
      );
    }

    if (status === REFUSED_STATUS) {
      const refusal = connectorRefusalNotice(
        connectorId,
        connectorDisplayName(connectorId),
        decisionRef.current,
        refusalCode,
      );
      toast.error(refusal.message, { action: refusal.action });
      return;
    }

    if (!outcome) return;

    const curated = CONNECTORS.find((c) => c.id === connectorId);
    if (curated || !looksLikeDirectoryId(connectorId)) {
      announceBrokerOutcome(
        outcome,
        { name: connectorDisplayName(connectorId), documentationUrl: null },
        onConnected,
      );
      return;
    }

    let cancelled = false;
    void fetchDirectoryIdentity(connectorId).then((identity) => {
      if (!cancelled) announceBrokerOutcome(outcome, identity, onConnected);
    });
    return () => {
      cancelled = true;
    };
  }, [onConnected]);
}

export function currentConnectorReturnPath(): string {
  if (typeof window === 'undefined') return '/connectors';
  const params = new URLSearchParams(window.location.search);
  for (const key of BROKER_OUTCOME_PARAMS) params.delete(key);
  const query = params.toString();
  const path = `${window.location.pathname}${query ? `?${query}` : ''}`;
  return /^\/[^/\\]/.test(path) ? path : '/connectors';
}

/**
 * Where a sign-in started from Settings comes back to: the same page with
 * Settings open on the connector it connected (or on Connectors, for a
 * connector the directory addresses by another id), so the person lands where
 * they started and sees its new state.
 */
export function settingsConnectorReturnPath(entryId: string | null): string {
  return `${currentConnectorReturnPath()}${buildSettingsBrowseHash('connectors', entryId)}`;
}

function isSameOriginPath(path: string): boolean {
  return /^\/[^/\\]/.test(path);
}

export function withConnectorReturnPath(startPath: string, returnPath: string): string | null {
  if (!isSameOriginPath(startPath)) return null;
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const url = new URL(startPath, origin);
  url.searchParams.set('returnPath', returnPath);
  return `${url.pathname}${url.search}`;
}

/**
 * Asks for consent, then sends the person to the connector's sign-in. A press
 * on a reply's Connect card passes `intent`, which mints the continuation
 * nonce and carries it in the return path; any other start replaces a card's
 * intent for the same connector, so only the card's own sign-in continues it.
 */
export async function authorizeConnectorWithConsent(params: {
  connectorId: string;
  name: string;
  startPath: string;
  intent?: ConnectIntentTarget;
  /**
   * What the authorize request carries. Absent, it is read from the shared
   * connectors read; null lists nothing and names the provider's own screen.
   */
  requestedPermissions?: RequestedConnectorPermissions[string] | null;
  onReturn?: () => void;
}): Promise<boolean> {
  const requestedPermissions =
    params.requestedPermissions !== undefined
      ? params.requestedPermissions
      : await fetchConnectorsShared()
          .then((json) => json.requestedPermissions?.[params.connectorId] ?? null)
          .catch(() => null);
  const consent = await requestConnectorConsent({
    id: params.connectorId,
    name: params.name,
    requestedPermissions,
  });
  if (!consent) return false;
  const returnPath = currentConnectorReturnPath();
  let start: string | null;
  const minted = params.intent ? beginConnectIntent(params.connectorId, params.intent) : null;
  if (minted) {
    start = withConnectorReturnPath(
      params.startPath,
      withConnectIntentParam(returnPath, minted.nonce),
    );
  } else {
    supersedeConnectIntent(params.connectorId);
    start = withConnectorReturnPath(params.startPath, returnPath);
  }
  if (!start) return false;
  openConnectorAuthorization(consent, start, params.onReturn);
  return true;
}

/**
 * A tool step's Connect card outside a reply (the voice surfaces): the same
 * consent dialog and sign-in, with no reply to continue.
 */
export const consentConnectHandler: ConnectorConnectHandler = {
  connect: (request) => {
    if (!request.connectUrl) return;
    void authorizeConnectorWithConsent({
      connectorId: request.connectorId,
      name: request.connectorName,
      startPath: request.connectUrl,
    });
  },
};

/**
 * A tool step's Connect card inside a reply. Only the last reply of its chat,
 * for a signed-in account, names itself as the one to continue; on any other
 * reply connecting starts no continuation, and Retry stays the person's own.
 */
export function replyConnectHandler(reply: {
  conversationId: string | undefined;
  messageId: string;
  isLatestTurn: boolean;
}): ConnectorConnectHandler {
  const intent =
    reply.isLatestTurn && reply.conversationId
      ? { conversationId: reply.conversationId, messageId: reply.messageId }
      : undefined;
  return {
    connect: (request) => {
      if (!request.connectUrl) return;
      void authorizeConnectorWithConsent({
        connectorId: request.connectorId,
        name: request.connectorName,
        startPath: request.connectUrl,
        ...(intent ? { intent } : {}),
      });
    },
  };
}

export function useConnectors(): ConnectorStatus {
  const { isLoaded, isSignedIn, user } = useCurrentUser();
  const accountId = isSignedIn ? (user?.id ?? null) : null;
  useEffect(() => {
    if (isLoaded) setConnectIntentAccount(accountId);
  }, [isLoaded, accountId]);
  const router = useRouter();
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());
  const [connectedAtMap, setConnectedAtMap] = useState<Record<string, string>>({});
  const [sources, setSources] = useState<Record<string, ConnectorSource>>({});
  const [customNames, setCustomNames] = useState<Record<string, string>>({});
  const [toolConnectorIds, setToolConnectorIds] = useState<Record<string, string>>({});
  const [grantedScopes, setGrantedScopes] = useState<Record<string, string[]>>({});
  const [needsReauthorizationIds, setNeedsReauthorizationIds] = useState<Set<string>>(new Set());
  const [notRespondingIds, setNotRespondingIds] = useState<Set<string>>(new Set());
  const [availableIds, setAvailableIds] = useState<Set<string>>(new Set());
  const [requestedPermissions, setRequestedPermissions] =
    useState<RequestedConnectorPermissions | null>(null);
  const [setupRequirements, setSetupRequirements] = useState<Record<string, ConnectorSetupEntry>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutatingIds, setMutatingIds] = useState<Set<string>>(new Set());
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    if (!isLoaded) {
      return () => {
        cancelled = true;
      };
    }

    if (!isSignedIn) {
      setConnectedIds(new Set());
      setConnectedAtMap({});
      setSources({});
      setCustomNames({});
      setToolConnectorIds({});
      setGrantedScopes({});
      setNeedsReauthorizationIds(new Set());
      setNotRespondingIds(new Set());
      setAvailableIds(new Set());
      setRequestedPermissions(null);
      setSetupRequirements({});
      setLoading(false);
      setError(null);
      invalidateConnectorsCache();
      clearConnectIntent();
      clearConnectorOfferDismissals();
      return () => {
        cancelled = true;
      };
    }

    async function fetchConnectors() {
      setLoading(true);
      try {
        const json = await fetchConnectorsShared();
        if (!cancelled) {
          setConnectedIds(new Set(json.connectors.map((c) => c.connectorId)));
          const atMap: Record<string, string> = {};
          const sourceMap: Record<string, ConnectorSource> = {};
          const nameMap: Record<string, string> = {};
          const scopeMap: Record<string, string[]> = {};
          const toolIdMap: Record<string, string> = {};
          const staleIds = new Set<string>();
          const downIds = new Set<string>();
          for (const c of json.connectors) {
            if (c.connectedAt) atMap[c.connectorId] = c.connectedAt;
            sourceMap[c.connectorId] = c.source ?? 'user';
            if (c.source === 'custom' && c.name) nameMap[c.connectorId] = c.name;
            if (c.scopes) scopeMap[c.connectorId] = c.scopes;
            if (c.needsReauthorization || c.health === 'needs-reauthorization') {
              staleIds.add(c.connectorId);
            }
            if (c.health === 'not-responding') downIds.add(c.connectorId);
            toolIdMap[c.connectorId] = c.toolConnectorId ?? c.connectorId;
          }
          setConnectedAtMap(atMap);
          setSources(sourceMap);
          setCustomNames(nameMap);
          setToolConnectorIds(toolIdMap);
          setGrantedScopes(scopeMap);
          setNeedsReauthorizationIds(staleIds);
          setNotRespondingIds(downIds);
          setAvailableIds(new Set(json.available ?? []));
          setRequestedPermissions(json.requestedPermissions ?? null);
          setSetupRequirements(json.setup ?? {});
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toUserMessage(err, 'Could not load connectors. Try again later.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchConnectors();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, retryCount]);

  const retry = useCallback(() => {
    invalidateConnectorsCache();
    setRetryCount((n) => n + 1);
  }, []);

  useBrokerOutcome(retry);

  const runConnect = useCallback(
    async (
      id: string,
      authType: string,
      options: { optimistic: boolean; intent?: ConnectIntentTarget | undefined },
    ) => {
      if (!isSignedIn) {
        const redirectTo =
          typeof window === 'undefined'
            ? '/connectors'
            : `${window.location.pathname}${window.location.search}`;
        router.push(`/login?redirectTo=${encodeURIComponent(redirectTo)}`);
        return;
      }

      if (options.optimistic) setConnectedIds((prev) => new Set([...prev, id]));
      setMutatingIds((prev) => new Set([...prev, id]));
      try {
        const csrfToken = await getCsrfToken();
        const connectRequest: ConnectRequest = { connectorId: id, authType };
        const res = await fetch(MANAGED_CLOUD_CONNECTORS_PATH, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
          body: JSON.stringify(connectRequest),
        });
        if (!res.ok) {
          if (options.optimistic) {
            setConnectedIds((prev) => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          }
          const raw: unknown = await res.json().catch(() => null);
          const conflict = ConnectConflictResponseSchema.safeParse(raw);
          const body = conflict.success ? conflict.data : null;
          const plaidRoutes = res.status === 409 && body ? plaidLinkRoutesOf(body) : null;
          if (plaidRoutes && typeof window !== 'undefined') {
            try {
              if (await connectBankAccountsWithPlaid(plaidRoutes)) {
                setConnectedIds((prev) => new Set([...prev, id]));
                invalidateConnectorsCache();
                announceBankConnected((href) => router.push(href));
              }
            } catch (caught) {
              toast.error(toUserMessage(caught, BANK_CONNECT_FAILED));
            }
            return;
          }
          if (res.status === 409 && body && typeof window !== 'undefined') {
            const name = customNames[id] ?? connectorDisplayName(id);
            if (body.oauthStartPath && isSameOriginPath(body.oauthStartPath)) {
              await authorizeConnectorWithConsent({
                connectorId: id,
                name,
                startPath: body.oauthStartPath,
                ...(options.intent ? { intent: options.intent } : {}),
                requestedPermissions: requestedPermissions?.[id] ?? null,
                onReturn: retry,
              });
              return;
            }
            if (body.installStartPath) {
              supersedeConnectIntent(id);
              const consent = await requestConnectorConsent({
                id,
                name,
                requestedPermissions: requestedPermissions?.[id] ?? null,
              });
              if (consent) openConnectorAuthorization(consent, body.installStartPath, retry);
              return;
            }
          }
          toast.error(
            connectorErrorMessage(raw, 'Could not connect this connector. Try again later.'),
          );
        } else {
          invalidateConnectorsCache();
        }
      } catch {
        if (options.optimistic) {
          setConnectedIds((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }
        toast.error('Network error while connecting. Check your connection and try again.');
      } finally {
        setMutatingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [customNames, isSignedIn, requestedPermissions, retry, router],
  );

  const connect = useCallback(
    async (id: string, authType: string, options: ConnectOptions = {}) =>
      // A card press keeps the row until the sign-in comes back connected,
      // rather than showing it connected behind the consent dialog.
      runConnect(id, authType, { optimistic: !options.intent, intent: options.intent }),
    [runConnect],
  );

  const reconnect = useCallback(
    async (id: string) => runConnect(id, 'oauth', { optimistic: false }),
    [runConnect],
  );

  const disconnect = useCallback(
    async (id: string) => {
      if (!isSignedIn) return;

      setConnectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setMutatingIds((prev) => new Set([...prev, id]));
      try {
        const csrfToken = await getCsrfToken();
        const res = await fetch(
          `${MANAGED_CLOUD_CONNECTORS_PATH}?connectorId=${encodeURIComponent(id)}`,
          {
            method: 'DELETE',
            headers: { 'x-csrf-token': csrfToken },
          },
        );
        if (!res.ok) {
          setConnectedIds((prev) => new Set([...prev, id]));
          toast.error(await readErrorMessage(res, 'Could not disconnect. Try again later.'));
        } else {
          await announceVendorNotice(res, id);
          setGrantedScopes((prev) => {
            if (!(id in prev)) return prev;
            const next = { ...prev };
            delete next[id];
            return next;
          });
          setNeedsReauthorizationIds((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
          invalidateConnectorsCache();
        }
      } catch {
        setConnectedIds((prev) => new Set([...prev, id]));
        toast.error('Network error while disconnecting. Check your connection and try again.');
      } finally {
        setMutatingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [isSignedIn],
  );

  return {
    connectedIds,
    connectedAtMap,
    sources,
    customNames,
    toolConnectorIds,
    grantedScopes,
    needsReauthorizationIds,
    notRespondingIds,
    availableIds,
    requestedPermissions,
    setupRequirements,
    loading,
    error,
    mutatingIds,
    connect,
    reconnect,
    disconnect,
    retry,
  };
}
