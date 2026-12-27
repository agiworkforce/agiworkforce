import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ErrorEvent } from '@sentry/nextjs';

import { PATH_TOKEN_ROUTES, redactPathTokens } from '@/lib/observability/redact';

import type { SpanJSON, TransactionEvent } from '../sentry-shared';
import {
  commonInitOptions,
  confirmTelemetryConsent,
  hasPendingTelemetryOptOut,
  requestTelemetryOptOut,
  hasTelemetryConsent,
  isSentryConfigured,
  readDocumentTelemetryConsent,
  redactDeep,
  scrubBreadcrumb,
  scrubEvent,
  scrubSpan,
  scrubTransactionEvent,
  setTelemetryConsentCache,
  shouldInitializeSentry,
  TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE,
  TELEMETRY_CONSENT_STORAGE_KEY,
} from '../sentry-shared';

type Obj = Record<string, unknown>;

afterEach(() => {
  vi.restoreAllMocks();
  setTelemetryConsentCache(false);
  window.localStorage.clear();
});

const REQUEST_ERROR_OAUTH_CODE = 'oauth_code_req_err_001';

// Shaped like what @sentry/nextjs onRequestError -> captureRequestError produces:
// the nextjs context carries the raw request target, query string included.
function captureRequestErrorEvent(): ErrorEvent {
  return {
    transaction: 'GET /api/github/oauth/callback',
    exception: {
      values: [
        {
          type: 'Error',
          value: 'lookup failed',
          mechanism: { type: 'auto.function.nextjs.on_request_error', handled: false },
        },
      ],
    },
    request: { method: 'GET', headers: { 'user-agent': 'ua' } },
    contexts: {
      nextjs: {
        request_path: `/api/github/oauth/callback?state=s1&code=${REQUEST_ERROR_OAUTH_CODE}`,
        router_kind: 'App Router',
        router_path: '/api/github/oauth/callback',
        route_type: 'route',
      },
    },
  } as unknown as ErrorEvent;
}

