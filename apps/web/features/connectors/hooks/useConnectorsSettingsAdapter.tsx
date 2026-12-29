'use client';

import {
  Button,
  DirectoryActionConfirmation,
  Spinner,
  Switch,
  translateUiPlural,
} from '@agiworkforce/ui';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  CLOUD_CODE_PAGE_ROUTE,
  ErrorCode,
  billingPlanCapabilityUpgradeMessage,
  connectorsReleased,
} from '@agiworkforce/types';
import { useCapability, useCapabilityDecision } from '@agiworkforce/unified-chat';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { z } from 'zod';
import {
  CONNECTOR_ACCOUNT_STATE_PATH,
  CONNECTOR_OAUTH_START_PATH,
  CUSTOM_CONNECTORS_PATH,
  ConnectConflictResponseSchema,
  ConnectorAccountStateResponseSchema,
  ConnectorConnectionSchema,
  ConnectorOAuthStartResponseSchema,
  CreatedCustomConnectorSchema,
  CustomConnectorSchema,
  CustomConnectorSummarySchema,
  ListConnectorsResponseSchema,
  ListCustomConnectorsResponseSchema,
  MANAGED_CLOUD_CONNECTORS_PATH,
  SetConnectorAccountStateResponseSchema,
  connectorDisconnectDataNote,
  connectorErrorMessage,
  type ConnectRequest,
  type SetConnectorAccountStateRequest,
  type CreateCustomConnectorRequest,
} from '@agiworkforce/cloud-contracts';
import type {
  CustomConnectorPreset,
  DirectoryAdapter,
  DirectoryConnectorDetail,
  SettingsDataAdapter,
  SettingsNavBadge,
} from '@agiworkforce/ui';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { ConnectorAccountSummary } from '@/features/connectors/components/ConnectorAccountSummary';
import { ConnectorApiKeyForm } from '@/features/connectors/components/ConnectorApiKeyForm';
import { ConnectorCapabilitiesPanel } from '@/features/connectors/components/ConnectorCapabilitiesPanel';
import { ConnectorHealthDashboard } from '@/features/connectors/components/ConnectorHealthDashboard';
import { ToolPermissionsPanel } from '@/features/connectors/components/ToolPermissionsPanel';
import type { ReconnectConnector } from '@/features/connectors/components/WithheldConnectorTools';
import { McpResourceList } from '@/features/chat/components/mcp/McpResourceList';
import { ConnectorConsentSummary } from '@/features/connectors/components/ConnectorConsentSummary';
import {
  ConnectorGrantedScopeList,
  ConnectorScopeList,
} from '@/features/connectors/components/ConnectorScopeList';
import {
  announceVendorNotice,
  brokerOutcomeMessage,
  settingsConnectorReturnPath,
  withConnectorReturnPath,
} from '@/features/connectors/hooks/use-connectors';
import {
  connectBankAccountsWithPlaid,
  plaidLinkRoutesOf,
} from '@/features/connectors/lib/plaid-link';
import { accountUrlConnector } from '@/lib/connectors/account-url-connectors';
import { getCsrfToken } from '@/lib/client/csrf';
import { GITHUB_APP_INSTALLATIONS_SETTINGS_URL } from '@/lib/github-installation-access';
import { toUserMessage } from '@/lib/user-error-message';
import {
  CONNECTOR_NOT_RESPONDING_COPY,
  CONNECTOR_REAUTHORIZATION_COPY,
  useDirectoryAdapter,
} from '@/features/directory';
import {
  readRequestedPermissions,
  type RequestedConnectorPermissions,
} from '../lib/requested-permissions';
import { announceBankConnected } from '@features/finance/lib/announce-bank-connected';
import {
  openConnectorAuthorization,
  requestConnectorConsent,
} from '../lib/open-connector-authorization';
import { lockConnectorDirectory } from '../lib/connector-release-lock';
import { planLockConnectorDirectory } from '@/features/directory/services/connectors-directory';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { SettingsPageLink } from '@/features/settings/components/SettingsSectionLink';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import { openUpgrade } from '@shared/lib/app-commands';
import { responseErrorMessage } from '@shared/utils/api-error';

export const CONNECTOR_DETAIL_FOOTER_TESTID = 'connector-detail-footer';

const GITHUB_INSTALLATIONS_LABEL = 'Verified GitHub App installations';
const GITHUB_REPOSITORY_ACCESS_LINK = 'Check repository access in Code';
const GITHUB_MANAGE_ACCESS_LINK = 'Manage repository access on GitHub';
const GITHUB_PR_REVIEW_LABEL = 'Review pull requests';
const GITHUB_PR_REVIEW_HINT =
  'When a pull request opens on an account below, AGI reviews it and posts the review as a comment.';
const GITHUB_PR_REVIEW_FAILED = 'Could not save the pull request review setting.';

export const CONNECTOR_ACCOUNT_SWITCH_TESTID = 'connector-account-switch';
const CONNECTOR_ACCOUNT_SWITCH_LABEL = 'Use in chats';
const CONNECTOR_ACCOUNT_SWITCH_HINT = 'When off, AGI cannot use this connector in any chat.';
const CONNECTOR_ACCOUNT_STATE_UNAVAILABLE =
  'Whether this connector is on could not be loaded. Retry to change it.';
const CONNECTOR_ACCOUNT_STATE_SAVE_FAILED = 'Could not save whether this connector is on.';

const TOOL_PERMISSIONS_LABEL = 'Tool permissions';
const TOOL_PERMISSIONS_HINT = 'Choose when the assistant may use each of this connector’s tools.';
const DISCONNECT_CONFIRM_LABEL = 'Disconnect';
const DISCONNECT_UNNAMED_CONNECTOR = 'this connector';

export function disconnectConfirmTitle(name: string | null): string {
  return name ? `Disconnect ${name}?` : `Disconnect ${DISCONNECT_UNNAMED_CONNECTOR}?`;
}

export function disconnectConfirmDescription(
  name: string | null,
  connector: { id: string; url?: string | null },
): string {
  const subject = name ?? DISCONNECT_UNNAMED_CONNECTOR;
  return `The connection to ${subject} and the tool permissions you set for it are removed, and the permissions cannot be restored. ${connectorDisconnectDataNote(subject, connector)} Connecting again asks for your consent again.`;
}

class LoadFailure extends Error {
  constructor(
    readonly status: number | null,
    readonly refusal: string | null = null,
  ) {
    super(`load failed: ${status ?? 'network'}`);
  }
}

const ORGANIZATION_POLICY_REFUSAL = 'organization_policy';
const MAX_REFUSAL_CHARS = 500;
const SERVICE_UNAVAILABLE_STATUS = 503;

