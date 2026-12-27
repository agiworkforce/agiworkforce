'use client';

import { useConfirmAction, useUiTranslation } from '@agiworkforce/ui';

import { useCallback, useEffect, useState } from 'react';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { getCsrfToken } from '@/lib/client/csrf';
import { responseErrorMessage } from '@/shared/utils/api-error';
import { PageTitle } from '@shared/components/PaneTitle';
import { shortDateTime } from '@shared/utils/format';

interface Connection {
  id: string;
  organization_id: string;
  provider: string;
  directory_id: string;
  display_name: string | null;
  is_active: boolean;
  last_sync_at: string | null;
  created_at: string;
}

interface SyncEvent {
  id: string;
  connection_id: string;
  event_type: string;
  user_email: string | null;
  error: string | null;
  raw_payload?: unknown;
  created_at: string;
}

type RemovalReceipt =
  | { scope: string; outcome: 'unconfirmed' }
  | {
      scope: string;
      outcome: 'reported';
      memberships: number;
      credentials: number;
      ownersRetained: number;
      warnings: number;
    };

type MappedRole = 'admin' | 'member' | 'viewer';

interface GroupSummary {
  id: string;
  connection_id: string;
  display_name: string;
  mapped_role: MappedRole | null;
  member_count: number;
}