describe('sentry-shared PII scrub', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('redacts sensitive-named keys at any depth, keeping benign data', () => {
    const out = redactDeep({
      apiKey: 'sk-123',
      nested: { authorization: 'Bearer x', prompt: 'secret prompt', safe: 'ok' },
      arr: [{ password: 'pw' }],
    }) as Obj;
    const nested = out['nested'] as Obj;
    const arr = out['arr'] as Obj[];
    expect(out['apiKey']).toBe('[redacted]');
    expect(nested['authorization']).toBe('[redacted]');
    expect(nested['prompt']).toBe('[redacted]');
    expect(nested['safe']).toBe('ok');
    expect(arr[0]?.['password']).toBe('[redacted]');
  });

  it('strips request body, cookies, query, and all headers from the event', () => {
    const event = {
      request: {
        cookies: { sid: 'abc' },
        data: { messages: [{ content: 'private chat' }] },
        query_string: 'token=jwt',
        headers: { authorization: 'Bearer x', 'user-agent': 'ua' },
      },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { request: Obj };
    expect(out.request['cookies']).toBeUndefined();
    expect(out.request['data']).toBeUndefined();
    expect(out.request['query_string']).toBeUndefined();
    expect(out.request['headers']).toEqual({});
  });

  it('drops the query string and fragment from request.url, keeping the path', () => {
    const event = {
      request: {
        method: 'GET',
        url: 'https://app.example.com/api/github/oauth/callback?state=s1&code=oauth_code_abc123',
      },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { request: Obj };
    expect(out.request['url']).toBe('https://app.example.com/api/github/oauth/callback');
    expect(out.request['url']).not.toContain('oauth_code_abc123');
    expect(out.request['url']).not.toContain('code=');
  });

  it('drops a fragment-carried token from request.url and the transaction name', () => {
    const event = {
      transaction: 'GET /auth/verify?token=magic_link_token_xyz',
      request: { url: '/auth/verify#access_token=implicit_token_xyz' },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { transaction: string; request: Obj };
    expect(out.request['url']).toBe('/auth/verify');
    expect(out.transaction).toBe('GET /auth/verify');
    expect(out.transaction).not.toContain('magic_link_token_xyz');
  });

  it('leaves a query-free url and transaction untouched', () => {
    const event = {
      transaction: 'GET /api/projects',
      request: { url: 'https://app.example.com/api/projects' },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { transaction: string; request: Obj };
    expect(out.request['url']).toBe('https://app.example.com/api/projects');
    expect(out.transaction).toBe('GET /api/projects');
  });

  it('drops the query string from the exception mechanism url', () => {
    const event = {
      exception: {
        values: [
          {
            type: 'Error',
            value: 'fetch failed',
            mechanism: {
              type: 'http',
              handled: true,
              data: { url: 'https://app.example.com/callback?code=oauth_code_def456' },
            },
          },
        ],
      },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as ErrorEvent;
    expect(out.exception?.values?.[0]?.mechanism?.data?.['url']).toBe(
      'https://app.example.com/callback',
    );
  });

  it('keeps only a stable user id once telemetry is consented (drops email, username, ip)', () => {
    setTelemetryConsentCache(true);
    const event = {
      user: { id: 'u1', email: 'a@b.com', username: 'bob', ip_address: '1.2.3.4' },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { user?: Obj };
    expect(out.user).toEqual({ id: 'u1' });
  });

  it('drops the user object entirely when telemetry consent is absent', () => {
    window.localStorage.clear();
    const event = {
      user: { id: 'u1', email: 'a@b.com', ip_address: '1.2.3.4' },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { user?: Obj };
    expect(out.user).toBeUndefined();
    expect('user' in (out as object)).toBe(false);
  });

  it('drops the user id on the server/edge runtime, where no consent signal is readable', () => {
    setTelemetryConsentCache(true);
    const storage = window.localStorage;
    vi.stubGlobal('window', undefined);
    try {
      const event = { user: { id: 'u1' } } as unknown as ErrorEvent;
      const out = scrubEvent(event) as unknown as { user?: Obj };
      expect(out.user).toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
      expect(storage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    }
  });

  it('redacts sensitive extra/contexts but keeps benign fields', () => {
    const event = {
      extra: { prompt: 'p', requestId: 'r1' },
      contexts: { custom: { secret: 's', count: 3 } },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { extra: Obj; contexts: { custom: Obj } };
    expect(out.extra['prompt']).toBe('[redacted]');
    expect(out.extra['requestId']).toBe('r1');
    expect(out.contexts.custom['secret']).toBe('[redacted]');
    expect(out.contexts.custom['count']).toBe(3);
  });

  it('drops the query string from the nextjs context request_path (captureRequestError shape)', () => {
    const event = captureRequestErrorEvent();
    const out = scrubEvent(event) as unknown as { contexts: { nextjs: Obj } };
    expect(out.contexts.nextjs['request_path']).toBe('/api/github/oauth/callback');
    expect(out.contexts.nextjs['router_path']).toBe('/api/github/oauth/callback');
    expect(out.contexts.nextjs['router_kind']).toBe('App Router');
    expect(out.contexts.nextjs['route_type']).toBe('route');
    expect(JSON.stringify(out)).not.toContain(REQUEST_ERROR_OAUTH_CODE);
  });

  it('drops the query string from url-like context strings at any depth', () => {
    const event = {
      contexts: {
        app: {
          app_start_url: 'https://app.example.com/auth/verify?token=nested_ctx_token_001',
          nested: { location: '/invite#invite=nested_ctx_token_002' },
          app_name: 'agiworkforce',
        },
      },
    } as unknown as ErrorEvent;
    const out = scrubEvent(event) as unknown as { contexts: { app: Obj } };
    const nested = out.contexts.app['nested'] as Obj;
    expect(out.contexts.app['app_start_url']).toBe('https://app.example.com/auth/verify');
    expect(nested['location']).toBe('/invite');
    expect(out.contexts.app['app_name']).toBe('agiworkforce');
    expect(JSON.stringify(out)).not.toContain('nested_ctx_token_001');
    expect(JSON.stringify(out)).not.toContain('nested_ctx_token_002');
  });

  it('masks credentials and emails inside the exception message and stack frames', () => {
    const event = {
      exception: {
        values: [
          {
            type: 'Error',
            value: 'upstream rejected sk_test_FAKEFAKEFAKE0000 for person@example.com',
            mechanism: { type: 'generic', handled: false, data: { url: 'Bearer notarealtoken1' } },
            stacktrace: {
              frames: [
                {
                  filename: '/srv/app/handler.ts?key=AIzaFAKEFAKEFAKEFAKEFAKE0',
                  function: 'callUpstream',
                  context_line: "const key = 'sk_live_EXAMPLEEXAMPLE0001';",
                  pre_context: ['// person@example.com owns this'],
                  vars: { apiKey: 'sk_live_EXAMPLEEXAMPLE0002', retries: 2 },
                },
              ],
            },
          },
        ],
      },
    } as unknown as ErrorEvent;

    const out = scrubEvent(event) as unknown as ErrorEvent;
    const value = out.exception?.values?.[0];
    const frame = value?.stacktrace?.frames?.[0];

    expect(value?.value).toBe('upstream rejected [redacted] for [redacted]');
    expect(value?.value).not.toContain('FAKEFAKEFAKE0000');
    expect(value?.value).not.toContain('person@example.com');
    expect(value?.mechanism?.data?.['url']).toBe('[redacted]');
    expect(frame?.filename).toBe('/srv/app/handler.ts?key=[redacted]');
    expect(frame?.function).toBe('callUpstream');
    expect(frame?.context_line).toBe("const key = '[redacted]';");
    expect(frame?.pre_context?.[0]).toBe('// [redacted] owns this');
    expect(frame?.vars?.['apiKey']).toBe('[redacted]');
    expect(frame?.vars?.['retries']).toBe(2);
  });

  it('masks the top-level message, logentry, and breadcrumb messages', () => {
    const event = {
      message: 'login failed for person@example.com',
      logentry: {
        message: 'token sk_test_FAKEFAKEFAKE0003 expired',
        params: ['person@example.com'],
      },
      breadcrumbs: [{ message: 'GET /x with Bearer notarealtoken2', data: { note: 'ok' } }],
    } as unknown as ErrorEvent;

    const out = scrubEvent(event) as unknown as ErrorEvent;

    expect(out.message).toBe('login failed for [redacted]');
    expect(out.logentry?.message).toBe('token [redacted] expired');
    expect(out.logentry?.params?.[0]).toBe('[redacted]');
    expect(out.breadcrumbs?.[0]?.message).toBe('GET /x with [redacted]');
    expect(out.breadcrumbs?.[0]?.data?.['note']).toBe('ok');
  });

  it('drops the whole query string from a breadcrumb url, secret-shaped or not', () => {
    const out = scrubBreadcrumb({
      message: 'fetch',
      data: {
        url: 'https://api.example.com/v1/exchange?k=AIzaFAKEFAKEFAKEFAKEFAKE1&code=oauth_code_ghi789',
        status_code: 500,
      },
    });
    expect(out?.data?.['url']).toBe('https://api.example.com/v1/exchange');
    expect(out?.data?.['url']).not.toContain('oauth_code_ghi789');
    expect(out?.data?.['status_code']).toBe(500);
  });

  it('drops the query string from navigation breadcrumb from/to, not just url', () => {
    const out = scrubBreadcrumb({
      category: 'navigation',
      data: {
        from: '/auth/verify?token=magic_link_from_001',
        to: '/dashboard?invite=invite_token_002#section',
      },
    });
    expect(out?.data?.['from']).toBe('/auth/verify');
    expect(out?.data?.['to']).toBe('/dashboard');
    expect(JSON.stringify(out)).not.toContain('magic_link_from_001');
    expect(JSON.stringify(out)).not.toContain('invite_token_002');
  });

  it('is default-disabled outside production (no DSN / not production)', () => {
    expect(isSentryConfigured()).toBe(false);
  });
});

const TRANSACTION_OAUTH_CODE = 'oauth_code_trx_001';

function sampledOAuthTransaction(): TransactionEvent {
  const url = `https://app.example.com/api/github/oauth/callback?state=s1&code=${TRANSACTION_OAUTH_CODE}`;
  return {
    type: 'transaction',
    transaction: `GET /api/github/oauth/callback?code=${TRANSACTION_OAUTH_CODE}`,
    request: {
      method: 'GET',
      url,
      query_string: `state=s1&code=${TRANSACTION_OAUTH_CODE}`,
      cookies: { __session: 'sess_abc' },
      headers: { cookie: '__session=sess_abc', 'user-agent': 'ua' },
      data: { code: TRANSACTION_OAUTH_CODE },
    },
    contexts: {
      trace: {
        trace_id: 'trace1',
        span_id: 'span1',
        data: {
          'url.full': url,
          'url.query': `?state=s1&code=${TRANSACTION_OAUTH_CODE}`,
          'http.request.method': 'GET',
          'http.request.header.cookie.__session': 'sess_abc',
          'http.request.body.data': `{"code":"${TRANSACTION_OAUTH_CODE}"}`,
          'http.response.status_code': 500,
        },
      },
    },
    spans: [
      {
        span_id: 'span2',
        trace_id: 'trace1',
        start_timestamp: 0,
        description: `GET https://github.com/login/oauth/access_token?code=${TRANSACTION_OAUTH_CODE}`,
        data: { 'url.full': `https://github.com/x?code=${TRANSACTION_OAUTH_CODE}` },
      },
    ],
  } as unknown as TransactionEvent;
}

describe('sentry-shared transaction and span scrub', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('registers a scrubber for transaction events and spans, not only errors', () => {
    const options = commonInitOptions();
    expect(options.beforeSend).toBe(scrubEvent);
    expect(options.beforeSendTransaction).toBe(scrubTransactionEvent);
    expect(options.beforeSendSpan).toBe(scrubSpan);
  });

  it('never lets an oauth code out on the sampled transaction path', () => {
    const out = scrubTransactionEvent(sampledOAuthTransaction()) as TransactionEvent;
    expect(JSON.stringify(out)).not.toContain(TRANSACTION_OAUTH_CODE);
  });

  it('strips request url, query, cookies, body and headers from a transaction event', () => {
    const out = scrubTransactionEvent(sampledOAuthTransaction()) as unknown as { request: Obj };
    expect(out.request['url']).toBe('https://app.example.com/api/github/oauth/callback');
    expect(out.request['query_string']).toBeUndefined();
    expect(out.request['cookies']).toBeUndefined();
    expect(out.request['data']).toBeUndefined();
    expect(out.request['headers']).toEqual({});
  });

  it('drops the query from the transaction name and from root-span request attributes', () => {
    const out = scrubTransactionEvent(sampledOAuthTransaction()) as TransactionEvent;
    const trace = out.contexts?.['trace']?.['data'] as Obj;
    expect(out.transaction).toBe('GET /api/github/oauth/callback');
    expect(trace['url.full']).toBe('https://app.example.com/api/github/oauth/callback');
    expect(trace['url.query']).toBe('[redacted]');
    expect(trace['http.request.header.cookie.__session']).toBe('[redacted]');
    expect(trace['http.request.body.data']).toBe('[redacted]');
    expect(trace['http.request.method']).toBe('GET');
    expect(trace['http.response.status_code']).toBe(500);
  });

  it('drops the query from child span descriptions and attributes', () => {
    const out = scrubTransactionEvent(sampledOAuthTransaction()) as TransactionEvent;
    const span = out.spans?.[0] as unknown as { description: string; data: Obj };
    expect(span.description).toBe('GET https://github.com/login/oauth/access_token');
    expect(span.data['url.full']).toBe('https://github.com/x');
  });

  it('scrubs a standalone span the same way, keeping non-url attributes', () => {
    const span = scrubSpan({
      span_id: 'span3',
      trace_id: 'trace2',
      start_timestamp: 0,
      description: 'GET /api/connectors/oauth/callback?code=oauth_code_span_002',
      data: {
        'url.full':
          'https://app.example.com/api/connectors/oauth/callback?code=oauth_code_span_002',
        'url.path': '/api/connectors/oauth/callback',
        'url.query': '?code=oauth_code_span_002',
        'http.request.header.authorization': 'Bearer notarealtoken3',
        'http.response.status_code': 302,
        'sentry.op': 'http.server',
      },
    } as unknown as SpanJSON);
    expect(span.description).toBe('GET /api/connectors/oauth/callback');
    expect(span.data['url.full']).toBe('https://app.example.com/api/connectors/oauth/callback');
    expect(span.data['url.query']).toBe('[redacted]');
    expect(span.data['http.request.header.authorization']).toBe('[redacted]');
    expect(span.data['http.response.status_code']).toBe(302);
    expect(span.data['sentry.op']).toBe('http.server');
    expect(JSON.stringify(span)).not.toContain('oauth_code_span_002');
  });

  it('keeps the placeholders of a parameterised db statement', () => {
    const span = scrubSpan({
      span_id: 'span4',
      trace_id: 'trace3',
      start_timestamp: 0,
      op: 'db',
      description: 'SELECT * FROM projects WHERE owner_id = ? AND slug = ?',
      data: { 'db.system': 'postgresql' },
    } as unknown as SpanJSON);
    expect(span.description).toBe('SELECT * FROM projects WHERE owner_id = ? AND slug = ?');
  });

  it('drops the query string from the nextjs context on the transaction path too', () => {
    const event = {
      ...captureRequestErrorEvent(),
      type: 'transaction',
    } as unknown as TransactionEvent;
    const out = scrubTransactionEvent(event) as unknown as { contexts: { nextjs: Obj } };
    expect(out.contexts.nextjs['request_path']).toBe('/api/github/oauth/callback');
    expect(JSON.stringify(out)).not.toContain(REQUEST_ERROR_OAUTH_CODE);
  });

  it('drops the user from a transaction event without telemetry consent', () => {
    const event = {
      type: 'transaction',
      transaction: 'GET /api/projects',
      user: { id: 'u1', email: 'a@b.com', ip_address: '1.2.3.4' },
    } as unknown as TransactionEvent;
    const out = scrubTransactionEvent(event) as unknown as { user?: Obj };
    expect(out.user).toBeUndefined();
  });
});

describe('an event names the build and the deployment it came from', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('tags the release with the commit the build was made from', () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123def');
    expect(commonInitOptions().release).toBe('abc123def');
  });

  it('prefers the browser-visible commit, the only one inlined into the client bundle', () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'server-only');
    vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', 'in-the-bundle');
    expect(commonInitOptions().release).toBe('in-the-bundle');
  });

  it('lets an explicit release override a git build', () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123def');
    vi.stubEnv('SENTRY_RELEASE', 'v2.1.0');
    expect(commonInitOptions().release).toBe('v2.1.0');
  });

  it('sends no release rather than a made-up one when nothing identifies the build', () => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_RELEASE', '');
    vi.stubEnv('SENTRY_RELEASE', '');
    vi.stubEnv('NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA', '');
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '');
    expect('release' in commonInitOptions()).toBe(false);
  });

  it('files a preview error under preview, not production', () => {
    // Preview builds run with NODE_ENV=production, so NODE_ENV alone filed every
    // preview error under production and made the production rate unreadable.
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(commonInitOptions().environment).toBe('preview');
  });

  it('falls back to NODE_ENV off Vercel', () => {
    vi.stubEnv('VERCEL_ENV', '');
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', '');
    vi.stubEnv('NODE_ENV', 'development');
    expect(commonInitOptions().environment).toBe('development');
  });
});

