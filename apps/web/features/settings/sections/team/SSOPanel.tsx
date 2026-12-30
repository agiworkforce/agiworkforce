'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { enterpriseSsoReleased } from '@agiworkforce/types';
import { useConfirmAction } from '@agiworkforce/ui';
import { getCsrfToken } from '@/lib/client/csrf';
import { toUserMessage } from '@/lib/user-error-message';
import { shortDateTime } from '@shared/utils/format';

type ConnectionStatus =
  | 'awaiting_domain_verification'
  | 'awaiting_provider_configuration'
  | 'ready_to_activate'
  | 'active';

interface Connection {
  id: string;
  organizationId: string;
  providerType: 'saml' | 'oidc';
  domain: string;
  displayName: string | null;
  metadataUrl: string | null;
  oidcDiscoveryUrl: string | null;
  oidcClientId: string | null;
  isActive: boolean;
  status: ConnectionStatus;
  domainVerifiedAt: string | null;
  serviceProvider: { acsUrl: string | null; entityId: string | null; metadataUrl: string | null };
  domainVerification: { recordType: 'TXT'; recordName: string; recordValue: string } | null;
  domainChallengeExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const STATUS_COPY: Record<ConnectionStatus, { label: string; detail: string }> = {
  awaiting_domain_verification: {
    label: 'Domain not verified',
    detail:
      'Publish the DNS TXT record below, then verify. Sign-in is not routed to this provider until you do.',
  },
  awaiting_provider_configuration: {
    label: 'Domain verified',
    detail: 'Activate to register this connection with your identity provider.',
  },
  ready_to_activate: {
    label: 'Ready to activate',
    detail: 'The connection is registered but dormant. Activate it to start routing sign-in.',
  },
  active: {
    label: 'Active',
    detail: 'Users with an email address on this domain sign in through your identity provider.',
  },
};

/** While single sign-on is coming soon, a connection serves only the domain it verifies. */
const DOMAIN_ONLY_DETAIL: Partial<Record<ConnectionStatus, string>> = {
  awaiting_domain_verification:
    'Publish the DNS TXT record below, then verify. Your directory can then add people on this domain.',
  awaiting_provider_configuration:
    'Your directory can add people on this domain. Sign-in through your provider is coming soon.',
  ready_to_activate:
    'Your directory can add people on this domain. Sign-in through your provider is coming soon.',
};

const cardStyle = {
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-lg)',
  background: 'var(--bg-elev)',
  overflow: 'hidden',
} as const;

const controlStyle = {
  width: '100%',
  minHeight: 38,
  border: '1px solid var(--settings-border)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--bg-base)',
  color: 'var(--text-1)',
  fontSize: 13,
  padding: 'var(--space-2) var(--space-3)',
} as const;

const buttonStyle = {
  minHeight: 34,
  border: 0,
  borderRadius: 'var(--radius-md)',
  background: 'var(--chat-text-primary)',
  color: 'var(--chat-bg)',
  fontSize: 13,
  fontWeight: 600,
  padding: 'var(--space-2) var(--space-3)',
  cursor: 'pointer',
} as const;

const secondaryButtonStyle = {
  ...buttonStyle,
  background: 'transparent',
  border: '1px solid var(--settings-border)',
  color: 'var(--text-2)',
} as const;

const monoStyle = {
  fontFamily: 'var(--mono, ui-monospace, monospace)',
  fontSize: 12,
  wordBreak: 'break-all',
  color: 'var(--text-1)',
} as const;

interface SsoRequestError {
  message: string;
  field: string | null;
}

const FIELD_ELEMENT_IDS: Readonly<Record<string, string>> = {
  domain: 'sso-domain',
  metadata_url: 'sso-metadata-url',
  oidc_discovery_url: 'sso-discovery-url',
  oidc_client_id: 'sso-client-id',
};