interface TokenSummary {
  id: string;
  connection_id: string;
  name: string;
  token_prefix: string;
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

const FALLBACK_MAPPABLE_ROLES: MappedRole[] = ['admin', 'member', 'viewer'];

const PROVIDERS = [
  { value: 'okta', label: 'Okta' },
  { value: 'azure_ad', label: 'Microsoft Entra ID' },
  { value: 'google', label: 'Google Workspace' },
  { value: 'onelogin', label: 'OneLogin' },
  { value: 'generic_scim', label: 'Generic SCIM 2.0' },
] as const;

function nonNegativeCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function parseRemovalReceipt(body: unknown, scope: string): RemovalReceipt {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  const revoked =
    record?.['revoked'] && typeof record['revoked'] === 'object'
      ? (record['revoked'] as Record<string, unknown>)
      : null;
  const memberships = nonNegativeCount(revoked?.['memberships']);
  const credentials = nonNegativeCount(revoked?.['credentials']);
  const ownersRetained = nonNegativeCount(record?.['ownersRetained']);
  const warnings = record?.['warnings'];
  if (
    record?.['success'] !== true ||
    memberships === null ||
    credentials === null ||
    ownersRetained === null ||
    !Array.isArray(warnings)
  ) {
    return { scope, outcome: 'unconfirmed' };
  }
  return {
    scope,
    outcome: 'reported',
    memberships,
    credentials,
    ownersRetained,
    warnings: warnings.length,
  };
}

function eventCleanupWarningCount(event: SyncEvent): number {
  const payload = event.raw_payload;
  if (!payload || typeof payload !== 'object') return 0;
  const warnings = (payload as Record<string, unknown>)['revocationWarnings'];
  return Array.isArray(warnings) ? warnings.length : 0;
}

function formatTimestamp(value: string | null): string {
  if (!value) return 'Never';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Unknown' : shortDateTime(parsed);
}

export default function DirectorySyncAdminPage({
  organizationId,
}: {
  organizationId?: string;
} = {}) {
  const { plural } = useUiTranslation('settings');
  const embedded = organizationId !== undefined;
  const Frame = embedded ? 'div' : 'main';
  const orgQuery = organizationId ? `?organizationId=${encodeURIComponent(organizationId)}` : '';
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [events, setEvents] = useState<SyncEvent[]>([]);
  const [tokens, setTokens] = useState<TokenSummary[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [mappableRoles, setMappableRoles] = useState<MappedRole[]>(FALLBACK_MAPPABLE_ROLES);
  const [canManageRoles, setCanManageRoles] = useState(false);
  const [scimBaseUrl, setScimBaseUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readFailed, setReadFailed] = useState({
    connections: false,
    tokens: false,
    groups: false,
  });
  const [busy, setBusy] = useState(false);
  const [removalReceipt, setRemovalReceipt] = useState<RemovalReceipt | null>(null);

  const [provider, setProvider] = useState<string>('okta');
  const [directoryId, setDirectoryId] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [tokenConnectionId, setTokenConnectionId] = useState('');
  const [tokenName, setTokenName] = useState('');
  const [freshToken, setFreshToken] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [connectionsResponse, tokensResponse, groupsResponse] = await Promise.all([
        fetch(`/api/admin/directory-sync${orgQuery}`, { credentials: 'include' }),
        fetch(`/api/admin/directory-sync/tokens${orgQuery}`, { credentials: 'include' }),
        fetch(`/api/admin/directory-sync/groups${orgQuery}`, { credentials: 'include' }),
      ]);

      setReadFailed({
        connections: !connectionsResponse.ok,
        tokens: !connectionsResponse.ok || !tokensResponse.ok,
        groups: !connectionsResponse.ok || !groupsResponse.ok,
      });
      if (!connectionsResponse.ok) {
        setError(await responseErrorMessage(connectionsResponse));
        setConnections([]);
        setEvents([]);
        setTokens([]);
        setGroups([]);
        setCanManageRoles(false);
        return;
      }

      const body = (await connectionsResponse.json()) as {
        connections?: Connection[];
        events?: SyncEvent[];
        scim_base_url?: string;
      };
      setConnections(body.connections ?? []);
      setEvents(body.events ?? []);
      setScimBaseUrl(body.scim_base_url ?? '');

      if (tokensResponse.ok) {
        const tokenBody = (await tokensResponse.json()) as { tokens?: TokenSummary[] };
        setTokens(tokenBody.tokens ?? []);
      } else {
        setTokens([]);
        setError(await responseErrorMessage(tokensResponse));
      }

      if (groupsResponse.ok) {
        const groupBody = (await groupsResponse.json()) as {
          groups?: GroupSummary[];
          mappable_roles?: MappedRole[];
          can_manage_roles?: boolean;
        };
        setGroups(groupBody.groups ?? []);
        setMappableRoles(
          groupBody.mappable_roles?.length ? groupBody.mappable_roles : FALLBACK_MAPPABLE_ROLES,
        );
        setCanManageRoles(groupBody.can_manage_roles === true);
      } else {
        setGroups([]);
        setCanManageRoles(false);
        setError(await responseErrorMessage(groupsResponse));
      }
    } catch {
      setReadFailed({ connections: true, tokens: true, groups: true });
      setError('Could not reach the directory sync API.');
    } finally {
      setLoading(false);
    }
  }, [orgQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  const createConnection = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const csrf = await getCsrfToken();
      const response = await fetch('/api/admin/directory-sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({
          provider,
          directory_id: directoryId.trim(),
          display_name: displayName.trim() || undefined,
          organizationId,
        }),
      });
      if (!response.ok) {
        setError(await responseErrorMessage(response));
        return;
      }
      setDirectoryId('');
      setDisplayName('');
      await load();
    } catch {
      setError('Could not reach the directory sync API.');
    } finally {
      setBusy(false);
    }
  };

  const deleteConnection = async (connectionId: string) => {
    setBusy(true);
    setError(null);
    setRemovalReceipt(null);
    try {
      const csrf = await getCsrfToken();
      const response = await fetch(
        `/api/admin/directory-sync?id=${encodeURIComponent(connectionId)}`,
        {
          method: 'DELETE',
          credentials: 'include',
          headers: { 'x-csrf-token': csrf },
        },
      );
      if (!response.ok) {
        setError(await responseErrorMessage(response));
        return;
      }
      const receipt = parseRemovalReceipt(await response.json().catch(() => null), orgQuery);
      setRemovalReceipt(receipt);
      await load();
    } catch {
      setError('Could not reach the directory sync API.');
    } finally {
      setBusy(false);
    }
  };

  const mintToken = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFreshToken(null);
    try {
      // Minting a token asks for a fresh proof naming the workspace that owns the connection.
      const tokenOrganizationId =
        connections.find((connection) => connection.id === tokenConnectionId)?.organization_id ??
        organizationId ??
        null;
      const response = await withStepUp(async (headers) => {
        const csrf = await getCsrfToken();
        return fetch('/api/admin/directory-sync/tokens', {
          method: 'POST',
          credentials: 'include',
          headers: { ...headers, 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({
            connectionId: tokenConnectionId,
            name: tokenName.trim(),
            organizationId,
          }),
        });
      }, tokenOrganizationId);
      if (!response.ok) {
        setError(await responseErrorMessage(response));
        return;
      }
      const body = (await response.json()) as { raw_token?: string };
      setFreshToken(body.raw_token ?? null);
      setTokenName('');
      await load();
    } catch (error) {
      if (isStepUpCancelled(error)) return;
      setError('Could not reach the directory sync API.');
    } finally {
      setBusy(false);
    }
  };

  const updateGroupRole = async (groupId: string, mappedRole: MappedRole | null) => {
    setBusy(true);
    setError(null);
    try {
      // A mapping that grants or removes administration asks for a fresh proof naming the group.
      const response = await withStepUp(async (headers) => {
        const csrf = await getCsrfToken();
        return fetch('/api/admin/directory-sync/groups', {
          method: 'PATCH',
          credentials: 'include',
          headers: { ...headers, 'Content-Type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify({ groupId, mappedRole, organizationId }),
        });
      }, groupId);
      if (!response.ok) {
        setError(await responseErrorMessage(response));
        return;
      }
      const body = (await response.json()) as { group?: GroupSummary | null };
      const updated = body.group;
      if (updated) {
        setGroups((current) =>
          current.map((group) => (group.id === updated.id ? { ...group, ...updated } : group)),
        );
      } else {
        await load();
      }
    } catch (error) {
      if (isStepUpCancelled(error)) return;
      setError('Could not reach the directory sync API.');
    } finally {
      setBusy(false);
    }
  };

  const askGroupRole = (group: GroupSummary, mappedRole: MappedRole | null) => {
    if (group.member_count === 0) {
      void updateGroupRole(group.id, mappedRole);
      return;
    }
    const members = plural('counts.members', group.member_count, {
      one: '{{count}} member',
      other: '{{count}} members',
    });
    confirm({
      title: `Map ${group.display_name} to ${mappedRole ?? 'member'}?`,
      description: `This group has ${members}. Their workspace role follows the strongest mapping among their groups, so this can give them administration or take access away.`,
      confirmLabel: 'Change mapping',
      onConfirm: () => updateGroupRole(group.id, mappedRole),
    });
  };

  const revokeToken = async (tokenId: string) => {
    setBusy(true);
    setError(null);
    try {
      const csrf = await getCsrfToken();
      const response = await fetch(
        `/api/admin/directory-sync/tokens/${encodeURIComponent(tokenId)}`,
        { method: 'DELETE', credentials: 'include', headers: { 'x-csrf-token': csrf } },
      );
      if (!response.ok) {
        setError(await responseErrorMessage(response));
        return;
      }
      await load();
    } catch {
      setError('Could not reach the directory sync API.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={embedded ? 'text-foreground' : 'min-h-screen bg-background text-foreground'}>
      {confirmDialog}
      {stepUpDialog}
      <Frame
        id={embedded ? undefined : 'main-content'}
        className={
          embedded ? 'flex flex-col gap-6' : 'mx-auto flex max-w-5xl flex-col gap-8 px-6 py-12'
        }
      >
        <header>
          {embedded ? (
            <h2 className="text-h3">Directory sync (SCIM 2.0)</h2>
          ) : (
            <PageTitle>Directory sync (SCIM 2.0)</PageTitle>
          )}
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Provision and deprovision members from your identity provider. Requires an active
            Enterprise subscription; every request is re-checked against the plan of the admin who
            created the token.
          </p>
          {scimBaseUrl ? (
            <p className="mt-4 text-sm text-foreground">
              SCIM base URL:{' '}
              <code className="rounded-compact bg-muted px-2 py-1 text-success-text">
                {scimBaseUrl}
              </code>
            </p>
          ) : null}
        </header>

        {error ? (
          <p
            role="alert"
            className="rounded-md border border-border bg-card p-3 text-sm text-danger-text"
          >
            {error}
          </p>
        ) : null}

        {removalReceipt && removalReceipt.scope === orgQuery ? (
          <div
            role={
              removalReceipt.outcome === 'unconfirmed' || removalReceipt.warnings > 0
                ? 'alert'
                : 'status'
            }
            className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-border bg-card p-3 text-sm text-foreground"
          >
            <div className="flex flex-col gap-1">
              {removalReceipt.outcome === 'unconfirmed' ? (
                <p>
                  The connection was removed, but the cleanup report could not be read. Check Team
                  settings for members this connection provisioned before assuming their access has
                  ended.
                </p>
              ) : (
                <>
                  <p>
                    Connection removed. Memberships removed: {removalReceipt.memberships}.
                    Credential cleanup attempted for: {removalReceipt.credentials}. Owners kept:{' '}
                    {removalReceipt.ownersRetained}.
                  </p>
                  {removalReceipt.warnings > 0 ? (
                    <p className="text-warning-text">
                      Some credential cleanup could not be confirmed. Check workspace settings for
                      remaining sessions and keys before assuming all access has ended.
                    </p>
                  ) : (
                    <p className="text-muted-foreground">No cleanup problems were reported.</p>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setRemovalReceipt(null)}
              className="rounded-md border border-border px-3 py-1 text-sm text-foreground"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {loading ? <p className="text-sm text-muted-foreground">Loading directory sync…</p> : null}

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-h4 text-foreground">Connections</h2>
          {readFailed.connections ? (
            <p className="mt-2 text-sm text-muted-foreground">The connections could not be read.</p>
          ) : connections.length === 0 && !loading ? (
            <p className="mt-2 text-sm text-muted-foreground">No directory sync connection yet.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {connections.map((connection) => (
                <li
                  key={connection.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                >
                  <div>
                    <p className="text-sm text-foreground">
                      {connection.display_name ?? connection.directory_id}{' '}
                      <span className="text-muted-foreground">({connection.provider})</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Directory {connection.directory_id}, last sync{' '}
                      {formatTimestamp(connection.last_sync_at)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      confirm({
                        title: 'Remove this directory sync connection?',
                        description:
                          'SCIM provisioning stops immediately and the connection, its tokens and its group mappings are deleted. Members already provisioned keep their accounts, but no further changes sync.',
                        confirmLabel: 'Remove connection',
                        onConfirm: () => deleteConnection(connection.id),
                      })
                    }
                    className="rounded-md border border-border px-3 py-1 text-sm text-danger-text disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={createConnection} className="mt-5 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Provider
              <select
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
                className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
              >
                {PROVIDERS.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Directory ID
              <input
                value={directoryId}
                onChange={(event) => setDirectoryId(event.target.value)}
                required
                maxLength={255}
                className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Display name
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={255}
                className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              Add connection
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-h4 text-foreground">SCIM tokens</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            A token is shown once, when it is created. Only its hash is stored, so it cannot be
            recovered, create a new one and revoke the old.
          </p>

          {freshToken ? (
            <div className="mt-4 rounded-compact border border-border bg-card p-3">
              <p className="text-sm text-success-text">Copy this now, it will not be shown again</p>
              <code className="mt-2 block break-all text-sm text-success-text">{freshToken}</code>
            </div>
          ) : null}

          {readFailed.tokens ? (
            <p className="mt-4 text-sm text-muted-foreground">The tokens could not be read.</p>
          ) : null}

          {tokens.length > 0 ? (
            <ul className="mt-4 flex flex-col gap-3">
              {tokens.map((token) => (
                <li
                  key={token.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                >
                  <div>
                    <p className="text-sm text-foreground">
                      {token.name}{' '}
                      <span className="text-muted-foreground">scim_{token.token_prefix}_…</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Last used {formatTimestamp(token.last_used_at)}
                      {token.revoked_at ? ', revoked' : ''}
                    </p>
                  </div>
                  {token.revoked_at ? (
                    <span className="text-sm text-muted-foreground">Revoked</span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        confirm({
                          title: 'Revoke this SCIM token?',
                          description:
                            'Any identity provider still using this token stops syncing immediately and will start failing its requests. This cannot be undone, issue a new token instead.',
                          confirmLabel: 'Revoke token',
                          onConfirm: () => revokeToken(token.id),
                        })
                      }
                      className="rounded-md border border-border px-3 py-1 text-sm text-danger-text disabled:opacity-50"
                    >
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : null}

          <form onSubmit={mintToken} className="mt-5 flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Connection
              <select
                value={tokenConnectionId}
                onChange={(event) => setTokenConnectionId(event.target.value)}
                required
                className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
              >
                <option value="">Select a connection</option>
                {connections.map((connection) => (
                  <option key={connection.id} value={connection.id}>
                    {connection.display_name ?? connection.directory_id}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Token name
              <input
                value={tokenName}
                onChange={(event) => setTokenName(event.target.value)}
                required
                maxLength={120}
                className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground"
              />
            </label>
            <button
              type="submit"
              disabled={busy || connections.length === 0}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              Create token
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-h4 text-foreground">Group role mapping</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            A provisioned user gets the strongest role among the groups they belong to. Leave a
            group unmapped and its members land as{' '}
            <strong className="text-foreground">member</strong>. A group can never grant ownership.
          </p>
          {!canManageRoles ? (
            <p className="mt-2 text-sm text-warning-text">
              Only an organization owner can change group role mapping.
            </p>
          ) : null}

          {readFailed.groups ? (
            <p className="mt-4 text-sm text-muted-foreground">The groups could not be read.</p>
          ) : groups.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              No groups have been pushed by your identity provider yet.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {groups.map((group) => (
                <li
                  key={group.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                >
                  <div>
                    <p className="text-sm text-foreground">{group.display_name}</p>
                    <p className="text-sm text-muted-foreground">
                      {plural('counts.members', group.member_count, {
                        one: '{{count}} member',
                        other: '{{count}} members',
                      })}
                    </p>
                  </div>
                  <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                    Role for {group.display_name}
                    <select
                      value={group.mapped_role ?? ''}
                      disabled={busy || !canManageRoles}
                      onChange={(event) =>
                        askGroupRole(
                          group,
                          event.target.value === '' ? null : (event.target.value as MappedRole),
                        )
                      }
                      className="rounded-md border border-input bg-background px-2 py-1 text-sm text-foreground disabled:opacity-50"
                    >
                      <option value="">No mapping (member)</option>
                      {mappableRoles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-h4 text-foreground">Recent IdP activity</h2>
          {readFailed.connections ? (
            <p className="mt-2 text-sm text-muted-foreground">The activity could not be read.</p>
          ) : events.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Nothing yet. If your IdP is configured and this stays empty, it is not reaching this
              deployment.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {events.map((event) => (
                <li key={event.id} className="text-sm text-foreground">
                  <span className="text-muted-foreground">{formatTimestamp(event.created_at)}</span>{' '}
                  {event.event_type}
                  {event.user_email ? `, ${event.user_email}` : ''}
                  {event.error ? <span className="text-danger-text">, {event.error}</span> : null}
                  {eventCleanupWarningCount(event) > 0 ? (
                    <span className="text-warning-text">, credential cleanup incomplete</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Frame>
    </div>
  );
}