describe('commonInitOptions tenant tag hook', () => {
  it('leaves the scrubbers untouched with no hook, preserving referential identity', () => {
    const options = commonInitOptions();
    expect(options.beforeSend).toBe(scrubEvent);
    expect(options.beforeSendTransaction).toBe(scrubTransactionEvent);
  });

  it('runs the hook on the already-scrubbed error event and keeps the scrub result', () => {
    const seen: unknown[] = [];
    const options = commonInitOptions({
      tenantTagHook: (event) => {
        seen.push(event);
        event.tags = { ...event.tags, organization_id: 'org_1' };
      },
    });

    const event = { message: 'boom' } as unknown as ErrorEvent;
    const out = options.beforeSend(event, {}) as unknown as { tags?: Obj };

    expect(seen).toHaveLength(1);
    expect(out?.tags?.['organization_id']).toBe('org_1');
  });

  it('runs the hook on the scrubbed transaction event', () => {
    const options = commonInitOptions({
      tenantTagHook: (event) => {
        event.tags = { ...event.tags, organization_id: 'org_2' };
      },
    });

    const event = { type: 'transaction', transaction: 'GET /x' } as unknown as TransactionEvent;
    const out = options.beforeSendTransaction(event, {}) as unknown as { tags?: Obj };

    expect(out?.tags?.['organization_id']).toBe('org_2');
  });
});