function ssoErrorMessage(
  raw: string,
  field: string | null,
  status: number,
  fallback: string,
): string {
  if (field === 'domain' || /public mailbox provider/i.test(raw)) {
    return /public mailbox provider/i.test(raw)
      ? 'Use a company domain your organization controls. Public email domains cannot be claimed.'
      : 'Enter a company domain, such as example.com.';
  }
  if (field === 'metadata_url') return 'Use an HTTPS metadata URL from your identity provider.';
  if (field === 'oidc_discovery_url') {
    return 'Use the HTTPS discovery URL from your identity provider.';
  }
  if (field === 'oidc_client_id') return 'Enter the client ID from your identity provider.';
  return toUserMessage(Object.assign(new Error(raw), { status }), fallback);
}

async function readError(response: Response, fallback: string): Promise<SsoRequestError> {
  try {
    const body = (await response.json()) as {
      error?: string;
      field?: string;
      details?: Record<string, unknown>;
    };
    const raw = typeof body.error === 'string' && body.error.length > 0 ? body.error : fallback;
    const field =
      typeof body.field === 'string'
        ? body.field
        : (Object.keys(body.details ?? {}).find((key) => key in FIELD_ELEMENT_IDS) ?? null);
    return { message: ssoErrorMessage(raw, field, response.status, fallback), field };
  } catch {
    return {
      message: toUserMessage(
        Object.assign(new Error(fallback), { status: response.status }),
        fallback,
      ),
      field: null,
    };
  }
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'grid', gap: 'var(--space-1)', marginTop: 'var(--space-2)' }}>
      <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{label}</span>
      <code style={monoStyle}>{value}</code>
    </div>
  );
}