const RefusalBodySchema = z.object({
  error: z.object({
    type: z.string().optional(),
    code: z.string().optional(),
    message: z.string().trim().min(1).max(MAX_REFUSAL_CHARS),
  }),
});

function workspaceRefusalSentence(body: unknown): string | null {
  const parsed = RefusalBodySchema.safeParse(body);
  if (!parsed.success) return null;
  const { type, code, message } = parsed.data.error;
  return type === ORGANIZATION_POLICY_REFUSAL || code === ErrorCode.FORBIDDEN ? message : null;
}

function loadFailureMessage(subject: string, error: unknown): string {
  const status =
    error instanceof LoadFailure
      ? error.status
      : typeof (error as { status?: unknown })?.status === 'number'
        ? (error as { status: number }).status
        : null;
  if (status === 401) {
    return `Your session expired. Reload the page to sign back in, then reopen ${subject}.`;
  }
  if (status === 403 && error instanceof LoadFailure && error.refusal) {
    return error.refusal;
  }
  if (status === SERVICE_UNAVAILABLE_STATUS) {
    return `${subject} could not be loaded because the service is temporarily unavailable. Try again in a moment.`;
  }
  if (status !== null && status >= 500) {
    return `${subject} could not be loaded because the server returned an error. This is not a problem with your connection, retry, or contact support if it persists.`;
  }
  if (status !== null) {
    return `${subject} could not be loaded (the server rejected the request). Retry, or contact support if it persists.`;
  }
  return `${subject} could not be loaded. Check your connection and try again.`;
}

class ConnectorLoadError extends Error {
  constructor(
    readonly kind: 'invalid-data' | 'status',
    readonly status: number | null = null,
    readonly refusal: string | null = null,
  ) {
    super(kind);
  }
}

// GET /api/github/installations is fetched independently from the other two
// connector sources: its failure means GitHub's connected state can't be
// confirmed right now, not
// that the whole directory is unreachable, so it degrades to this scoped
// notice instead of the global connectorsError.
const GITHUB_INSTALLATIONS_NOTICE =
  'GitHub app installations could not be loaded. GitHub may show as not connected here until this is retried.';

const CONNECTOR_DATA_DEGRADED_NOTICE =
  'Some connector data could not be read. Valid connectors remain available; retry to refresh.';

const ConnectorRowSchema = ConnectorConnectionSchema.pick({
  connectorId: true,
  connectedAt: true,
  needsReauthorization: true,
  health: true,
  scopes: true,
}).partial({ connectedAt: true });

const ConnectorsResponseSchema = ListConnectorsResponseSchema.pick({ available: true })
  .partial()
  .extend({ connectors: z.array(ConnectorRowSchema) });

const AvailableConnectorIdSchema = ListConnectorsResponseSchema.shape.available.element;

const GitHubInstallationsResponseSchema = z.object({
  installations: z.array(
    z.object({
      installation_id: z.number().int().positive(),
      created_at: z.string().optional(),
      account_login: z.string().optional(),
      pr_review_enabled: z.boolean().optional(),
    }),
  ),
});

const CustomConnectorRowSchema = CustomConnectorSummarySchema.pick({
  id: true,
  name: true,
  url: true,
  createdAt: true,
  directoryId: true,
  shortId: true,
  signInRequired: true,
  signedIn: true,
}).partial({ shortId: true });

const CustomConnectorsResponseSchema = ListCustomConnectorsResponseSchema.pick({
  oauthRedirectUri: true,
}).extend({ connectors: z.array(CustomConnectorRowSchema) });

const OAuthRedirectUriSchema = ListCustomConnectorsResponseSchema.pick({ oauthRedirectUri: true });

const OAuthStartSchema = ConnectorOAuthStartResponseSchema.pick({
  authorizeUrl: true,
  error: true,
  status: true,
});

const ConnectedSchema = z.object({
  connector: ConnectorConnectionSchema.pick({ connectorId: true, connectedAt: true }).partial({
    connectedAt: true,
  }),
});

const CreatedCustomConnectorRowSchema = CreatedCustomConnectorSchema.pick({
  signInRequired: true,
}).extend({
  connector: CustomConnectorSchema.pick({ id: true, shortId: true, name: true }),
});

type ParsedConnectorRow = z.infer<typeof ConnectorRowSchema>;

type ParsedCustomConnectorRow = z.infer<typeof CustomConnectorRowSchema>;

function salvageRow<Row>(
  schema: z.ZodType<Row>,
  raw: unknown,
): { row: Row | null; degraded: boolean } {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { row: parsed.data, degraded: false };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { row: null, degraded: true };
  const invalid = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  const retried = schema.safeParse(
    Object.fromEntries(Object.entries(raw).filter(([key]) => !invalid.has(key))),
  );
  return { row: retried.success ? retried.data : null, degraded: true };
}

function salvageRows<Row>(
  schema: z.ZodType<Row>,
  value: unknown,
): { rows: Row[]; degraded: boolean } | null {
  if (!Array.isArray(value)) return null;
  let degraded = false;
  const rows: Row[] = [];
  for (const raw of value) {
    const salvaged = salvageRow(schema, raw);
    if (salvaged.degraded) degraded = true;
    if (salvaged.row !== null) rows.push(salvaged.row);
  }
  return { rows, degraded };
}

function readConnectorResponse(value: unknown): {
  rows: ParsedConnectorRow[];
  available: string[];
  degraded: boolean;
} | null {
  if (!value || typeof value !== 'object') return null;
  const envelope = value as { connectors?: unknown; available?: unknown };
  const connectors = salvageRows(ConnectorRowSchema, envelope.connectors);
  if (!connectors) return null;
  if (envelope.available === undefined) return { ...connectors, available: [] };
  const available = salvageRows(AvailableConnectorIdSchema, envelope.available);
  return {
    rows: connectors.rows,
    available: available?.rows ?? [],
    degraded: connectors.degraded || available === null || available.degraded,
  };
}

function readCustomConnectorResponse(value: unknown): {
  rows: ParsedCustomConnectorRow[];
  degraded: boolean;
} | null {
  if (!value || typeof value !== 'object') return null;
  return salvageRows(CustomConnectorRowSchema, (value as { connectors?: unknown }).connectors);
}

const CONNECTOR_NOT_CONNECTED_LABEL = 'Not connected';

const CAPABILITY_SENTENCE_END = '.';