describe('telemetry consent cache (client-side Sentry gate)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to false (no telemetry) when nothing has been cached yet', () => {
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBeNull();
    expect(hasTelemetryConsent()).toBe(false);
  });

  it('reflects true only after an explicit opt-in is cached', () => {
    setTelemetryConsentCache(true);
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    expect(hasTelemetryConsent()).toBe(true);
  });

  it('reverts to false once opt-out is cached again', () => {
    setTelemetryConsentCache(true);
    expect(hasTelemetryConsent()).toBe(true);
    setTelemetryConsentCache(false);
    expect(hasTelemetryConsent()).toBe(false);
  });

  it('treats a corrupted/unexpected stored value as no consent', () => {
    window.localStorage.setItem(TELEMETRY_CONSENT_STORAGE_KEY, 'yes-please');
    expect(hasTelemetryConsent()).toBe(false);
  });
});

// WEB-TELEMETRY-CONSENT-NOT-CROSS-DEVICE-01: the root layout renders the
// account's server-stored consent onto <html> so a brand-new device's first
// paint doesn't depend on a localStorage mirror it has never written.
describe('readDocumentTelemetryConsent (server-rendered consent signal)', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE);
  });

  it('reads true when the server rendered consent', () => {
    document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'true');
    expect(readDocumentTelemetryConsent()).toBe(true);
  });

  it('reads false when the server rendered no consent', () => {
    document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'false');
    expect(readDocumentTelemetryConsent()).toBe(false);
  });

  it('returns null when the attribute was never rendered', () => {
    expect(readDocumentTelemetryConsent()).toBeNull();
  });

  it('returns null rather than guessing on an unrecognized value', () => {
    document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'maybe');
    expect(readDocumentTelemetryConsent()).toBeNull();
  });
});

