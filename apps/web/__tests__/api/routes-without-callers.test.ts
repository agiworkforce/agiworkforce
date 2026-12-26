import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { staticTemplatePrefixes } from '../../../../scripts/lib/sql-constant-expansion.mjs';

const WEB_ROOT = join(__dirname, '..', '..');
const REPO_ROOT = join(WEB_ROOT, '..', '..');
const API_ROOT = join(WEB_ROOT, 'app', 'api');

const SKIP = /^(?:\.|node_modules$|\.next$|dist$|build$|out$|coverage$|target$|__mocks__$)/;
const SOURCE = /\.(?:tsx?|mts|mjs|jsx?|rs|swift|kt|json|html|ya?ml)$/;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[tj]sx?$/;
// A registry names a route by its file path, which is never a call to it.
const ROUTE_FILE_PATH = /app\/api\/[^\s'"`]*route\.tsx?/g;
const CODE_FILE = /\.(?:tsx?|mts|mjs|jsx?|rs|swift|kt)$/;
// Strings are matched first so a `//` inside a URL literal is not read as a
// comment; only what is left outside a string is a comment.
const STRING_OR_COMMENT =
  /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g;

// A path named only in a comment is a mention, never a call.
function withoutComments(text: string): string {
  return text.replace(STRING_OR_COMMENT, (_match, literal: string | undefined) => literal ?? '');
}

/**
 * A route nothing calls is either a mistake or a decision. This pins the
 * decisions so the set cannot regrow quietly: adding a route with no caller
 * fails here until someone writes down why it has none.
 *
 * The search under-reports on purpose. A caller may write the whole path or
 * build it from a constant that stops at the last static segment, so both
 * count, and a route reached either way is treated as called.
 */
const CALLERLESS: ReadonlyArray<{ url: string; why: string }> = [
  // Retired endpoints that answer 410 rather than 404, so a client built
  // against an older build is told the endpoint is gone instead of guessing.
  { url: '/api/agents/collaboration', why: 'retired, answers 410' },
  { url: '/api/agents/communication', why: 'retired, answers 410' },
  { url: '/api/agents/communication/[id]', why: 'retired, answers 410' },
  { url: '/api/agents/execute', why: 'retired, answers 410, pinned by agents-execute.test.ts' },
  { url: '/api/agents/log-message', why: 'retired, answers 410' },
  {
    url: '/api/agents/session',
    why: 'retired, answers 410, pinned by agents-session-retired.test.ts',
  },
  { url: '/api/agents/tool-executions', why: 'retired, answers 410' },
  { url: '/api/agents/tools', why: 'retired, answers 410' },
  { url: '/api/agents/tools/[id]', why: 'retired, answers 410' },
  { url: '/api/mission', why: 'retired, answers 410' },
  { url: '/api/usage/deduct', why: 'retired, answers 410' },

  // Left over from the Tauri build, which is no longer the public desktop
  // (D-2026-09-15-04); nothing calls it, and it leaves with that build.
  { url: '/api/releases/latest/[platform]', why: 'Tauri latest-manifest lookup, no caller' },

  // Called by someone else's server, which is the whole point of the endpoint.
  { url: '/api/scim/v2/Groups', why: 'the customer identity provider calls this' },
  { url: '/api/scim/v2/Groups/[groupId]', why: 'the customer identity provider calls this' },
  { url: '/api/scim/v2/ResourceTypes', why: 'SCIM discovery, read by the identity provider' },
  { url: '/api/scim/v2/Schemas', why: 'SCIM discovery, read by the identity provider' },
  {
    url: '/api/scim/v2/ServiceProviderConfig',
    why: 'SCIM discovery, read by the identity provider',
  },
  { url: '/api/scim/v2/Users', why: 'the customer identity provider calls this' },
  { url: '/api/scim/v2/Users/[userId]', why: 'the customer identity provider calls this' },
  { url: '/api/mobile/iap/apple-notifications', why: 'the App Store server calls this' },
  { url: '/api/mobile/iap/google-notifications', why: 'the Play billing service calls this' },
  { url: '/api/github/oauth/callback', why: 'GitHub redirects the user here after authorization' },
  {
    url: '/api/webhooks/slack-interactions',
    why: 'Slack calls this with a signed interaction payload',
  },
  {
    url: '/api/pair/standing',
    why: 'the relay AGI Code and Remote Control pair through asks this about each pairing (services/signaling-server/src/standing.ts), at the address in SIGNALING_STANDING_URL',
  },

  {
    url: '/api/improvement/runner/claim',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/deployments/[deploymentId]',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/history',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/observations',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/tasks/[taskId]/finish',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/tasks/[taskId]/heartbeat',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/tasks/[taskId]/steps',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },
  {
    url: '/api/improvement/runner/watch',
    why: 'the engineering runner calls this (tools/improvement-runner/src/api.ts)',
  },

  // Another surface or the browser reaches these without naming the path in
  // committed source.
  {
    url: '/api/uploads/chat-attachment/put',
    why: 'the browser PUTs to the signed url this issues',
  },
  { url: '/api/uploads/knowledge-file/put', why: 'the browser PUTs to the signed url this issues' },
  {
    url: '/api/download-beta',
    why: 'subscriber beta installer, reached by a link sent outside the product',
  },

  // Authenticated protocol endpoints support API and cross-surface clients.
  // A first-party web screen is not their only valid consumer.
  {
    url: '/api/custom-agents/import',
    why: 'authenticated API that imports a Claude Code agent file; no first-party screen names it yet',
  },
  {
    url: '/api/custom-agents/assistant',
    why: 'authenticated API that makes the one personal assistant per workspace (agi-agents R25); no first-party screen names it yet',
  },
  {
    url: '/api/github/issues',
    why: 'authenticated GitHub integration API for issue readers and comment clients',
  },
  {
    url: '/api/completion',
    why: 'retired managed-execution endpoint kept so an old client gets one fixed refusal; only registries name it',
  },
  {
    url: '/api/v1/providers/[providerId]/stream',
    why: 'retired managed-execution endpoint kept so an old client gets one fixed refusal; streamFromProvider, its last caller, was removed',
  },
  {
    url: '/api/settings/security/compromise',
    why: 'authenticated emergency account-compromise response, not a routine settings control',
  },
  {
    url: '/api/voice/live/sessions/active',
    why: 'cross-device voice reconnect and session-history protocol',
  },
  {
    url: '/api/usage/estimate',
    why: 'public API for sessions and usage:read keys that prices a chat completion in credits before it is sent, documented in openapi.json',
  },

  {
    url: '/api/code/sessions/handoff',
    why: 'agi code handoff posts here, building the path from CODE_SESSIONS_PATH in apps/cli/src/cloud/code_push.rs',
  },

  // Built this wave by another executor; their surfaces are still landing.
  { url: '/api/plugins/uploads', why: 'plugins directory work in flight' },
];

function walk(dir: string, match: (name: string) => boolean, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP.test(entry.name)) walk(full, match, out);
    } else if (match(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function routeUrls(): Array<{ url: string; segments: string[] }> {
  return walk(API_ROOT, (name) => name === 'route.ts' || name === 'route.tsx').map((file) => {
    const rel = relative(API_ROOT, file)
      .replace(/\/route\.tsx?$/, '')
      .split('\\')
      .join('/');
    return { url: `/api/${rel}`, segments: rel.split('/') };
  });
}

function callerCorpus(): string[] {
  const files: string[] = [];
  for (const root of ['apps', 'packages', 'services', 'infrastructure']) {
    try {
      walk(join(REPO_ROOT, root), (name) => SOURCE.test(name), files);
    } catch {
      // a surface that is not checked out here simply contributes no callers
    }
  }
  files.push(join(REPO_ROOT, 'vercel.json'));
  return files
    .filter((file) => {
      const rel = relative(REPO_ROOT, file).split('\\').join('/');
      return !rel.startsWith('apps/web/app/api/') && !TEST_FILE.test(rel);
    })
    .map((file) => {
      try {
        const text = readFileSync(file, 'utf8');
        const prefixes =
          /\.[cm]?[jt]sx?$/.test(file) && text.includes('${') && text.includes('/api/')
            ? staticTemplatePrefixes(file)
            : [];
        return [
          CODE_FILE.test(file) ? withoutComments(text) : text,
          ...prefixes.map((prefix) => JSON.stringify(prefix)),
        ]
          .join('\n')
          .replace(ROUTE_FILE_PATH, '');
      } catch {
        return '';
      }
    });
}

// A route segment is a path taken from disk, so it can carry any character the
// filesystem allows. Escaping only the slash left every other metacharacter
// live: a directory named `c++` compiled to a quantifier and either threw or,
// worse, matched text that is not a call to this route. Each literal segment is
// escaped whole, and only the `[param]` segments become patterns.
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

function segmentPattern(segment: string): string {
  if (segment.startsWith('[...')) return '.+';
  if (segment.startsWith('[')) return '[^"\'`\\s]+';
  return escapeRegExp(segment);
}

function callerlessUrls(): string[] {
  const corpus = callerCorpus();
  return routeUrls()
    .filter(({ segments }) => {
      const patterns = [new RegExp(`\\/api\\/${segments.map(segmentPattern).join('\\/')}`)];
      const firstDynamic = segments.findIndex((segment) => segment.startsWith('['));
      if (firstDynamic > 0) {
        const prefix = segments.slice(0, firstDynamic).map(escapeRegExp).join('\\/');
        patterns.push(new RegExp(`\\/api\\/${prefix}['"\`/]`));
      }
      return !corpus.some((text) => patterns.some((pattern) => pattern.test(text)));
    })
    .map(({ url }) => url)
    .sort();
}

describe('computed caller paths', () => {
  function prefixes(source: string): string[] {
    const dir = mkdtempSync(join(tmpdir(), 'agi-caller-prefix-'));
    try {
      const file = join(dir, 'caller.ts');
      writeFileSync(file, source);
      return staticTemplatePrefixes(file);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('resolves a local literal base before a dynamic query', () => {
    expect(prefixes("const base = '/api/example'; fetch(`${base}/lookup?${query}`)")).toEqual([
      '/api/example/lookup?',
    ]);
  });

  it.each([
    "let base = '/api/example'; fetch(`${base}/export`)",
    "const base = '/api/example'; function run(base: string) { fetch(`${base}/export`) }",
    "import { base } from './elsewhere'; fetch(`${base}/export`)",
    'const base = getBase(); fetch(`${base}/export`)',
    "const base = '/api/example'; tag`${base}/export`",
    "// const base = '/api/example'; fetch(`${base}/export`)",
  ])('does not resolve an unproven base: %s', (source) => {
    expect(prefixes(source)).toEqual([]);
  });
});

describe('every api route either has a caller or a written reason', () => {
  const measured = callerlessUrls();
  const declared = new Set(CALLERLESS.map((entry) => entry.url));

  it('adds no route without a caller and without a reason', () => {
    const undeclared = measured.filter((url) => !declared.has(url));

    expect(
      undeclared,
      `give these routes callers or reasons: ${JSON.stringify(undeclared)}`,
    ).toEqual([]);
  });

  it('keeps no reason for a route that now has a caller', () => {
    const found = new Set(measured);
    const stale = CALLERLESS.map((entry) => entry.url).filter((url) => !found.has(url));

    expect(stale, `drop obsolete callerless reasons: ${JSON.stringify(stale)}`).toEqual([]);
  });

  it('gives every declared route a reason worth reading', () => {
    for (const entry of CALLERLESS) {
      expect(entry.why.length, `${entry.url} needs a reason`).toBeGreaterThan(8);
    }
  });
});