const CUSTOM_CONNECTOR_ID_PREFIX = 'custom-';
const CUSTOM_CONNECTOR_CATEGORY = 'Custom';
const CUSTOM_CONNECTOR_AUTH_TYPE = 'custom_mcp';
const CUSTOM_CONNECTOR_SIGN_IN_COPY = 'Sign-in required';
const CUSTOM_CONNECTOR_OAUTH_CLIENT_HINT =
  'If the server gave you an OAuth client, add it again with its Client ID and Secret under Advanced settings.';
const CUSTOM_CONNECTOR_ICON_BG = 'from-muted to-muted';
const CUSTOM_CONNECTOR_ICON_TEXT = 'MCP';

function readOAuthRedirectUri(value: unknown): string | null {
  const parsed = OAuthRedirectUriSchema.safeParse(value);
  return parsed.success ? (parsed.data.oauthRedirectUri ?? null) : null;
}

function customSignInPending(row: ParsedCustomConnectorRow): boolean {
  return row.signInRequired === true && row.signedIn !== true && row.shortId !== undefined;
}

function capabilityDescription(connector: (typeof CONNECTORS)[number]): string {
  const summary = connector.capabilitySummary;
  if (!summary) return connector.description;
  return `${summary.charAt(0).toUpperCase()}${summary.slice(1)}${CAPABILITY_SENTENCE_END}`;
}

export const SETTINGS_CONNECTORS = CONNECTORS.filter((c) => !c.exclusive).map((c) => ({
  id: c.id,
  name: c.name,
  publisher: c.name,
  description: capabilityDescription(c),
  category: c.category,
  authType: c.authType,
  actionCount: c.actionCount,
  phase: c.phase,
  iconBg: c.iconBg,
  iconText: c.iconText,
  canConnect: false,
  statusLabel: CONNECTOR_NOT_CONNECTED_LABEL,
}));

export type ConnectorsSettingsAdapterSlice = Pick<
  SettingsDataAdapter,
  | 'addCustomConnector'
  | 'customConnectorAuthTokenSupported'
  | 'customConnectorOAuthClientSupported'
  | 'customConnectorOAuthRedirectUri'
  | 'customConnectorPreset'
>;

function accountUrlPreset(connectorId: unknown): CustomConnectorPreset | null {
  const connector = typeof connectorId === 'string' ? accountUrlConnector(connectorId) : null;
  if (!connector) return null;
  return {
    name: connector.name,
    urlFormat: connector.urlFormat,
    hint: `Paste your ${connector.name} MCP server URL. Sign in with an admin OAuth client or a personal access token.`,
    documentationUrl: connector.documentationUrl,
  };
}

export interface ToolPermissionsConnector {
  id: string;
  name: string;
  iconText: string;
  iconBg: string;
}

const DIRECTORY_CONNECTOR_ICON_BG = 'from-muted to-muted';
const MONOGRAM_LENGTH = 2;

function toolPermissionsTargetFor(
  connectorId: string,
  detail: DirectoryConnectorDetail,
): ToolPermissionsConnector {
  return {
    id: connectorId,
    name: detail.name,
    iconText: (detail.monogram ?? detail.name.slice(0, MONOGRAM_LENGTH)).toUpperCase(),
    iconBg: DIRECTORY_CONNECTOR_ICON_BG,
  };
}

export const CONNECTOR_TOOL_PERMISSIONS_TESTID = 'connector-tool-permissions';

function ConnectorToolPermissionsSection({
  connectorId,
  detail,
  onReconnect,
  grantRevision,
}: {
  connectorId: string;
  detail: DirectoryConnectorDetail;
  onReconnect?: ReconnectConnector;
  grantRevision?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  return (
    <section
      aria-label={TOOL_PERMISSIONS_LABEL}
      className="rounded-lg border border-border"
      data-testid={CONNECTOR_TOOL_PERMISSIONS_TESTID}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((current) => !current)}
        className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-xs text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        <span className="min-w-0">
          <span className="font-medium">{TOOL_PERMISSIONS_LABEL}</span>
          <span className="mt-0.5 block text-muted-foreground">{TOOL_PERMISSIONS_HINT}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
        />
      </button>
      <div id={contentId} hidden={!expanded} className="border-t border-border px-3 py-3">
        {expanded ? (
          <ToolPermissionsPanel
            connector={toolPermissionsTargetFor(connectorId, detail)}
            open
            inline
            onOpenChange={(next) => setExpanded(next)}
            onReconnect={onReconnect}
            grantRevision={grantRevision}
          />
        ) : null}
      </div>
    </section>
  );
}

export interface ConnectorsSettingsAdapterParams {
  open: boolean;
  authedHeaders: (base?: Record<string, string>) => Promise<Record<string, string>>;
  onOpenCustomConnector?: () => void;
  directorySkillActions?: {
    onCreateSkill?: () => void;
    onEditSkill?: (name: string) => void;
    createSkillLabel?: string;
  };
}

export interface ConnectorsSettingsAdapterResult {
  adapter: ConnectorsSettingsAdapterSlice;
  clearCustomConnectorPreset: () => void;
  directoryAdapter: DirectoryAdapter;
  directoryHeaderActions: Partial<Record<string, ReactNode>> | undefined;
  planPane: ReactNode | null;
  navBadges: Partial<Record<string, SettingsNavBadge>> | undefined;
}

const CONNECTORS_UNAVAILABLE_COPY = 'Connectors are unavailable right now';

function ConnectorsUpgradeButton({ className }: { className?: string }) {
  const router = useGuardedRouter();
  const { closeSettings } = useSettingsModal();
  return (
    <Button
      size="sm"
      className={className}
      onClick={() => {
        closeSettings();
        openUpgrade((href) => router.push(href));
      }}
    >
      Upgrade
    </Button>
  );
}

function ConnectorsPlanNotice() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-h4 text-foreground">{BILLING_PLAN_CAPABILITY_LABELS.connectors}</h2>
      <div role="status" className="rounded-lg border border-border bg-card px-4 py-4">
        <p className="text-sm text-muted-foreground">
          {billingPlanCapabilityUpgradeMessage('connectors')}
        </p>
        <ConnectorsUpgradeButton className="mt-3" />
      </div>
    </div>
  );
}

function ConnectorsPlanLoading() {
  return (
    <div className="flex justify-center py-16">
      <Spinner aria-label="Loading connectors" />
    </div>
  );
}