describe('shouldInitializeSentry (pre-mount init gate)', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE);
    window.localStorage.clear();
  });

  it('never initializes when Sentry is unconfigured, regardless of consent', () => {
    document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'true');
    expect(isSentryConfigured()).toBe(false);
    expect(shouldInitializeSentry()).toBe(false);
  });

  describe('with Sentry configured', () => {
    beforeEach(() => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://fixture@sentry.example/1');
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('keeps a pending local opt-out off even when the document and mirror report old consent', () => {
      requestTelemetryOptOut();
      document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'true');
      setTelemetryConsentCache(true);
      expect(shouldInitializeSentry()).toBe(false);
      expect(hasTelemetryConsent()).toBe(false);
      expect(hasPendingTelemetryOptOut()).toBe(true);
    });

    it('clears a pending opt-out only after a server denial or confirmed explicit opt-in', () => {
      requestTelemetryOptOut();
      confirmTelemetryConsent(false);
      expect(hasPendingTelemetryOptOut()).toBe(true);
      document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'false');
      expect(shouldInitializeSentry()).toBe(false);
      expect(hasPendingTelemetryOptOut()).toBe(false);
      requestTelemetryOptOut();
      confirmTelemetryConsent(true);
      expect(hasPendingTelemetryOptOut()).toBe(false);
      expect(hasTelemetryConsent()).toBe(true);
    });

    it('initializes on a brand-new device when the server rendered consent true', () => {
      document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'true');
      expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBeNull();

      expect(shouldInitializeSentry()).toBe(true);
      expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    });

    it('stays off on a brand-new device when the server rendered no consent', () => {
      document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'false');
      expect(shouldInitializeSentry()).toBe(false);
      expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('false');
    });

    it('overrides a stale localStorage mirror with the fresh server signal', () => {
      setTelemetryConsentCache(true);
      document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'false');

      expect(shouldInitializeSentry()).toBe(false);
      expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('false');
    });

    it('falls back to the localStorage mirror when the document carries no signal', () => {
      setTelemetryConsentCache(true);

      expect(shouldInitializeSentry()).toBe(true);
    });

    it('fails closed when neither the document nor the mirror carries a signal', () => {
      expect(shouldInitializeSentry()).toBe(false);
    });
  });
});