export function SSOPanel({
  organizationId,
  isOwner,
  released = enterpriseSsoReleased(),
}: {
  organizationId: string;
  isOwner: boolean;
  released?: boolean;
}) {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [connections, setConnections] = useState<Connection[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [domain, setDomain] = useState('');
  const [providerType, setProviderType] = useState<'saml' | 'oidc'>('saml');
  const [displayName, setDisplayName] = useState('');
  const [metadataUrl, setMetadataUrl] = useState('');
  const [discoveryUrl, setDiscoveryUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [activationSecrets, setActivationSecrets] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/sso?orgId=${encodeURIComponent(organizationId)}`, {
        credentials: 'same-origin',
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setConnections(null);
          setUnavailable(false);
          return;
        }
        setUnavailable(true);
        return;
      }
      const body = (await response.json()) as { connections: Connection[] };
      setConnections(body.connections);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }, [organizationId]);

  useEffect(() => {
    void load();
  }, [load]);

  const mutate = useCallback(
    async (url: string, method: string, body?: unknown, fallback = 'Request failed') => {
      setBusy(true);
      setError(null);
      setErrorField(null);
      try {
        const csrfToken = await getCsrfToken();
        const response = await fetch(url, {
          method,
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (!response.ok) {
          const failure = await readError(response, fallback);
          setError(failure.message);
          setErrorField(failure.field);
          const elementId = failure.field ? FIELD_ELEMENT_IDS[failure.field] : undefined;
          if (elementId) requestAnimationFrame(() => document.getElementById(elementId)?.focus());
          return false;
        }
        await load();
        return true;
      } catch {
        setError(fallback);
        setErrorField(null);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  if (connections === null) {
    if (!unavailable) {
      return null;
    }

    return (
      <section style={cardStyle} aria-labelledby="sso-panel-heading">
        <div
          style={{
            padding: 'var(--space-4) var(--space-5)',
            borderBottom: '1px solid var(--settings-border)',
          }}
        >
          <div
            id="sso-panel-heading"
            style={{ color: 'var(--text-2)', fontSize: 13, fontWeight: 600 }}
          >
            Single sign-on (SAML / OIDC)
          </div>
        </div>
        <div
          style={{
            padding: 'var(--space-5)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-3)',
          }}
        >
          <p role="alert" style={{ margin: 0, color: 'var(--text-3)', fontSize: 13 }}>
            Single sign-on settings could not be loaded. This is a problem reaching the server, not
            a change to your plan, any existing connections keep working.
          </p>
          <button type="button" onClick={() => void load()} style={{ alignSelf: 'flex-start' }}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const payload: Record<string, unknown> = {
      organization_id: organizationId,
      provider_type: providerType,
      domain: domain.trim(),
    };
    if (displayName.trim()) payload['display_name'] = displayName.trim();
    if (providerType === 'saml') {
      payload['metadata_url'] = metadataUrl.trim();
    } else {
      payload['oidc_discovery_url'] = discoveryUrl.trim();
      payload['oidc_client_id'] = clientId.trim();
    }

    const ok = await mutate(
      '/api/admin/sso',
      'POST',
      payload,
      'Could not create the SSO connection.',
    );
    if (ok) {
      setDomain('');
      setDisplayName('');
      setMetadataUrl('');
      setDiscoveryUrl('');
      setClientId('');
    }
  }

  return (
    <>
      {confirmDialog}
      <section style={cardStyle} aria-labelledby="sso-panel-heading">
        <div
          style={{
            padding: 'var(--space-4) var(--space-5)',
            borderBottom: '1px solid var(--settings-border)',
          }}
        >
          <div
            id="sso-panel-heading"
            style={{ color: 'var(--text-2)', fontSize: 13, fontWeight: 600 }}
          >
            Single sign-on (SAML / OIDC)
          </div>
          <div
            style={{
              color: 'var(--text-3)',
              fontSize: 12,
              lineHeight: 1.5,
              marginTop: 'var(--space-1)',
            }}
          >
            {released
              ? "Send your domain's sign-in to a SAML or OIDC provider, after proving it by DNS."
              : 'Verify your domain by DNS so that your directory can add people on it. Sign-in through your provider is coming soon.'}
          </div>
        </div>

        <div
          style={{
            padding: 'var(--space-5)',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-4)',
          }}
        >
          {error && errorField === null ? (
            <p
              role="alert"
              style={{
                margin: 0,
                color: 'var(--settings-destructive-text)',
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              {error}
            </p>
          ) : null}

          {connections.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-3)', fontSize: 13 }}>
              No SSO connections yet.
            </p>
          ) : null}

          {connections.map((connection) => {
            const copy = STATUS_COPY[connection.status];
            const canToggle = released || connection.isActive;
            const needsActivationSecret =
              released && connection.providerType === 'oidc' && !connection.isActive;
            const activationSecret = activationSecrets[connection.id] ?? '';
            return (
              <article
                key={connection.id}
                style={{
                  border: '1px solid var(--settings-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: 'var(--space-4)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 'var(--space-2)',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ color: 'var(--text-1)', fontSize: 14, fontWeight: 600 }}>
                      {connection.displayName ?? connection.domain}
                    </div>
                    <div style={{ color: 'var(--text-3)', fontSize: 12 }}>
                      {connection.providerType.toUpperCase()}, {connection.domain}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{copy.label}</span>
                </div>

                <p
                  style={{
                    margin: 'var(--space-2) 0 0',
                    color: 'var(--text-3)',
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  {(released ? undefined : DOMAIN_ONLY_DETAIL[connection.status]) ?? copy.detail}
                </p>

                {connection.domainVerification ? (
                  <div style={{ marginTop: 'var(--space-3)' }}>
                    <CopyRow label="Record type" value={connection.domainVerification.recordType} />
                    <CopyRow label="Record name" value={connection.domainVerification.recordName} />
                    <CopyRow
                      label="Record value"
                      value={connection.domainVerification.recordValue}
                    />
                    {connection.domainChallengeExpiresAt ? (
                      <p
                        style={{
                          margin: 'var(--space-2) 0 0',
                          color: 'var(--text-3)',
                          fontSize: 12,
                        }}
                      >
                        This challenge expires{' '}
                        {shortDateTime(new Date(connection.domainChallengeExpiresAt))}. Reissue it
                        to get a fresh record.
                      </p>
                    ) : null}
                  </div>
                ) : !connection.domainVerifiedAt ? (
                  <p
                    role="status"
                    style={{ margin: 'var(--space-3) 0 0', color: 'var(--text-3)', fontSize: 12 }}
                  >
                    The domain verification challenge has expired. Reissue it to get a new DNS TXT
                    record, publish that record, then verify.
                  </p>
                ) : null}

                {connection.serviceProvider.acsUrl ? (
                  <div style={{ marginTop: 'var(--space-3)' }}>
                    <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                      Paste these into your identity provider:
                    </div>
                    <CopyRow label="ACS URL" value={connection.serviceProvider.acsUrl} />
                    {connection.serviceProvider.entityId ? (
                      <CopyRow label="SP entity ID" value={connection.serviceProvider.entityId} />
                    ) : null}
                    {connection.serviceProvider.metadataUrl ? (
                      <CopyRow
                        label="SP metadata URL"
                        value={connection.serviceProvider.metadataUrl}
                      />
                    ) : null}
                  </div>
                ) : null}

                {isOwner ? (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 'var(--space-2)',
                      marginTop: 'var(--space-3)',
                    }}
                  >
                    {!connection.domainVerifiedAt ? (
                      <>
                        <button
                          type="button"
                          disabled={busy || !connection.domainVerification}
                          style={buttonStyle}
                          onClick={() =>
                            void mutate(
                              '/api/admin/sso/verify-domain',
                              'POST',
                              { connectionId: connection.id },
                              'Domain verification failed.',
                            )
                          }
                        >
                          Verify domain
                        </button>
                        {/* Challenges expire, so the reissue endpoint has to be
                          reachable from here, otherwise a lapsed challenge is
                          a dead end for everyone who does not call the API by
                          hand. */}
                        <button
                          type="button"
                          disabled={busy}
                          style={secondaryButtonStyle}
                          onClick={() =>
                            confirm({
                              title: 'Reissue this domain challenge?',
                              description:
                                'The current DNS TXT value will stop working immediately. You must replace it with the new value in DNS before this domain can be verified.',
                              confirmLabel: 'Reissue challenge',
                              destructive: false,
                              onConfirm: () =>
                                mutate(
                                  '/api/admin/sso/verify-domain',
                                  'PUT',
                                  { connectionId: connection.id },
                                  'Could not reissue the domain challenge.',
                                ),
                            })
                          }
                        >
                          Reissue challenge
                        </button>
                      </>
                    ) : canToggle ? (
                      <>
                        {needsActivationSecret ? (
                          <label
                            style={{
                              display: 'grid',
                              gap: 'var(--space-1)',
                              flexBasis: '100%',
                              fontSize: 12,
                              color: 'var(--text-3)',
                            }}
                          >
                            OIDC client secret
                            <input
                              type="password"
                              autoComplete="off"
                              aria-label="OIDC client secret"
                              value={activationSecret}
                              onChange={(event) =>
                                setActivationSecrets((current) => ({
                                  ...current,
                                  [connection.id]: event.target.value,
                                }))
                              }
                              style={controlStyle}
                            />
                          </label>
                        ) : null}
                        <button
                          type="button"
                          disabled={busy || (needsActivationSecret && !activationSecret.trim())}
                          style={buttonStyle}
                          onClick={() =>
                            void mutate(
                              `/api/admin/sso/${connection.id}`,
                              'PATCH',
                              needsActivationSecret
                                ? { is_active: true, oidc_client_secret: activationSecret.trim() }
                                : { is_active: !connection.isActive },
                              connection.isActive
                                ? 'Could not deactivate the connection.'
                                : 'Could not activate the connection.',
                            ).then((ok) => {
                              if (ok && needsActivationSecret) {
                                setActivationSecrets((current) => ({
                                  ...current,
                                  [connection.id]: '',
                                }));
                              }
                            })
                          }
                        >
                          {connection.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      style={secondaryButtonStyle}
                      onClick={() =>
                        confirm({
                          title: 'Remove this SSO connection?',
                          description: connection.isActive
                            ? 'Members who sign in through this connection lose access immediately. The connection and its configuration are deleted permanently, this cannot be undone.'
                            : 'Your directory can no longer add people on this domain until you verify it again. The connection and its configuration are deleted permanently, this cannot be undone.',
                          confirmLabel: 'Remove connection',
                          onConfirm: () =>
                            mutate(
                              `/api/admin/sso?id=${encodeURIComponent(connection.id)}&hard=true`,
                              'DELETE',
                              undefined,
                              'Could not remove the connection.',
                            ),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}

          {isOwner ? (
            <form
              onSubmit={handleCreate}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
            >
              <label
                style={{
                  display: 'grid',
                  gap: 'var(--space-1)',
                  fontSize: 12,
                  color: 'var(--text-3)',
                }}
              >
                Email domain
                <input
                  id="sso-domain"
                  aria-label="Email domain"
                  aria-invalid={errorField === 'domain'}
                  aria-describedby={errorField === 'domain' ? 'sso-domain-error' : undefined}
                  value={domain}
                  onChange={(event) => setDomain(event.target.value)}
                  placeholder="example.com"
                  required
                  style={controlStyle}
                />
                {errorField === 'domain' ? (
                  <span id="sso-domain-error" role="alert">
                    {error}
                  </span>
                ) : null}
              </label>

              <label
                style={{
                  display: 'grid',
                  gap: 'var(--space-1)',
                  fontSize: 12,
                  color: 'var(--text-3)',
                }}
              >
                Protocol
                <select
                  aria-label="Protocol"
                  value={providerType}
                  onChange={(event) => setProviderType(event.target.value as 'saml' | 'oidc')}
                  style={controlStyle}
                >
                  <option value="saml">SAML 2.0</option>
                  <option value="oidc">OIDC</option>
                </select>
              </label>

              <label
                style={{
                  display: 'grid',
                  gap: 'var(--space-1)',
                  fontSize: 12,
                  color: 'var(--text-3)',
                }}
              >
                Display name
                <input
                  aria-label="Display name"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="Okta"
                  style={controlStyle}
                />
              </label>

              {providerType === 'saml' ? (
                <label
                  style={{
                    display: 'grid',
                    gap: 'var(--space-1)',
                    fontSize: 12,
                    color: 'var(--text-3)',
                  }}
                >
                  IdP metadata URL
                  <input
                    id="sso-metadata-url"
                    aria-label="IdP metadata URL"
                    aria-invalid={errorField === 'metadata_url'}
                    aria-describedby={
                      errorField === 'metadata_url' ? 'sso-metadata-url-error' : undefined
                    }
                    value={metadataUrl}
                    onChange={(event) => setMetadataUrl(event.target.value)}
                    placeholder="https://example.okta.com/app/.../sso/saml/metadata"
                    required
                    style={controlStyle}
                  />
                  {errorField === 'metadata_url' ? (
                    <span id="sso-metadata-url-error" role="alert">
                      {error}
                    </span>
                  ) : null}
                </label>
              ) : (
                <>
                  <label
                    style={{
                      display: 'grid',
                      gap: 'var(--space-1)',
                      fontSize: 12,
                      color: 'var(--text-3)',
                    }}
                  >
                    OIDC discovery URL
                    <input
                      id="sso-discovery-url"
                      aria-label="OIDC discovery URL"
                      aria-invalid={errorField === 'oidc_discovery_url'}
                      aria-describedby={
                        errorField === 'oidc_discovery_url' ? 'sso-discovery-url-error' : undefined
                      }
                      value={discoveryUrl}
                      onChange={(event) => setDiscoveryUrl(event.target.value)}
                      placeholder="https://idp.example.com/.well-known/openid-configuration"
                      required
                      style={controlStyle}
                    />
                    {errorField === 'oidc_discovery_url' ? (
                      <span id="sso-discovery-url-error" role="alert">
                        {error}
                      </span>
                    ) : null}
                  </label>
                  <label
                    style={{
                      display: 'grid',
                      gap: 'var(--space-1)',
                      fontSize: 12,
                      color: 'var(--text-3)',
                    }}
                  >
                    OIDC client ID
                    <input
                      id="sso-client-id"
                      aria-label="OIDC client ID"
                      aria-invalid={errorField === 'oidc_client_id'}
                      aria-describedby={
                        errorField === 'oidc_client_id' ? 'sso-client-id-error' : undefined
                      }
                      value={clientId}
                      onChange={(event) => setClientId(event.target.value)}
                      required
                      style={controlStyle}
                    />
                    {errorField === 'oidc_client_id' ? (
                      <span id="sso-client-id-error" role="alert">
                        {error}
                      </span>
                    ) : null}
                  </label>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-3)', lineHeight: 1.5 }}>
                    Asked for on activation, passed to the provider and never stored here.
                  </p>
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                style={{ ...buttonStyle, alignSelf: 'flex-start' }}
              >
                Add connection
              </button>
            </form>
          ) : null}
        </div>
      </section>
    </>
  );
}