export function useConnectorsSettingsAdapter({
  open,
  authedHeaders,
  onOpenCustomConnector,
  directorySkillActions,
}: ConnectorsSettingsAdapterParams): ConnectorsSettingsAdapterResult {
  const router = useRouter();
  const connectorsAllowed = useCapability('canUseConnectors');
  const connectorsDecision = useCapabilityDecision('canUseConnectors');
  const planLocked =
    connectorsDecision?.allowed === false && connectorsDecision.reason === 'requires_upgrade';
  const [connectedConnectors, setConnectedConnectors] = useState<ParsedConnectorRow[]>([]);
  const [customConnectorPreset, setCustomConnectorPreset] = useState<CustomConnectorPreset | null>(
    null,
  );
  const clearCustomConnectorPreset = useCallback(() => setCustomConnectorPreset(null), []);
  // OAuth grants the server reports as expired or revoked. `/api/connectors`
  // has always returned this per row; nothing outside the Connectors page read
  // it, so a connector could stop working and the only way to find out was to
  // open that one page and scroll to the right row.
  const [expiredConnectorIds, setExpiredConnectorIds] = useState<string[]>([]);
  const [githubInstallations, setGithubInstallations] = useState<
    {
      installation_id: number;
      created_at?: string;
      account_login?: string;
      pr_review_enabled?: boolean;
    }[]
  >([]);
  // Connector ids the server reports as actually connectable on web (GET
  // /api/connectors `available`): github when the GitHub App is configured, plus
  // operator-mapped remote MCP connectors. Drives canConnect instead of a
  // build-time hardcoded false.
  const [availableIds, setAvailableIds] = useState<string[]>([]);
  const [requestedPermissions, setRequestedPermissions] =
    useState<RequestedConnectorPermissions | null>(null);
  const [customConnectors, setCustomConnectors] = useState<ParsedCustomConnectorRow[]>([]);
  const [oauthRedirectUri, setOauthRedirectUri] = useState<string | null>(null);

  const [accountDisabledIds, setAccountDisabledIds] = useState<ReadonlySet<string> | null>(null);
  const [accountStateNotice, setAccountStateNotice] = useState<string | null>(null);
  const [accountStatePending, setAccountStatePending] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const [connectorsError, setConnectorsError] = useState<string | null>(null);
  const [connectorsLoaded, setConnectorsLoaded] = useState(false);
  const [connectorsNotice, setConnectorsNotice] = useState<string | null>(null);
  const [githubInstallationsNotice, setGithubInstallationsNotice] = useState<string | null>(null);

  const refreshCustomConnectors = useCallback(async () => {
    const response = await fetch(CUSTOM_CONNECTORS_PATH, {
      credentials: 'include',
      headers: await authedHeaders(),
    });
    if (!response.ok) throw new Error('Custom connector directory request failed.');
    const body = await response.json();
    setOauthRedirectUri(readOAuthRedirectUri(body));
    const parsed = CustomConnectorsResponseSchema.safeParse(body);
    if (parsed.success) {
      setCustomConnectors(parsed.data.connectors);
      return;
    }
    const fallback = readCustomConnectorResponse(body);
    if (!fallback) throw new Error('Custom connector directory returned invalid data.');
    setCustomConnectors(fallback.rows);
    if (fallback.degraded) {
      setConnectorsNotice(CONNECTOR_DATA_DEGRADED_NOTICE);
    }
  }, [authedHeaders]);

  const loadConnectors = useCallback(
    async (signal?: AbortSignal) => {
      setConnectorsError(null);
      setConnectorsNotice(null);
      setGithubInstallationsNotice(null);
      try {
        const requestOptions = {
          credentials: 'include' as const,
          headers: await authedHeaders(),
          ...(signal ? { signal } : {}),
        };
        const [connectorsResponse, installationsResponse, customResponse] = await Promise.all([
          fetch(MANAGED_CLOUD_CONNECTORS_PATH, requestOptions),
          fetch('/api/github/installations', requestOptions),
          fetch(CUSTOM_CONNECTORS_PATH, requestOptions),
        ]);
        const failed = [connectorsResponse, customResponse].find((response) => !response.ok);
        if (failed) {
          const refusal = workspaceRefusalSentence(await failed.json().catch(() => null));
          throw new ConnectorLoadError('status', failed.status, refusal);
        }
        const [connectorsJson, customJson] = await Promise.all([
          connectorsResponse.json(),
          customResponse.json(),
        ]);
        const connectorsResult = ConnectorsResponseSchema.safeParse(connectorsJson);
        const customResult = CustomConnectorsResponseSchema.safeParse(customJson);
        const connectorsFallback = connectorsResult.success
          ? {
              rows: connectorsResult.data.connectors,
              available: connectorsResult.data.available ?? [],
              degraded: false,
            }
          : readConnectorResponse(connectorsJson);
        const customFallback = customResult.success
          ? { rows: customResult.data.connectors, degraded: false }
          : readCustomConnectorResponse(customJson);
        if (!connectorsFallback || !customFallback) {
          throw new ConnectorLoadError('invalid-data');
        }
        if (signal?.aborted) return;
        setConnectedConnectors(connectorsFallback.rows);
        setAvailableIds(connectorsFallback.available);
        setRequestedPermissions(readRequestedPermissions(connectorsJson));
        setExpiredConnectorIds(
          connectorsFallback.rows
            .filter((connector) => connector.needsReauthorization)
            .map((connector) => connector.connectorId),
        );
        setCustomConnectors(customFallback.rows);
        setOauthRedirectUri(readOAuthRedirectUri(customJson));
        if (connectorsFallback.degraded || customFallback.degraded) {
          setConnectorsNotice(CONNECTOR_DATA_DEGRADED_NOTICE);
        }

        // Deliberately isolated from the try/catch above: a malformed body or
        // JSON parse failure here must still degrade to the scoped notice,
        // never escalate to the blocking connectorsError.
        if (!installationsResponse.ok) {
          setGithubInstallations([]);
          setGithubInstallationsNotice(GITHUB_INSTALLATIONS_NOTICE);
        } else {
          try {
            const installationsResult = GitHubInstallationsResponseSchema.safeParse(
              await installationsResponse.json(),
            );
            if (installationsResult.success) {
              setGithubInstallations(installationsResult.data.installations);
            } else {
              setGithubInstallations([]);
              setGithubInstallationsNotice(GITHUB_INSTALLATIONS_NOTICE);
            }
          } catch {
            setGithubInstallations([]);
            setGithubInstallationsNotice(GITHUB_INSTALLATIONS_NOTICE);
          }
        }
      } catch (error) {
        if (signal?.aborted) return;
        setConnectorsError(
          error instanceof ConnectorLoadError && error.kind === 'invalid-data'
            ? 'Connectors returned data this page could not read. Try again, or contact support if it persists.'
            : loadFailureMessage(
                'Connectors',
                error instanceof ConnectorLoadError
                  ? new LoadFailure(error.status, error.refusal)
                  : error,
              ),
        );
      } finally {
        if (!signal?.aborted) setConnectorsLoaded(true);
      }
    },
    [authedHeaders],
  );

  const loadAccountState = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const response = await fetch(CONNECTOR_ACCOUNT_STATE_PATH, {
          credentials: 'include',
          headers: await authedHeaders(),
          ...(signal ? { signal } : {}),
        });
        const parsed = response.ok
          ? ConnectorAccountStateResponseSchema.safeParse(await response.json())
          : null;
        if (signal?.aborted) return;
        if (!parsed?.success) {
          setAccountDisabledIds(null);
          return;
        }
        setAccountDisabledIds(new Set(parsed.data.disabledConnectorIds));
      } catch {
        if (!signal?.aborted) setAccountDisabledIds(null);
      }
    },
    [authedHeaders],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void loadAccountState(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadAccountState, open]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void loadConnectors(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadConnectors, open]);

  const selfAddedConnectors = useMemo(
    () => customConnectors.filter((c) => c.directoryId === undefined),
    [customConnectors],
  );

  const customSettingsConnectors = useMemo(
    () =>
      selfAddedConnectors.map((c) => ({
        id: `${CUSTOM_CONNECTOR_ID_PREFIX}${c.id}`,
        name: c.name,
        description: c.url,
        category: CUSTOM_CONNECTOR_CATEGORY,
        authType: CUSTOM_CONNECTOR_AUTH_TYPE,
        actionCount: 0,
        phase: 1,
        iconBg: CUSTOM_CONNECTOR_ICON_BG,
        iconText: CUSTOM_CONNECTOR_ICON_TEXT,
        canConnect: connectorsAllowed && customSignInPending(c),
      })),
    [selfAddedConnectors, connectorsAllowed],
  );

  const [apiKeyConnectorId, setApiKeyConnectorId] = useState<string | null>(null);

  const mergedSettingsConnectors = useMemo(
    () =>
      [
        ...SETTINGS_CONNECTORS.map((c) =>
          !connectorsAllowed
            ? { ...c, canConnect: false, statusLabel: CONNECTORS_UNAVAILABLE_COPY }
            : availableIds.includes(c.id)
              ? { ...c, canConnect: true, statusLabel: undefined }
              : c,
        ),
        ...customSettingsConnectors,
      ] as typeof SETTINGS_CONNECTORS,
    [availableIds, customSettingsConnectors, connectorsAllowed],
  );

  const mergedConnectedConnectors = useMemo(() => {
    // Drop github AND custom rows from the raw /api/connectors list: github is
    // re-derived from real installations below, and custom rows are re-pushed
    // from the richer /api/connectors/custom fetch (this modal keys customs by
    // `custom-<row uuid>` because its remove flow slices the uuid back out;
    // the API's connectorId uses `custom-<shortId>`, the chat serverId).
    const rows = connectedConnectors
      .filter(
        (c) => c.connectorId !== 'github' && !c.connectorId.startsWith(CUSTOM_CONNECTOR_ID_PREFIX),
      )
      .map((c) => ({
        connectorId: c.connectorId,
        ...(c.connectedAt ? { connectedAt: c.connectedAt } : {}),
        ...(c.needsReauthorization
          ? {
              status: 'warning' as const,
              warningLabel: CONNECTOR_REAUTHORIZATION_COPY,
              needsReauthorization: true,
            }
          : c.health === 'not-responding'
            ? { status: 'warning' as const, warningLabel: CONNECTOR_NOT_RESPONDING_COPY }
            : {}),
      }));
    if (githubInstallations.length > 0) {
      rows.push({ connectorId: 'github', connectedAt: githubInstallations[0]?.created_at });
    }
    for (const c of selfAddedConnectors) {
      rows.push({
        connectorId: `${CUSTOM_CONNECTOR_ID_PREFIX}${c.id}`,
        connectedAt: c.createdAt,
        ...(customSignInPending(c)
          ? {
              status: 'warning' as const,
              warningLabel: CUSTOM_CONNECTOR_SIGN_IN_COPY,
              needsReauthorization: true,
            }
          : {}),
      });
    }
    return rows;
  }, [connectedConnectors, githubInstallations, selfAddedConnectors]);

  const startCustomConnectorSignIn = useCallback(
    async (shortId: string, name: string) => {
      const connectorId = `${CUSTOM_CONNECTOR_ID_PREFIX}${shortId}`;
      const target = withConnectorReturnPath(
        `${CONNECTOR_OAUTH_START_PATH}?connectorId=${encodeURIComponent(connectorId)}`,
        settingsConnectorReturnPath(null),
      );
      if (!target) throw new Error(`Could not connect ${name}.`);
      const consent = await requestConnectorConsent({
        id: connectorId,
        name,
        requestedPermissions: requestedPermissions?.[connectorId] ?? null,
      });
      if (!consent) return;
      const res = await fetch(`${target}${target.includes('?') ? '&' : '?'}mode=json`, {
        headers: await authedHeaders(),
        credentials: 'include',
      });
      const parsed = OAuthStartSchema.safeParse(await res.json().catch(() => null));
      const body = parsed.success ? parsed.data : null;
      if (res.ok && body?.authorizeUrl) {
        openConnectorAuthorization(consent, body.authorizeUrl, () => void loadConnectors());
        return;
      }
      throw new Error(
        (body?.status && brokerOutcomeMessage(body.status, name)) ??
          body?.error ??
          `Could not connect ${name}.`,
      );
    },
    [authedHeaders, loadConnectors, requestedPermissions],
  );

  const connectConnector = useCallback(
    async (id: string) => {
      if (id.startsWith(CUSTOM_CONNECTOR_ID_PREFIX)) {
        const row = customConnectors.find((c) => `${CUSTOM_CONNECTOR_ID_PREFIX}${c.id}` === id);
        if (!row?.shortId)
          throw new Error('This connector could not be found. Refresh and try again.');
        await startCustomConnectorSignIn(row.shortId, row.name);
        return;
      }
      const connector = SETTINGS_CONNECTORS.find((c) => c.id === id);
      const name = connector?.name ?? id;
      const csrfToken = await getCsrfToken();
      const connectRequest: ConnectRequest = {
        connectorId: id,
        ...(connector ? { authType: connector.authType } : {}),
      };
      const res = await fetch(MANAGED_CLOUD_CONNECTORS_PATH, {
        method: 'POST',
        headers: await authedHeaders({
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        }),
        credentials: 'include',
        body: JSON.stringify(connectRequest),
      });
      if (!res.ok) {
        // GitHub connects through the App install flow: the server answers POST
        // with 409 + installStartPath. Follow it instead of surfacing an error.
        const raw: unknown = await res
          .clone()
          .json()
          .catch(() => null);
        const conflict = ConnectConflictResponseSchema.safeParse(raw);
        const body = conflict.success ? conflict.data : null;
        if (res.status === 409 && body?.credentialsPath) {
          setApiKeyConnectorId(id);
          return;
        }
        const preset = res.status === 409 ? accountUrlPreset(body?.accountUrlConnector) : null;
        if (preset && onOpenCustomConnector) {
          setCustomConnectorPreset(preset);
          onOpenCustomConnector();
          return;
        }
        const plaidRoutes = res.status === 409 && body ? plaidLinkRoutesOf(body) : null;
        if (plaidRoutes && typeof window !== 'undefined') {
          const connectedAt = await connectBankAccountsWithPlaid(plaidRoutes, authedHeaders);
          if (connectedAt) {
            setConnectedConnectors((prev) => [
              ...prev.filter((c) => c.connectorId !== id),
              { connectorId: id, connectedAt },
            ]);
            announceBankConnected((href) => router.push(href));
          }
          return;
        }
        if (res.status === 409 && typeof window !== 'undefined') {
          if (body?.oauthStartPath) {
            const target = withConnectorReturnPath(
              body.oauthStartPath,
              settingsConnectorReturnPath(id),
            );
            if (target) {
              const consent = await requestConnectorConsent({
                id,
                name,
                requestedPermissions: requestedPermissions?.[id] ?? null,
              });
              if (!consent) return;
              const probeUrl = `${target}${target.includes('?') ? '&' : '?'}mode=json`;
              const probeRes = await fetch(probeUrl, {
                headers: await authedHeaders(),
                credentials: 'include',
              });
              const probeParsed = OAuthStartSchema.safeParse(
                await probeRes.json().catch(() => null),
              );
              const probeBody = probeParsed.success ? probeParsed.data : null;
              if (probeRes.ok && probeBody?.authorizeUrl) {
                openConnectorAuthorization(
                  consent,
                  probeBody.authorizeUrl,
                  () => void loadConnectors(),
                );
                return;
              }
              throw new Error(
                (probeBody?.status && brokerOutcomeMessage(probeBody.status, name)) ??
                  probeBody?.error ??
                  `Could not connect ${name}.`,
              );
            }
          }
          if (body?.installStartPath) {
            const consent = await requestConnectorConsent({
              id,
              name,
              requestedPermissions: requestedPermissions?.[id] ?? null,
            });
            if (!consent) return;
            openConnectorAuthorization(consent, body.installStartPath, () => void loadConnectors());
            return;
          }
        }
        throw new Error(connectorErrorMessage(raw, `Could not connect ${name}.`));
      }
      const connected = ConnectedSchema.safeParse(await res.json().catch(() => null));
      if (!connected.success) throw new Error(`Could not connect ${name}.`);
      const { connector: saved } = connected.data;
      setConnectedConnectors((prev) => [
        ...prev.filter((c) => c.connectorId !== id),
        { connectorId: saved.connectorId, connectedAt: saved.connectedAt },
      ]);
    },
    [
      authedHeaders,
      customConnectors,
      onOpenCustomConnector,
      router,
      startCustomConnectorSignIn,
      loadConnectors,
      requestedPermissions,
    ],
  );

  const accountStateConnectorId = useCallback(
    (connectorId: string): string | null => {
      if (!connectorId.startsWith(CUSTOM_CONNECTOR_ID_PREFIX)) {
        const linked = customConnectors.find((row) => row.directoryId === connectorId);
        if (!linked) return connectorId;
        return linked.shortId ? `${CUSTOM_CONNECTOR_ID_PREFIX}${linked.shortId}` : null;
      }
      const row = customConnectors.find(
        (custom) => `${CUSTOM_CONNECTOR_ID_PREFIX}${custom.id}` === connectorId,
      );
      return row?.shortId ? `${CUSTOM_CONNECTOR_ID_PREFIX}${row.shortId}` : null;
    },
    [customConnectors],
  );

  const setConnectorAccountEnabled = useCallback(
    async (serverId: string, enabled: boolean) => {
      setAccountStateNotice(null);
      setAccountStatePending((pending) => new Set(pending).add(serverId));
      try {
        const csrfToken = await getCsrfToken();
        const request: SetConnectorAccountStateRequest = { connectorId: serverId, enabled };
        const res = await fetch(CONNECTOR_ACCOUNT_STATE_PATH, {
          method: 'PUT',
          headers: await authedHeaders({
            'Content-Type': 'application/json',
            'x-csrf-token': csrfToken,
          }),
          credentials: 'include',
          body: JSON.stringify(request),
        });
        const raw: unknown = await res.json().catch(() => null);
        const saved = res.ok ? SetConnectorAccountStateResponseSchema.safeParse(raw) : null;
        if (!saved?.success) {
          throw new Error(connectorErrorMessage(raw, CONNECTOR_ACCOUNT_STATE_SAVE_FAILED));
        }
        setAccountDisabledIds((current) => {
          const next = new Set(current ?? []);
          if (saved.data.enabled) next.delete(saved.data.connectorId);
          else next.add(saved.data.connectorId);
          return next;
        });
      } catch (error) {
        setAccountStateNotice(toUserMessage(error, CONNECTOR_ACCOUNT_STATE_SAVE_FAILED));
      } finally {
        setAccountStatePending((pending) => {
          const next = new Set(pending);
          next.delete(serverId);
          return next;
        });
      }
    },
    [authedHeaders],
  );

  const renderAccountSwitch = (connectorId: string, name: string): ReactNode => {
    const serverId = accountStateConnectorId(connectorId);
    if (serverId === null) return null;
    const loaded = accountDisabledIds !== null;
    const enabled = loaded && !accountDisabledIds.has(serverId);
    return (
      <div
        className="flex flex-col gap-1 rounded-lg border border-border px-3 py-2"
        data-testid={CONNECTOR_ACCOUNT_SWITCH_TESTID}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{CONNECTOR_ACCOUNT_SWITCH_LABEL}</p>
            <p className="text-xs text-muted-foreground">{CONNECTOR_ACCOUNT_SWITCH_HINT}</p>
          </div>
          <Switch
            aria-label={`${CONNECTOR_ACCOUNT_SWITCH_LABEL}: ${name}`}
            checked={enabled}
            disabled={!loaded || accountStatePending.has(serverId)}
            onCheckedChange={(next) => void setConnectorAccountEnabled(serverId, next)}
          />
        </div>
        {!loaded ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{CONNECTOR_ACCOUNT_STATE_UNAVAILABLE}</p>
            <button
              type="button"
              onClick={() => void loadAccountState()}
              className="shrink-0 rounded-md border border-border px-3 py-1 text-sm text-foreground transition-colors hover:bg-muted"
            >
              Retry
            </button>
          </div>
        ) : null}
        {accountStateNotice ? (
          <p role="alert" className="text-sm text-destructive-text">
            {accountStateNotice}
          </p>
        ) : null}
      </div>
    );
  };

  const setGithubPrReview = useCallback(
    async (installationId: number, enabled: boolean) => {
      const csrfToken = await getCsrfToken();
      const previous = githubInstallations;
      setGithubInstallations((rows) =>
        rows.map((row) =>
          row.installation_id === installationId ? { ...row, pr_review_enabled: enabled } : row,
        ),
      );
      const res = await fetch('/api/github/installations', {
        method: 'PATCH',
        headers: await authedHeaders({
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        }),
        credentials: 'include',
        body: JSON.stringify({ installationId, prReviewEnabled: enabled }),
      });
      if (!res.ok) {
        setGithubInstallations(previous);
        throw new Error(
          await responseErrorMessage(res, 'Could not save the pull request review setting.'),
        );
      }
    },
    [authedHeaders, githubInstallations],
  );

  const removeConnection = useCallback(
    async (id: string) => {
      const csrfToken = await getCsrfToken();
      if (id === 'github') {
        // GitHub "connected" state is its App installations; disconnect
        // removes each installation via the real installations endpoint.
        const remaining = [...githubInstallations];
        const notices = new Set<string>();
        for (const installation of githubInstallations) {
          const res = await fetch('/api/github/installations', {
            method: 'DELETE',
            headers: await authedHeaders({
              'Content-Type': 'application/json',
              'x-csrf-token': csrfToken,
            }),
            credentials: 'include',
            body: JSON.stringify({ installationId: installation.installation_id }),
          });
          if (!res.ok) {
            setGithubInstallations(remaining);
            throw new Error(
              await responseErrorMessage(
                res,
                'The GitHub App is still installed on that account, so nothing was disconnected.',
              ),
            );
          }
          const body = (await res.json().catch(() => ({}))) as { notice?: unknown };
          if (typeof body.notice === 'string' && body.notice) notices.add(body.notice);
          remaining.splice(
            remaining.findIndex((row) => row.installation_id === installation.installation_id),
            1,
          );
        }
        setGithubInstallations([]);
        if (notices.size > 0) {
          toast.warning([...notices].join(' '), {
            id: 'connector-vendor-notice-github',
            duration: Infinity,
          });
        }
        return;
      }
      if (id.startsWith(CUSTOM_CONNECTOR_ID_PREFIX)) {
        const rowId = id.slice(CUSTOM_CONNECTOR_ID_PREFIX.length);
        const res = await fetch(`${CUSTOM_CONNECTORS_PATH}?id=${encodeURIComponent(rowId)}`, {
          method: 'DELETE',
          headers: await authedHeaders({ 'x-csrf-token': csrfToken }),
          credentials: 'include',
        });
        if (!res.ok) {
          throw new Error('Could not remove this connector. Try again.');
        }
        setCustomConnectors((prev) => prev.filter((c) => c.id !== rowId));
        await announceVendorNotice(res, id);
        return;
      }
      const res = await fetch(
        `${MANAGED_CLOUD_CONNECTORS_PATH}?connectorId=${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: await authedHeaders({ 'x-csrf-token': csrfToken }),
          credentials: 'include',
        },
      );
      if (!res.ok) {
        throw new Error('Could not disconnect. Try again.');
      }
      setConnectedConnectors((prev) => prev.filter((c) => c.connectorId !== id));
      await announceVendorNotice(res, id);
    },
    [authedHeaders, githubInstallations],
  );

  const reloadDirectoryConnectors = useRef<(() => Promise<void> | void) | null>(null);

  /**
   * Disconnecting deletes the connector's saved tool permissions, which no
   * undo brings back, so the directory asks first: it turns this confirmation
   * into a dialog that names the consequence and runs the removal on Disconnect.
   */
  const disconnectConnector = useCallback(
    async (id: string): Promise<void> => {
      const custom = customConnectors.find((c) => `${CUSTOM_CONNECTOR_ID_PREFIX}${c.id}` === id);
      const name =
        custom?.name ?? SETTINGS_CONNECTORS.find((connector) => connector.id === id)?.name ?? null;
      throw new DirectoryActionConfirmation(
        disconnectConfirmTitle(name),
        disconnectConfirmDescription(name, { id, url: custom?.signedIn ? custom.url : null }),
        DISCONNECT_CONFIRM_LABEL,
        async () => {
          await removeConnection(id);
          await reloadDirectoryConnectors.current?.();
        },
      );
    },
    [customConnectors, removeConnection],
  );

  const addCustomConnector = useCallback(
    async (input: {
      name: string;
      url: string;
      authToken?: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
    }) => {
      const csrfToken = await getCsrfToken();
      const createRequest: CreateCustomConnectorRequest = {
        name: input.name,
        url: input.url,
        ...(input.authToken ? { authToken: input.authToken } : {}),
        ...(input.oauthClientId ? { oauthClientId: input.oauthClientId } : {}),
        ...(input.oauthClientSecret ? { oauthClientSecret: input.oauthClientSecret } : {}),
      };
      const res = await fetch(CUSTOM_CONNECTORS_PATH, {
        method: 'POST',
        headers: await authedHeaders({
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken,
        }),
        credentials: 'include',
        body: JSON.stringify(createRequest),
      });
      if (!res.ok) {
        throw new Error(
          connectorErrorMessage(
            await res.json().catch(() => null),
            'Could not add connector. Try again.',
          ),
        );
      }
      const parsedCreated = CreatedCustomConnectorRowSchema.safeParse(
        await res.json().catch(() => null),
      );
      const created = parsedCreated.success ? parsedCreated.data : null;
      await refreshCustomConnectors();
      const connector = created?.connector;
      if (!created?.signInRequired || !connector) return;
      try {
        await startCustomConnectorSignIn(connector.shortId, connector.name);
      } catch (error) {
        if (input.oauthClientId) throw error;
        const removed = await fetch(
          `${CUSTOM_CONNECTORS_PATH}?id=${encodeURIComponent(connector.id)}`,
          {
            method: 'DELETE',
            headers: await authedHeaders({ 'x-csrf-token': await getCsrfToken() }),
            credentials: 'include',
          },
        );
        await refreshCustomConnectors();
        if (!removed.ok) throw error;
        const reason = toUserMessage(error, `Could not connect ${input.name}.`);
        throw new Error(`${reason} ${CUSTOM_CONNECTOR_OAUTH_CLIENT_HINT}`);
      }
    },
    [authedHeaders, refreshCustomConnectors, startCustomConnectorSignIn],
  );

  const navBadges = useMemo(
    () =>
      expiredConnectorIds.length > 0
        ? {
            connectors: {
              count: expiredConnectorIds.length,
              description: translateUiPlural(
                'settings',
                'counts.connectorsNeedReconnect',
                expiredConnectorIds.length,
                {
                  one: '{{count}} connector needs to be reconnected',
                  other: '{{count}} connectors need to be reconnected',
                },
              ),
            },
          }
        : undefined,
    [expiredConnectorIds],
  );

  const connectorsPanelNotice =
    [connectorsNotice, githubInstallationsNotice].filter(Boolean).join(' ') || null;

  const grantedScopesFor = (connectorId: string): readonly string[] =>
    connectedConnectors.find((connector) => connector.connectorId === connectorId)?.scopes ?? [];
  const reconnectConnector = (connectorId: string) =>
    directoryAdapter.install?.('connectors', connectorId);

  const releasedDirectoryAdapter = useDirectoryAdapter({
    ...directorySkillActions,
    curatedConnectors: mergedSettingsConnectors,
    connectedConnectors: mergedConnectedConnectors,
    connectorsError,
    connectorsNotice: connectorsPanelNotice,
    renderConnectorDetailFooter: (connectorId: string, detail: DirectoryConnectorDetail) => (
      <div className="flex flex-col gap-3" data-testid={CONNECTOR_DETAIL_FOOTER_TESTID}>
        {apiKeyConnectorId === connectorId ? (
          <ConnectorApiKeyForm
            connectorId={connectorId}
            onConnected={() => {
              setApiKeyConnectorId(null);
              void loadConnectors();
              void releasedDirectoryAdapter.loadSection?.('connectors');
            }}
            onCancel={() => setApiKeyConnectorId(null)}
          />
        ) : null}
        {detail.connected ? (
          <>
            {renderAccountSwitch(connectorId, detail.name)}
            <ConnectorAccountSummary connectorId={connectorId} />
            <ConnectorCapabilitiesPanel
              connectorRef={connectorId}
              connected
              onUnavailable={loadConnectors}
              connectorName={detail.name}
              onReconnect={() => reconnectConnector(connectorId)}
              grantRevision={grantedScopesFor(connectorId).join(' ')}
            />
            <McpResourceList connectorId={connectorId} />
            {connectorId === 'github' && githubInstallations.length > 0 ? (
              <section
                aria-label={GITHUB_INSTALLATIONS_LABEL}
                className="rounded-lg border border-border px-3 py-2"
                data-testid="github-pr-review-settings"
              >
                <p className="text-xs font-medium text-foreground">{GITHUB_INSTALLATIONS_LABEL}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  <SettingsPageLink
                    href={CLOUD_CODE_PAGE_ROUTE}
                    prefetch={false}
                    className="inline-flex min-h-7 items-center text-[var(--chat-accent-primary-text)] underline underline-offset-2 pointer-coarse:min-h-11"
                  >
                    {GITHUB_REPOSITORY_ACCESS_LINK}
                  </SettingsPageLink>
                  <a
                    href={GITHUB_APP_INSTALLATIONS_SETTINGS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-7 items-center text-[var(--chat-accent-primary-text)] underline underline-offset-2 pointer-coarse:min-h-11"
                  >
                    {GITHUB_MANAGE_ACCESS_LINK}
                  </a>
                </div>
                <p className="mt-3 text-xs font-medium text-foreground">{GITHUB_PR_REVIEW_LABEL}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{GITHUB_PR_REVIEW_HINT}</p>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {githubInstallations.map((installation) => (
                    <li
                      key={installation.installation_id}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="truncate text-xs text-foreground">
                        {installation.account_login ?? String(installation.installation_id)}
                      </span>
                      <label className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        <input
                          type="checkbox"
                          data-testid={`github-pr-review-${installation.installation_id}`}
                          checked={Boolean(installation.pr_review_enabled)}
                          onChange={(event) => {
                            const next = event.target.checked;
                            void setGithubPrReview(installation.installation_id, next).catch(
                              (error: unknown) => {
                                setGithubInstallationsNotice(
                                  toUserMessage(error, GITHUB_PR_REVIEW_FAILED),
                                );
                              },
                            );
                          }}
                        />
                        {installation.pr_review_enabled ? 'On' : 'Off'}
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <ConnectorGrantedScopeList scopes={grantedScopesFor(connectorId)} />
            <ConnectorToolPermissionsSection
              key={connectorId}
              connectorId={connectorId}
              detail={detail}
              onReconnect={() => reconnectConnector(connectorId)}
              grantRevision={grantedScopesFor(connectorId).join(' ')}
            />
          </>
        ) : (
          <>
            <ConnectorConsentSummary />
            <ConnectorScopeList
              connectorId={connectorId}
              requested={requestedPermissions?.[connectorId] ?? null}
            />
          </>
        )}
        <ConnectorHealthDashboard />
      </div>
    ),
    onRetryConnectors: loadConnectors,
    onConnectConnector: connectConnector,
    onDisconnectConnector: disconnectConnector,
    requestedPermissions,
  });
  reloadDirectoryConnectors.current = () => releasedDirectoryAdapter.loadSection?.('connectors');
  const directoryAdapter = useMemo(() => {
    const releaseLocked = connectorsReleased()
      ? releasedDirectoryAdapter
      : lockConnectorDirectory(releasedDirectoryAdapter);
    return planLocked ? planLockConnectorDirectory(releaseLocked) : releaseLocked;
  }, [releasedDirectoryAdapter, planLocked]);
  const holdsConnections = mergedConnectedConnectors.length > 0 || customConnectors.length > 0;
  const planPane = !planLocked ? null : !connectorsLoaded ? (
    <ConnectorsPlanLoading />
  ) : connectorsError === null && !holdsConnections ? (
    <ConnectorsPlanNotice />
  ) : null;

  return {
    adapter: {
      ...(connectorsReleased() && !planLocked ? { addCustomConnector } : {}),
      customConnectorAuthTokenSupported: true,
      customConnectorOAuthClientSupported: true,
      ...(oauthRedirectUri ? { customConnectorOAuthRedirectUri: oauthRedirectUri } : {}),
      customConnectorPreset,
    },
    clearCustomConnectorPreset,
    directoryAdapter,
    directoryHeaderActions: planLocked ? { connectors: <ConnectorsUpgradeButton /> } : undefined,
    planPane,
    navBadges,
  };
}