describe('current-page telemetry refusal when storage writes fail', () => {
  const pendingKey = 'agi.privacy.pendingTelemetryOptOut';

  beforeEach(() => {
    window.localStorage.clear();
    setTelemetryConsentCache(true);
    document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'true');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://fixture@sentry.example/1');
  });

  afterEach(() => {
    document.documentElement.removeAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE);
    vi.unstubAllEnvs();
  });

  function expectPageRefusal() {
    expect(hasPendingTelemetryOptOut()).toBe(true);
    expect(hasTelemetryConsent()).toBe(false);
    expect(shouldInitializeSentry()).toBe(false);
    expect(scrubEvent({ type: undefined, user: { id: 'old-user' } })?.user).toBeUndefined();
  }

  it('refuses immediately when the pending marker write fails but old consent remains readable', () => {
    let refusedAtWrite = false;
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      refusedAtWrite = hasPendingTelemetryOptOut();
      throw new DOMException('Storage is full', 'QuotaExceededError');
    });

    requestTelemetryOptOut();

    expect(refusedAtWrite).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    expect(window.localStorage.getItem(pendingKey)).toBeNull();
    expectPageRefusal();
    write.mockRestore();
    setTelemetryConsentCache(true);
    expectPageRefusal();
    document.documentElement.removeAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE);
    expectPageRefusal();
  });

  it('retains refusal when the pending marker succeeds but writing consent false fails', () => {
    const originalWrite = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key === TELEMETRY_CONSENT_STORAGE_KEY) throw new Error('Write refused');
      originalWrite.call(this, key, value);
    });

    requestTelemetryOptOut();

    expect(window.localStorage.getItem(pendingKey)).toBe('true');
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    expectPageRefusal();
  });

  it('refuses before a failed server-false cache write despite old readable consent', () => {
    let refusedAtWrite = false;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      refusedAtWrite = hasPendingTelemetryOptOut();
      throw new DOMException('Write denied', 'SecurityError');
    });

    setTelemetryConsentCache(false);

    expect(refusedAtWrite).toBe(true);
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    expect(window.localStorage.getItem(pendingKey)).toBeNull();
    expectPageRefusal();
  });

  it('retains refusal when a false cache write succeeds but clearing pending fails', () => {
    requestTelemetryOptOut();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('Removal refused');
    });

    setTelemetryConsentCache(false);

    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('false');
    expect(window.localStorage.getItem(pendingKey)).toBe('true');
    expectPageRefusal();
  });

  it('does not remove pending denial before a failed explicit opt-in write', () => {
    requestTelemetryOptOut();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Write refused');
    });
    const remove = vi.spyOn(Storage.prototype, 'removeItem');

    confirmTelemetryConsent(true);

    expect(remove).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(pendingKey)).toBe('true');
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('false');
    expectPageRefusal();
  });

  it('refuses a failed explicit opt-in even without a previously persisted pending marker', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Write refused');
    });

    confirmTelemetryConsent(true);

    expect(window.localStorage.getItem(pendingKey)).toBeNull();
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
    expectPageRefusal();
  });

  it.each([false, true])(
    'keeps the page refused when explicit opt-in cannot remove pending (existing marker: %s)',
    (hasPersistedPending) => {
      if (hasPersistedPending) requestTelemetryOptOut();
      const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
        throw new Error('Removal refused');
      });

      confirmTelemetryConsent(true);

      expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('true');
      expect(window.localStorage.getItem(pendingKey)).toBe(hasPersistedPending ? 'true' : null);
      expectPageRefusal();
      remove.mockRestore();
      setTelemetryConsentCache(true);
      expectPageRefusal();
      confirmTelemetryConsent(true);
      expect(hasPendingTelemetryOptOut()).toBe(false);
      expect(hasTelemetryConsent()).toBe(true);
      expect(shouldInitializeSentry()).toBe(true);
    },
  );

  it('clears a write-refusal latch after a persisted server-false acknowledgment', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Write refused');
    });
    requestTelemetryOptOut();
    expectPageRefusal();
    write.mockRestore();
    document.documentElement.setAttribute(TELEMETRY_CONSENT_DOCUMENT_ATTRIBUTE, 'false');

    expect(shouldInitializeSentry()).toBe(false);

    expect(hasPendingTelemetryOptOut()).toBe(false);
    expect(hasTelemetryConsent()).toBe(false);
    expect(window.localStorage.getItem(TELEMETRY_CONSENT_STORAGE_KEY)).toBe('false');
    expect(window.localStorage.getItem(pendingKey)).toBeNull();
  });

  it('does not expose or change browser refusal state in a server or edge runtime', () => {
    requestTelemetryOptOut();
    vi.stubGlobal('window', undefined);
    try {
      requestTelemetryOptOut();
      setTelemetryConsentCache(false);
      confirmTelemetryConsent(true);
      expect(hasPendingTelemetryOptOut()).toBe(false);
      expect(hasTelemetryConsent()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
    expectPageRefusal();
  });
});

