import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import {
  DEFAULT_TOOL_APPROVAL_POLICY,
  WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY,
} from '@shared/types/toolApprovalPolicy';
import { policyAutoApprovesTool } from '../api/llm/v1/chat/completions/lib/tool-approval-policy';
import { classifyToolLoopInputs } from '../api/llm/v1/chat/completions/lib/tool-loop-routing';
import { TOOL_CALL_GATE_RANKS } from '../api/llm/v1/chat/completions/lib/tool-call-gate';
import { rateLimitConfigs } from '@/lib/rate-limit';

const APP_DIR = path.resolve(__dirname, '..');
const read = (relative: string) => readFileSync(path.join(APP_DIR, relative), 'utf8');

const AUP = read('acceptable-use/page.tsx');
const AGENT_PERMISSIONS = read('agent-permissions/page.tsx');
const TOOL_LOOP = read('api/llm/v1/chat/completions/lib/tool-loop.ts');
const GATE_MODULE = read('api/llm/v1/chat/completions/lib/tool-call-gate.ts');
const APPROVE_ROUTE = read('api/llm/v1/chat/completions/approve/route.ts');

/** Where a reason first decides a call, in the gate's own precedence order. */
function rankOf(reason: string): number {
  const entry = TOOL_CALL_GATE_RANKS.find((rank) => rank.reason === reason);
  expect(entry, `the gate no longer has a ${reason} rank`).toBeDefined();
  return entry!.rank;
}