describe('sentry-shared free-text content', () => {
  const PROMPT = 'Draft a letter to my landlord about the mould in flat 4B';

  it('drops a console breadcrumb, whose text can be anything the page logged', () => {
    const breadcrumb = {
      category: 'console',
      level: 'log' as const,
      message: `sending turn ${PROMPT}`,
      data: { arguments: ['sending turn', PROMPT], logger: 'console' },
    };

    expect(scrubBreadcrumb(breadcrumb)).toBeNull();

    const event = scrubEvent({
      exception: { values: [{ type: 'Error', value: 'boom' }] },
      breadcrumbs: [breadcrumb, { category: 'navigation', data: { from: '/a', to: '/b' } }],
    } as unknown as ErrorEvent);
    expect(JSON.stringify(event)).not.toContain('landlord');
    expect(event?.breadcrumbs).toHaveLength(1);
    expect(event?.breadcrumbs?.[0]?.category).toBe('navigation');
  });

  it('masks emails and tokens in tag values, not only behind sensitive tag names', () => {
    const event = scrubEvent({
      tags: { route: '/chat', reporter: 'person@example.com', upstream: 'Bearer notarealtoken9' },
    } as unknown as ErrorEvent);

    expect(event?.tags).toEqual({ route: '/chat', reporter: '[redacted]', upstream: '[redacted]' });
  });
});

const APP_DIR = join(__dirname, '../../app');
const NEXT_CONFIG = join(__dirname, '../../next.config.ts');

// A param is a bearer credential when the handler grants access on the path
// value alone. Every other param below is an identifier that its handler
// checks against the signed-in caller, the workspace, a signature or a
// pairing key, or names public content. A new param name fails the census
// until it is put in one of the two lists.
const BEARER_PATH_PARAMS = new Set(['token', 'code']);
const IDENTIFIER_PATH_PARAMS = new Set([
  'agentId',
  'approvalId',
  'arch',
  'area',
  'artifactId',
  'caseId',
  'commentId',
  'connectorId',
  'conversationId',
  'credentialId',
  'date',
  'deliveryId',
  'deploymentId',
  'deviceId',
  'deviceType',
  'endpointId',
  'entryId',
  'environmentId',
  'exportId',
  'fileId',
  'findingId',
  'grantId',
  'groupId',
  'holdId',
  'id',
  'installationId',
  'intakeId',
  'invitationId',
  'issueId',
  'itemId',
  'key',
  'keyId',
  'linkId',
  'memberId',
  'messageId',
  'name',
  'overrideId',
  'page',
  'path',
  'payloadId',
  'plan',
  'platform',
  'pluginId',
  'policy',
  'projectId',
  'promptId',
  'providerId',
  'reportId',
  'requestId',
  'resultId',
  'role',
  'roleId',
  'runId',
  'section',
  'sessionId',
  'sharedSessionId',
  'slug',
  'steerId',
  'target',
  'taskId',
  'templateId',
  'ticketId',
  'tokenId',
  'toolCallId',
  'triggerId',
  'uploadId',
  'userId',
  'version',
  'x',
  'y',
  'z',
]);

const ROUTE_FILES = new Set(['page.tsx', 'page.ts', 'route.ts', 'route.tsx']);

function paramName(segment: string): string | null {
  const match = /^\[{1,2}(?:\.\.\.)?([^\]]+)\]{1,2}$/u.exec(segment);
  return match?.[1] ?? null;
}

function urlSegments(dir: string): string[] {
  return relative(APP_DIR, dir)
    .split(sep)
    .filter((segment) => segment && !/^\(.*\)$/u.test(segment) && !segment.startsWith('@'));
}

function walkRouteDirs(dir: string, out: { dir: string; isRoute: boolean }[] = []) {
  const entries = readdirSync(dir, { withFileTypes: true });
  out.push({
    dir,
    isRoute: entries.some((entry) => entry.isFile() && ROUTE_FILES.has(entry.name)),
  });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('_')) continue;
    walkRouteDirs(join(dir, entry.name), out);
  }
  return out;
}

const ROUTE_DIRS = walkRouteDirs(APP_DIR);

function samplePath(segments: readonly string[], marker: string): string {
  return `/${segments
    .map((segment) => {
      const name = paramName(segment);
      if (name === null) return segment;
      if (BEARER_PATH_PARAMS.has(name)) return marker;
      return segment.includes('...') ? 'part-a/part-b' : `${name}-1`;
    })
    .join('/')}`;
}

function bearerSamples(): { route: string; path: string; marker: string }[] {
  const samples: { route: string; path: string; marker: string }[] = [];
  for (const { dir, isRoute } of ROUTE_DIRS) {
    const segments = urlSegments(dir);
    const names = segments.map(paramName).filter((name): name is string => name !== null);
    if (!isRoute || !names.some((name) => BEARER_PATH_PARAMS.has(name))) continue;
    const marker = `Tk${samples.length}x9QbZ2w`;
    samples.push({ route: `/${segments.join('/')}`, path: samplePath(segments, marker), marker });
  }
  const config = readFileSync(NEXT_CONFIG, 'utf8');
  for (const [, source] of config.matchAll(/source:\s*'([^']+)'/gu)) {
    const segments = source!.split('/').slice(1);
    const params = segments.filter((segment) => segment.startsWith(':'));
    if (!params.some((segment) => BEARER_PATH_PARAMS.has(segment.slice(1).replace(/\W.*$/u, '')))) {
      continue;
    }
    const marker = `Rd${samples.length}x9QbZ2w`;
    const path = `/${segments
      .map((segment) => (segment.startsWith(':') ? `[${segment.slice(1)}]` : segment))
      .map((segment) =>
        paramName(segment)
          ? BEARER_PATH_PARAMS.has(paramName(segment)!)
            ? marker
            : 'value-1'
          : segment,
      )
      .join('/')}`;
    samples.push({ route: source!, path, marker });
  }
  return samples;
}

describe('path tokens in reports and logs', () => {
  it('classifies every dynamic route param under app as a bearer credential or an identifier', () => {
    const unclassified = new Set<string>();
    for (const { dir } of ROUTE_DIRS) {
      for (const segment of urlSegments(dir)) {
        const name = paramName(segment);
        if (name && !BEARER_PATH_PARAMS.has(name) && !IDENTIFIER_PATH_PARAMS.has(name)) {
          unclassified.add(`${name} (${relative(APP_DIR, dir)})`);
        }
      }
    }
    expect([...unclassified]).toEqual([]);
  });

  it('finds the token-bearing routes it is meant to guard', () => {
    const routes = bearerSamples().map((sample) => sample.route);
    expect(routes).toEqual(
      expect.arrayContaining([
        '/api/share/[token]',
        '/share/[token]',
        '/pair/[code]',
        '/api/artifacts/publish/[token]/versions',
        '/sites/:token',
      ]),
    );
  });

  it('redacts the token of every token-bearing route in the path, the url, the tag and the span', () => {
    const leaks: string[] = [];
    for (const { route, path, marker } of bearerSamples()) {
      const event = scrubEvent({
        transaction: `GET ${path}`,
        request: { url: `https://app.example.com${path}?x=1` },
        tags: { 'http.route': path },
      } as unknown as ErrorEvent)!;
      const span = scrubSpan({
        description: `GET ${path}`,
        data: { 'url.full': `https://app.example.com${path}`, 'url.path': path },
      } as unknown as SpanJSON);
      const outputs = [redactPathTokens(path), JSON.stringify(event), JSON.stringify(span)];
      if (outputs.some((output) => output.includes(marker))) leaks.push(route);
      if (!redactPathTokens(path).includes('[redacted]')) leaks.push(`${route} (no placeholder)`);
    }
    expect(leaks).toEqual([]);
  });

  it('keeps every redacted route in the static table that the browser bundle reads', () => {
    for (const route of PATH_TOKEN_ROUTES) {
      expect(redactPathTokens(route.replace(/\[[^\]]+\]/gu, 'Zz7secret'))).not.toContain(
        'Zz7secret',
      );
    }
  });

  it('leaves identifiers, static siblings and route templates alone, and is idempotent', () => {
    expect(redactPathTokens('/share/schedules/Zz7secret')).toBe('/share/schedules/[redacted]');
    expect(redactPathTokens('/api/projects/project-1')).toBe('/api/projects/project-1');
    expect(redactPathTokens('/rr/value')).toBe('/rr/value');
    expect(redactPathTokens('/docs/r/value')).toBe('/docs/r/value');
    expect(redactPathTokens('GET /api/share/[token]')).toBe('GET /api/share/[token]');
    const once = redactPathTokens('https://app.example.com/api/share/Zz7secret/viewers');
    expect(once).toBe('https://app.example.com/api/share/[redacted]/viewers');
    expect(redactPathTokens(once)).toBe(once);
  });
});

describe('the trace an error report belongs to', () => {
  it('keeps a span id of digits only, which reads like a payment card', () => {
    const trace = {
      trace_id: '0af7651916cd43dd8448eb211c80319c',
      span_id: '6089809087595665',
      parent_span_id: '4111111111111111',
    };
    const event = scrubEvent({
      type: undefined,
      contexts: { trace, other: { note: '4111111111111111' } },
    });
    expect(event?.contexts?.['trace']).toMatchObject(trace);
    expect(JSON.stringify(event?.contexts?.['other'])).not.toContain('4111');
  });
});