/** Everything the gate module pulls in, as written. */
function gateModuleImports(): string {
  const body = GATE_MODULE.slice(0, GATE_MODULE.indexOf('export const TOOL_CALL_GATE_REASONS'));
  return [...body.matchAll(/^import[\s\S]*?from '[^']+';$/gmu)].map((match) => match[0]).join('\n');
}

/**
 * The published sentence used to exempt built-ins: "Every connector and MCP
 * tool requires approval by default. Built-in web search, page fetch, and
 * sandbox tools do not." It contradicted the Tool Approvals setting, whose own
 * copy names web search and page fetch as things that still ask, and it was the
 * behaviour the code implemented, so a user who chose "Ask before every action"
 * watched a web search run unprompted. The rule is now one rule for every tool
 * and the page says so.
 */
describe('Q-1 · "Your Tool Approvals setting decides, and it governs our own tools"', () => {
  it('is the sentence actually published on /acceptable-use', () => {
    expect(AUP).toContain(
      'Your Tool Approvals setting decides, and it governs our own tools as well as connectors.',
    );
  });

  it('no longer claims the built-ins are exempt', () => {
    expect(AUP).not.toContain('Built-in web search, page fetch, and sandbox tools do not');
  });

  it('holds because any MCP tool in the turn forces manual approval mode', () => {
    const withMcp = classifyToolLoopInputs(
      [{ qualifiedName: 'gmail__send_email' } as never],
      undefined,
      DEFAULT_TOOL_APPROVAL_POLICY,
    );
    expect(withMcp.approvalMode).toBe('manual');
  });

  it('keeps the failure fallback asking for every tool', () => {
    expect(DEFAULT_TOOL_APPROVAL_POLICY).toBe('ask_every_time');
    for (const name of ['gmail__list_messages', 'notion__search', 'slack__post_message']) {
      expect(policyAutoApprovesTool(DEFAULT_TOOL_APPROVAL_POLICY, name)).toBe(false);
    }
    for (const name of ['web_search', 'url_fetch']) {
      expect(policyAutoApprovesTool(DEFAULT_TOOL_APPROVAL_POLICY, name)).toBe(false);
    }
  });

  it('governs built-ins under the new website default', () => {
    const builtInsOnly = classifyToolLoopInputs(
      [],
      [{ function: { name: 'web_search' } }, { function: { name: 'url_fetch' } }],
      WEB_ACCOUNT_DEFAULT_TOOL_APPROVAL_POLICY,
    );
    expect(builtInsOnly.approvalMode).toBe('auto');
  });

  it('runs web search and page fetch without asking when read-only work is auto-approved', () => {
    expect(AUP).toContain('web search, page fetch and code in the AGI sandbox');
    const result = classifyToolLoopInputs(
      [],
      [{ function: { name: 'web_search' } }, { function: { name: 'url_fetch' } }],
      'auto_approve_read_only',
    );
    expect(result.approvalMode).toBe('auto');
  });
});

describe('Q-2 · "A Deny is absolute" and does not hide the tool', () => {
  it('is published on both pages', () => {
    expect(AUP).toContain('A tool you block is refused on the server before it runs.');
    expect(AGENT_PERMISSIONS).toContain('it does not hide the tool from the');
  });

  it('is the first rank of the gate, so nothing downstream can reverse it', () => {
    expect(rankOf('blocked_by_user_permission')).toBe(TOOL_CALL_GATE_RANKS[0]!.rank);
    expect(rankOf('blocked_by_user_permission')).toBeLessThan(rankOf('always_allow'));
    expect(rankOf('blocked_by_user_permission')).toBeLessThan(rankOf('auto_approval_mode'));
  });

  it('is re-checked when an approval is resumed, not only during the stream', () => {
    expect(APPROVE_ROUTE).toContain('connectorPermissions.isDenied');
  });

  it('leaves the blocked tool in the list handed to the model', () => {
    expect(TOOL_LOOP).toMatch(
      /const stepMcpTools = offeredMcpToolDefs\(\)\s*\.filter\(\(tool\) => !callerOwnedTools\.has\(tool\.qualifiedName\)\)\s*\.map\(toOpenAiToolDef\);/,
    );
    // The step's list is the request's tools (with the page fetch swapped for the
    // gated one beside untrusted content) plus those connector tools, and no
    // permission verdict is consulted while it is built.
    expect(TOOL_LOOP).toMatch(
      /const turnTools =\s*stepMcpTools\.length > 0 \? \[\.\.\.\(fetchGatedTools \?\? \[\]\), \.\.\.stepMcpTools\] : fetchGatedTools;/,
    );
    const listStart = TOOL_LOOP.indexOf('const stepMcpTools = offeredMcpToolDefs()');
    const listEnd = TOOL_LOOP.indexOf('const turnTools =', listStart);
    expect(listStart).toBeGreaterThan(-1);
    expect(listEnd).toBeGreaterThan(listStart);
    expect(TOOL_LOOP.slice(listStart, listEnd)).not.toMatch(/isDenied|connectorPermissions/);
    // The gate decides one call at a time and can reach no catalog to filter.
    const imports = gateModuleImports();
    expect(imports.length).toBeGreaterThan(0);
    for (const loader of [
      'user-connector-tools',
      'loadUserConnectorToolDefs',
      'loadUserConnectorToolCatalog',
      'loadMcpToolDefs',
      'offeredMcpToolDefs',
    ]) {
      expect(imports, `the gate now reaches ${loader}`).not.toContain(loader);
    }
    expect(GATE_MODULE).not.toContain('mcpTools');
  });
});

describe('Q-3 · a saved "ask" verdict outranks automatic mode', () => {
  it('is published on /agent-permissions', () => {
    expect(AGENT_PERMISSIONS).toContain('verdict outranks automatic mode');
  });

  it('is decided before the approval mode is consulted', () => {
    expect(rankOf('user_requires_approval')).toBeLessThan(rankOf('account_default_read_only'));
    expect(rankOf('user_requires_approval')).toBeLessThan(rankOf('manual_approval_mode'));
  });
});

describe('Q-6 · the published rate limits are the enforced ones', () => {
  it('publishes the per-user chat ceiling the limiter configures', () => {
    expect(AUP).toContain('30 requests per minute at the time of writing');
    expect(rateLimitConfigs['llm-completion']).toMatchObject({
      limit: 30,
      window: '1 m',
      failClosed: true,
    });
  });

  it('publishes the per-IP ceiling the limiter configures', () => {
    expect(AUP).toContain('1,500 requests per minute at the time of writing');
    expect(rateLimitConfigs['llm-completion-ip']).toMatchObject({
      limit: 1500,
      window: '1 m',
      failClosed: true,
    });
  });

  it('publishes the conversation-operation ceiling the limiter configures', () => {
    expect(AUP).toContain('limited to 60 per minute per user');
    expect(rateLimitConfigs['chat-conversation']).toMatchObject({ limit: 60, window: '1 m' });
  });
});

const EXTENSION_ROOT = path.resolve(APP_DIR, '..', '..', 'extension');
const readExtension = (relative: string) =>
  readFileSync(path.join(EXTENSION_ROOT, relative), 'utf8');
const readWeb = (relative: string) => readFileSync(path.resolve(APP_DIR, '..', relative), 'utf8');
const AUP_PROSE = AUP.replace(/\s+/g, ' ');

describe('Q-7 · the sandbox description matches what the runtime provisions', () => {
  const RUNTIME = readWeb('lib/e2b/runtime.ts');
  const EGRESS_HOSTS = readWeb('lib/e2b/egress-hosts.ts');

  it('names the three outbound network policies the runtime actually implements', () => {
    expect(AUP).toContain('<code>none</code>');
    expect(AUP).toContain('<code>trusted</code>');
    expect(AUP).toContain('<code>full</code>');
    expect(RUNTIME).toContain("networkAccess === 'full'");
    expect(RUNTIME).toContain("networkAccess === 'trusted'");
    expect(RUNTIME).toContain('allowInternetAccess: false');
  });

  it('claims a bounded lifetime and a per-plan allowance because the runtime enforces both', () => {
    expect(AUP_PROSE).toContain('bounded lifetime and a per-plan concurrency allowance');
    expect(RUNTIME).toContain('timeoutMs: sandboxTimeoutMs');
    expect(RUNTIME).toContain('plan grants no managed sandbox lifetime; refusing (fail-closed)');
  });

  it('describes trusted as a fixed allowlist with everything else denied, as the runtime builds it', () => {
    expect(AUP_PROSE).toContain(
      'a fixed allowlist of package and source hosts, everything else denied',
    );
    expect(RUNTIME).toContain("if (networkAccess === 'trusted') {");
    expect(RUNTIME).toContain('for (const host of TRUSTED_CODE_HOSTS) hosts.add(host);');
    expect(RUNTIME).toContain('denyOut: [ALL_OUTBOUND_TRAFFIC]');
  });

  it('claims a per-session extra host allowlist because extraHosts is validated and applied', () => {
    expect(AUP_PROSE).toContain('add up to ten of your own hostnames to that allowlist');
    expect(EGRESS_HOSTS).toContain('export const MAX_EXTRA_EGRESS_HOSTS = 10;');
    expect(RUNTIME).toContain('const openHosts = await extraEgressHostsOpenNow(extraHosts ?? []);');
    expect(RUNTIME).toContain('for (const host of openHosts ?? []) hosts.add(host);');
  });

  it('claims the provider-credential proxy stays reachable under none because it is always allowed', () => {
    expect(AUP_PROSE).toContain(
      'provider-credential proxy stays reachable at every setting, including',
    );
    expect(RUNTIME).toContain('const proxyHost = providerProxyHost();');
    expect(RUNTIME).toContain('if (proxyHost) hosts.add(proxyHost);');
  });
});

describe('Q-8 · the Chrome debugger sentence matches the extension permissions and gates', () => {
  const MANIFEST = JSON.parse(readExtension('manifest.json')) as { permissions: string[] };
  const BACKGROUND = readExtension('src/background.ts');

  it('claims debugger control because the extension requests that permission', () => {
    expect(MANIFEST.permissions).toContain('debugger');
    // The attach moved behind a refcount so a per-action attach and a console
    // or network watch can share one attachment. The claim is about the call,
    // so the assertion follows the call rather than the file it used to be in.
    expect(readExtension('src/features/computer-use/debuggerSession.ts')).toContain(
      'chrome.debugger.attach',
    );
  });

  it('claims the same approvals cover reading the page, because one gate serves all of them', () => {
    const GATE = readExtension('src/features/browser-tools/tabAuthority.ts');
    const SITE_POLICY = readExtension('src/features/site-policy/store.ts');
    expect(GATE).toContain('assertSiteAccess(url, capability');
    expect(SITE_POLICY).toContain('SITE_ALLOWLIST_STORAGE_KEY');
    expect(SITE_POLICY).toContain('evaluateSitePolicy(await loadSitePolicyInput()');
    expect(GATE).toContain(
      'hasBrowserControlConsent(authorized.origin, undefined, undefined, run.task)',
    );
    expect(GATE).toContain('hasBrowserControlHostPermission(authorized.origin)');
    for (const caller of [
      'src/features/browser-tools/pageWatch.ts',
      'src/features/browser-tools/downloads.ts',
    ]) {
      expect(readExtension(caller), `${caller} must pass the same gate`).toContain(
        'authorizeBrowserToolTab',
      );
    }
    expect(AUP_PROSE).toContain(
      "reads that page's console messages and the requests it makes, and downloads a file when you ask for one, under those same approvals and no others",
    );
  });

  it('claims a download because the extension requests that permission', () => {
    expect(MANIFEST.permissions).toContain('downloads');
    const DOWNLOADS = readExtension('src/features/browser-tools/downloads.ts');
    expect(DOWNLOADS).toContain('chrome.downloads.download');
    // "Chrome picks the filename" on the permissions page: a caller-supplied
    // name is what would let page text choose a path, so no filename is passed.
    expect(DOWNLOADS).toContain("chrome.downloads.download({ url, conflictAction: 'uniquify' })");
    expect(AGENT_PERMISSIONS).toContain('Chrome picks the filename');
  });

  it('promises no request body or header reaches us, because neither is ever recorded', () => {
    const NETWORK = readExtension('src/features/browser-tools/networkCapture.ts');
    expect(NETWORK).toContain('export interface NetworkEntry');
    for (const field of ['body', 'headers', 'postData', 'cookies']) {
      expect(NETWORK, `networkCapture must not record ${field}`).not.toMatch(
        new RegExp(`^\\s*(readonly )?${field}[?]?:`, 'm'),
      );
    }
    expect(AGENT_PERMISSIONS).toContain('never reads a request body or a header');
  });

  it('does not let the allowlist alone read as the grant, because a second consent gates the run', () => {
    expect(BACKGROUND).toContain('is not on the site allowlist');
    expect(BACKGROUND).toMatch(/hasBrowserControlConsent\(\s*cuOrigin,/);
    expect(AUP_PROSE).toContain('separately grant browser control to');
    expect(AUP_PROSE).toContain('or a site you allow for one task when the extension asks');
    expect(BACKGROUND).toContain('taskSiteGrants.sitesOf(task)');
    expect(AUP_PROSE).toContain('every website if you approved all of them');
    expect(readExtension('src/features/computer-use/browserControlConsent.ts')).toContain(
      'allSitesApprovalCovers',
    );
    expect(AUP_PROSE).not.toMatch(/debugger on sites you add to your allowlist\./);
  });
});

describe('Q-10 · cancellation stops the renewal and keeps access to the period end', () => {
  const REFUND_POLICY = read('refund-policy/page.tsx');
  const WEBHOOK_HANDLERS = read('api/stripe-webhook/lib/handlers.ts');
  const WEBHOOK_DB = read('api/stripe-webhook/lib/db.ts');
  const CANCEL_FLAG = read('../lib/billing/stored-cancel-at-period-end.ts');

  it('publishes the sentence the webhook behaviour has to back', () => {
    expect(REFUND_POLICY).toContain(
      'Cancellation stops the next renewal and access continues through the paid term.',
    );
  });

  it('holds because a pending cancellation is mirrored without touching the plan or status', () => {
    expect(WEBHOOK_HANDLERS).toContain("case 'customer.subscription.updated'");
    // The flag is derived in one place: Stripe's boolean, or a portal `cancel_at`
    // that falls inside the paid period.
    expect(WEBHOOK_DB).toContain('cancelAtPeriodEnd = storedCancelAtPeriodEnd(subscription,');
    expect(WEBHOOK_DB).toContain('cancel_at_period_end: cancelAtPeriodEnd');
    expect(CANCEL_FLAG).toContain('if (subscription.cancel_at_period_end) return true;');
    expect(CANCEL_FLAG).toContain('cancelAt <= periodEndSeconds');
  });

  it('holds because the plan only drops to free when Stripe deletes the subscription at term end', () => {
    expect(WEBHOOK_HANDLERS).toContain("case 'customer.subscription.deleted'");
    expect(WEBHOOK_HANDLERS).toContain(
      "update subscriptions set status = 'canceled', plan_tier = 'free', canceled_at = $1 where stripe_subscription_id = $2",
    );
  });
});
