#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath, pathToFileURL } from 'node:url';
import { GIT_MAX_BUFFER } from './lib/git-output.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const contracts = {
  desktop: {
    productionExample: 'apps/desktop/.env.example',
    developmentExample: 'apps/desktop/.env.local.example',
    required: {
      production: ['VITE_API_BASE_URL', 'VITE_WEB_APP_URL', 'VITE_GATEWAY_BASE_URL'],
      development: ['VITE_API_BASE_URL', 'VITE_WEB_APP_URL', 'VITE_GATEWAY_BASE_URL'],
    },
    urlKeys: ['VITE_API_BASE_URL', 'VITE_WEB_APP_URL', 'VITE_GATEWAY_BASE_URL'],
  },
  web: {
    productionExample: 'apps/web/.env.example',
    developmentExample: 'apps/web/.env.local.example',
    required: {
      production: [
        'NEXT_PUBLIC_APP_URL',
        'NEXT_PUBLIC_API_URL',
        // Unset, artifacts silently fall back to a same-page srcDoc frame. The
        // fallback is not unsafe (it drops allow-same-origin), but the isolation
        // the trust and security pages describe is the cross-origin renderer, so
        // a production environment without this origin has to be visible drift.
        'NEXT_PUBLIC_SANDBOX_ORIGIN',
        'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
        'CLERK_SECRET_KEY',
        'STRIPE_SECRET_KEY',
        'STRIPE_WEBHOOK_SECRET',
        'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY',
        'CLERK_AUTHORIZED_PARTIES',
        'TOTP_ENCRYPTION_KEY',
        'CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY',
        'GITHUB_TOKEN_ENCRYPTION_KEY',
        'LOG_SALT',
        // Without it every call into the Workflow world hangs on Node 24, so no
        // durable turn ever finishes. See apps/web/.env.example.
        'WORKFLOW_NODE_HTTP',
      ],
      development: [
        'NEXT_PUBLIC_APP_URL',
        'NEXT_PUBLIC_API_URL',
        'WORKFLOW_NODE_HTTP',
        'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY',
        'CLERK_SECRET_KEY',
        'CSRF_SECRET',
        'CRON_SECRET',
        'JWT_SECRET',
        'TOTP_ENCRYPTION_KEY',
        'CUSTOM_CONNECTOR_TOKEN_ENCRYPTION_KEY',
        'GITHUB_TOKEN_ENCRYPTION_KEY',
        'LOG_SALT',
      ],
    },
    requiredGroups: {
      production: [
        ['DATABASE_URL', 'AGI_DATABASE_URL'],
        ['UPSTASH_REDIS_REST_URL', 'KV_REST_API_URL', 'AGI_KV_REDIS_URL'],
        ['UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_TOKEN', 'AGI_KV_REDIS_URL'],
      ],
      development: [['DATABASE_URL', 'AGI_DATABASE_URL']],
    },
    productionForbiddenKeys: ['ACCOUNT_STATUS_FAIL_OPEN'],
    productionForbiddenValues: {
      AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY: ['fail-open'],
      AGI_DURABLE_INITIAL_TURNS: ['0', 'false', 'off'],
    },
    // or reached through an exported constant (`E2B_COMPUTE_RATE_ENV`). Pinning
    documentedKeys: [
      'AGI_SUPPORT_FROM_EMAIL',
      'AGI_SUPPORT_FALLBACK_EMAIL',
      'AGI_SUPPORT_HANDOFF_POLL_INTERVAL_MS',
      'AGI_SUPPORT_HANDOFF_RETENTION_DAYS',
      'CONNECTOR_OAUTH_LINEAR_CLIENT_ID',
      'CONNECTOR_OAUTH_LINEAR_CLIENT_SECRET',
      'AGI_E2B_COMPUTE_MICROUSD_PER_SECOND',
      'GOOGLE_PLACES_API_KEY',
      'AGI_PLACES_SEARCH_MICROUSD_PER_CALL',
      'AGI_DURABLE_INITIAL_TURNS',
      'WORKFLOW_NODE_HTTP',
      'AGI_CONTEXT_COMPACTION_ENABLED',
      'AGI_MANAGED_COMPUTE_PRIVATE_BETA',
      'ACCOUNT_STATUS_FAIL_OPEN',
      'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
      'AGI_RATE_LIMIT_SCALE',
      'PAGER_WEBHOOK_URL',
      'EVENT_TRIGGER_SIGNING_SECRET',
      'SLACK_SIGNING_SECRET',
      'GMAIL_PUBSUB_AUDIENCE',
      'GMAIL_PUBSUB_SERVICE_ACCOUNT_EMAIL',
      'GOOGLE_CALENDAR_CHANNEL_SECRET',
      'AGI_OTEL_EXPORTER_ENDPOINT',
      'AGI_OTEL_SERVICE_NAME',
      'AGI_OTEL_HEADERS',
      'AGI_OTEL_SAMPLE_RATIO',
      'AGI_KEY_PROVIDER',
      'AGI_CMEK_LOCAL_ROOT',
      'AGI_DATA_REGION',
      'E2B_API_URL',
      'E2B_DOMAIN',
      'AGI_E2B_CHAT_TEMPLATE',
      'AGI_OFFICE_SANDBOX_SKILLS',
      'AGI_RESEARCH_OFFER',
      'AGI_CHAT_SEARCH_PATH',
      'AGI_WEB_SEARCH_PREFER_NATIVE',
      'AGI_EFFORT_AS_CEILING',
      'AGI_DURABLE_CODE_TURNS',
      'AGI_DURABLE_FIRST_EVENT_BUDGET_MS',
      'INCIDENT_OUT_OF_BAND_WEBHOOK_URL',
      'INCIDENT_OUT_OF_BAND_TOKEN',
      'AGI_STATUS_MIRROR_URL',
      'AGI_STATUS_MIRROR_WRITE_URL',
      'AGI_STATUS_MIRROR_TOKEN',
      'AGI_OTEL_SLOW_SPAN_MS',
      'AGI_DEV_LOG_FORMAT',
      'AGI_REQUEST_PATH_REDIS_READ_TIMEOUT_MS',
      'AGI_GOOGLE_GROUNDING_MONTHLY_POOL',
      'AGI_EXACT_RESPONSE_CACHE_ENABLED',
      'AGI_SEMANTIC_RESPONSE_CACHE_ENABLED',
      'MEDIA_OUTPUT_MODERATION_MODEL',
      'PLUGIN_SIGNING_PUBLIC_KEYS',
      'AGI_STORAGE_ENVIRONMENT',
    ],
    urlKeys: ['NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_SANDBOX_ORIGIN'],
  },
  mobile: {
    productionExample: 'apps/mobile/.env.example',
    developmentExample: 'apps/mobile/.env.local.example',
    required: {
      production: [
        'APP_ENV',
        'EXPO_PUBLIC_APP_ENV',
        'EXPO_PUBLIC_API_URL',
        'EXPO_PUBLIC_GATEWAY_URL',
        'EXPO_PUBLIC_WS_URL',
        'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY',
      ],
      development: [
        'APP_ENV',
        'EXPO_PUBLIC_APP_ENV',
        'EXPO_PUBLIC_API_URL',
        'EXPO_PUBLIC_GATEWAY_URL',
        'EXPO_PUBLIC_WS_URL',
      ],
    },
    urlKeys: ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_GATEWAY_URL', 'EXPO_PUBLIC_WS_URL'],
  },
  extension: {
    productionExample: 'apps/extension/.env.example',
    developmentExample: 'apps/extension/.env.local.example',
    required: {
      production: [
        'VITE_AGI_WEB_API_BASE_URL',
        'CLERK_PUBLISHABLE_KEY',
        'CLERK_FRONTEND_API',
        'CLERK_SYNC_HOST',
        'CHROME_EXTENSION_PUBLIC_KEY',
      ],
      development: [
        'VITE_AGI_WEB_API_BASE_URL',
        'CLERK_PUBLISHABLE_KEY',
        'CLERK_FRONTEND_API',
        'CLERK_SYNC_HOST',
      ],
    },
    urlKeys: [
      'VITE_AGI_WEB_API_BASE_URL',
      'VITE_ARTIFACT_SANDBOX_ORIGIN',
      'CLERK_FRONTEND_API',
      'CLERK_SYNC_HOST',
    ],
  },
  cli: {
    productionExample: 'apps/cli/.env.example',
    developmentExample: 'apps/cli/.env.example',
    required: { production: [], development: [] },
    documentedKeys: ['AGI_PLUGIN_REGISTRY_URL'],
    urlKeys: ['AGIWORKFORCE_API_BASE', 'AGI_API_URL', 'AGI_AUTH_BASE'],
  },
  signaling: {
    productionExample: 'services/signaling-server/.env.example',
    developmentExample: 'services/signaling-server/.env.example',
    required: {
      production: [
        'NODE_ENV',
        'SIGNALING_INTERNAL_SECRET',
        'SIGNALING_HTTP_URL',
        'SIGNALING_WS_URL',
        'SIGNALING_STANDING_URL',
        'ALLOWED_ORIGINS',
        'TRUST_PROXY',
      ],
      development: ['SIGNALING_INTERNAL_SECRET'],
    },
    requiredGroups: {
      production: [['NEON_DATABASE_URL', 'DATABASE_URL']],
      development: [['NEON_DATABASE_URL', 'DATABASE_URL']],
    },
    urlKeys: ['SIGNALING_HTTP_URL', 'SIGNALING_WS_URL', 'SIGNALING_STANDING_URL'],
  },
  scanner: {
    productionExample: 'services/upload-scanner/.env.example',
    developmentExample: 'services/upload-scanner/.env.example',
    required: {
      production: ['UPLOAD_SCAN_WEBHOOK_TOKEN'],
      development: ['UPLOAD_SCAN_WEBHOOK_TOKEN'],
    },
  },
};

const platformProvidedKeys = new Set([
  // Set by `apps/web/next.config.ts` when the app is built.
  'AGI_NEWEST_MIGRATION',
  'CARGO_HOME',
  'CARGO_PKG_NAME',
  'CARGO_PKG_VERSION',
  'CI',
  'COLORFGBG',
  'COLORTERM',
  'COLUMNS',
  'COMPUTERNAME',
  'COMSPEC',
  'DEV',
  'DEVELOPER_DIR',
  'DISABLE_TELEMETRY',
  'DO_NOT_TRACK',
  'EDITOR',
  'GITHUB_REPOSITORY',
  'GITHUB_SHA',
  'HOME',
  'HOSTNAME',
  'KUBERNETES_SERVICE_HOST',
  'MODE',
  'NEXT_PHASE',
  'NEXT_RUNTIME',
  'NODE_ENV',
  'NO_COLOR',
  'PATH',
  'PATHEXT',
  'PROD',
  'SHELL',
  'TERM',
  'VERCEL',
  'VERCEL_DEPLOYMENT_ID',
  'VERCEL_ENV',
  'VERCEL_GIT_COMMIT_SHA',
  'VERCEL_REGION',
  'VISUAL',
  'VITEST',
]);

// A name held in a constant (`const FREE_LANE_MODE_ENV = 'AGI_FREE_LANE_MODE'`,
// `const SANDBOX_MCP_ENV: &str = "AGIWORKFORCE_SANDBOX_MCP"`) and read through it
// is configuration all the same; the literal scan alone never saw these.
const TS_ENV_CONSTANT =
  /\b[A-Z][A-Z0-9_]*_ENV(?:_VAR|_NAME|_KEY)?\s*(?::[^=\n]*)?=\s*['"`]([A-Z][A-Z0-9_]{2,})['"`]/g;
const RUST_ENV_CONSTANT =
  /\bconst\s+[A-Z][A-Z0-9_]*_ENV[A-Z0-9_]*\s*:\s*(?:Option<)?&(?:'static\s+)?str>?\s*=\s*(?:Some\()?"([A-Z][A-Z0-9_]*)"|option_env!\(\s*"([A-Z][A-Z0-9_]*)"\s*\)/g;
const TS_TEST_PATHS = /__tests__\/|__mocks__\/|\.test\.|\.spec\.|\.stories\.|\/e2e\/|\/tests?\//;

const sourceScans = [
  {
    scope: 'web',
    include: /^apps\/web\/.*\.[cm]?[jt]sx?$/,
    exclude:
      /^apps\/web\/(?:scripts|e2e|tests)\/|__tests__\/|__mocks__\/|\.test\.|\.spec\.|\.config\.[cm]?[jt]s$/,
    pattern: /process\.env(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'cli',
    include: /^apps\/cli\/src\/.*\.rs$/,
    exclude: /(?:^|\/)tests\//,
    pattern: /env::var(?:_os)?\(\s*"([A-Z][A-Z0-9_]*)"\s*\)/g,
    productSource: stripRustTestModules,
  },
  {
    scope: 'mobile',
    include:
      /^apps\/mobile\/(?:app|src|lib|services|stores|hooks|storage|components|types)\/.*\.[cm]?[jt]sx?$|^apps\/mobile\/app\.config\.js$/,
    exclude: /__tests__\/|__mocks__\/|\.test\.|\.spec\./,
    pattern: /process\.env(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'extension',
    include: /^apps\/extension\/(?:src\/.*\.[cm]?[jt]sx?|vite\.config\.ts)$/,
    exclude: /__tests__\/|__mocks__\/|\.test\.|\.spec\./,
    pattern:
      /(?:process\.env|import\.meta\.env)(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'desktop',
    include:
      /^apps\/desktop\/(?:electron|src)\/.*\.[cm]?[jt]sx?$|^apps\/desktop\/vite\.config\.ts$/,
    exclude: /__tests__\/|__mocks__\/|\.test\.|\.spec\.|\/e2e\//,
    pattern:
      /(?:process\.env|import\.meta\.env)(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'web',
    include: /^apps\/web\/.*\.[cm]?[jt]sx?$/,
    exclude:
      /^apps\/web\/(?:scripts|e2e|tests)\/|__tests__\/|__mocks__\/|\.test\.|\.spec\.|\.config\.[cm]?[jt]s$/,
    pattern: TS_ENV_CONSTANT,
  },
  {
    // Shared packages run inside the web server (routing, storage, provider
    // runtime); a client bundle never sees an unprefixed process.env value.
    scope: 'web',
    include: /^packages\/.*\.[cm]?[jt]sx?$/,
    exclude: new RegExp(`${TS_TEST_PATHS.source}|\\.config\\.[cm]?[jt]s$|\\/scripts\\/`),
    pattern: /process\.env(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'web',
    include: /^packages\/.*\.[cm]?[jt]sx?$/,
    exclude: new RegExp(`${TS_TEST_PATHS.source}|\\.config\\.[cm]?[jt]s$|\\/scripts\\/`),
    pattern: TS_ENV_CONSTANT,
  },
  {
    scope: 'cli',
    include: /^(?:apps\/cli\/src|crates\/[^/]+\/src)\/.*\.rs$/,
    exclude: /(?:^|\/)tests\/|_tests?\.rs$/,
    pattern: RUST_ENV_CONSTANT,
    productSource: stripRustTestModules,
  },
  {
    scope: 'desktop',
    include: /^apps\/desktop\/(?:electron|src)\/.*\.[cm]?[jt]sx?$/,
    exclude: /__tests__\/|__mocks__\/|\.test\.|\.spec\.|\/e2e\//,
    pattern: TS_ENV_CONSTANT,
  },
  {
    scope: 'desktop',
    include: /^apps\/desktop\/src-tauri\/src\/.*\.rs$/,
    exclude: /(?:^|\/)tests\/|_tests?\.rs$/,
    pattern: RUST_ENV_CONSTANT,
    productSource: stripRustTestModules,
  },
  {
    scope: 'extension',
    include: /^apps\/extension\/scripts\/[^/]+\.mjs$/,
    exclude: /\.test\./,
    pattern: /process\.env(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'signaling',
    include: /^services\/signaling-server\/src\/.*\.ts$/,
    exclude: /__tests__\/|\.test\./,
    pattern: /process\.env(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    // The scanner reads every setting from the environment object index.ts passes in.
    scope: 'scanner',
    include: /^services\/upload-scanner\/src\/.*\.ts$/,
    exclude: /__tests__\/|\.test\./,
    pattern: /\benv(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
  {
    scope: 'cli',
    include: /^apps\/extension-vscode\/src\/.*\.ts$/,
    exclude: /__tests__\/|\/test\/|\.test\./,
    pattern: /process\.env(?:\[\s*['"`]([A-Z][A-Z0-9_]*)['"`]\s*\]|\.([A-Z][A-Z0-9_]*))/g,
  },
];

export function stripRustTestModules(contents) {
  const code = contents.split('');
  const mask = (start, end) => {
    for (let i = start; i < end; i++) {
      if (code[i] !== '\n' && code[i] !== '\r') code[i] = ' ';
    }
  };
  for (let cursor = 0; cursor < contents.length;) {
    const start = cursor;
    if (contents.startsWith('//', cursor)) {
      const end = contents.indexOf('\n', cursor + 2);
      cursor = end < 0 ? contents.length : end;
    } else if (contents.startsWith('/*', cursor)) {
      cursor += 2;
      let depth = 1;
      while (cursor < contents.length && depth > 0) {
        if (contents.startsWith('/*', cursor)) {
          depth++;
          cursor += 2;
        } else if (contents.startsWith('*/', cursor)) {
          depth--;
          cursor += 2;
        } else cursor++;
      }
      if (depth !== 0) throw new Error('Unterminated Rust comment in environment inventory');
    } else {
      const raw = contents.slice(cursor).match(/^(?:b|c)?r(#+)?"/);
      if (raw) {
        const delimiter = `"${raw[1] ?? ''}`;
        const end = contents.indexOf(delimiter, cursor + raw[0].length);
        if (end < 0) throw new Error('Unterminated Rust raw string in environment inventory');
        cursor = end + delimiter.length;
      } else if (contents[cursor] === '"') {
        cursor++;
        let closed = false;
        while (cursor < contents.length) {
          if (contents[cursor] === '\\') cursor += 2;
          else if (contents[cursor++] === '"') {
            closed = true;
            break;
          }
        }
        if (!closed) throw new Error('Unterminated Rust string in environment inventory');
      } else {
        const character = contents
          .slice(cursor)
          .match(/^'(?:[^'\\\r\n]|\\(?:u\{[\da-fA-F_]+\}|x[\da-fA-F]{2}|.))'/u);
        if (character) cursor += character[0].length;
        else {
          cursor++;
          continue;
        }
      }
    }
    mask(start, cursor);
  }
  const masked = code.join('');
  const output = contents.split('');
  const modules =
    /#\[\s*cfg\s*\(\s*test\s*\)\s*\]\s*(?:#\[[^\]]*\]\s*)*(?:pub(?:\([^)]*\))?\s+)?mod\s+\w+\s*\{/g;
  for (const match of masked.matchAll(modules)) {
    let cursor = match.index + match[0].length;
    let depth = 1;
    while (cursor < masked.length && depth > 0) {
      if (masked[cursor] === '{') depth++;
      else if (masked[cursor] === '}') depth--;
      cursor++;
    }
    if (depth !== 0) throw new Error('Unterminated Rust test module in environment inventory');
    for (let i = match.index; i < cursor; i++) {
      if (output[i] !== '\n' && output[i] !== '\r') output[i] = ' ';
    }
  }
  return output.join('');
}

// Names the constant scans find that are not configuration: the app sets them
// for itself or a harness sets them, so no example lists them.
const internalKeys = new Map([
  ['AGI_AGENT_SPAWNED', 'set by the CLI on the processes it spawns'],
  ['AGI_SESSION_BROWSER_SOCKET', 'set by the CLI for its own browser helper'],
  ['AGI_CMEK_DATA_KEY', 'name of a key-ring entry cmek.ts builds; never read from the environment'],
  ['AGI_DESKTOP_WDIO_DATABASE_KEY', 'set by the WebdriverIO desktop harness'],
  ['AGI_DESKTOP_WDIO_INSTALL_SECRET', 'set by the WebdriverIO desktop harness'],
  ['AGI_TEST_ROOM_ROUTE_KEY', 'set by a test of the CLI for its own local server'],
  ['AGI_TEST_SHELLS', 'names more shells to one test of the CLI; no shipped code reads it'],
  ['AGIWORKFORCE_BROWSER_PROFILE_ROOT', 'packages/tools/browser-tool, which no shipped app loads'],
]);

const staleExampleKeys = new Map([
  ['apps/desktop/.env.example', new Set(['VITE_SIGNALING_URL', 'VITE_SIGNALING_HTTP_URL'])],
  ['apps/desktop/.env.local.example', new Set(['VITE_SIGNALING_URL', 'VITE_SIGNALING_HTTP_URL'])],
]);

function isSet(env, name) {
  return typeof env[name] === 'string' && env[name].trim().length > 0;
}

export function isEscapeHatchEnabled(value) {
  return ['1', 'true', 'on'].includes((value ?? '').trim().toLowerCase());
}

function parseArgs(argv) {
  const result = {
    scope: 'all',
    mode: 'development',
    checkExamples: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--') continue;
    if (argument === '--scope') result.scope = argv[++index];
    else if (argument === '--mode') result.mode = argv[++index];
    else if (argument === '--check-examples') result.checkExamples = true;
    else if (argument === '--help' || argument === '-h') result.help = true;
    else throw new Error(`Unknown argument: ${argument}`);
  }

  if (!['all', ...Object.keys(contracts)].includes(result.scope)) {
    throw new Error(`Unknown scope: ${result.scope}`);
  }
  if (!['development', 'production'].includes(result.mode)) {
    throw new Error(`Unknown mode: ${result.mode}`);
  }
  return result;
}

function parseExampleKeys(contents) {
  const keys = new Set();
  const duplicates = new Set();
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/);
    if (!match) continue;
    if (keys.has(match[1])) duplicates.add(match[1]);
    keys.add(match[1]);
  }
  return { keys, duplicates };
}

/** Keys whose own block of lines says nothing about them. */
export function unexplainedExampleKeys(contents) {
  let explained = false;
  const missing = [];
  for (const line of contents.split(/\r?\n/)) {
    const key = line.match(/^\s*#?\s*([A-Z][A-Z0-9_]*)\s*=/)?.[1];
    if (key) {
      if (!explained) missing.push(key);
    } else if (/^\s*#\s*[A-Za-z0-9`]/.test(line)) explained = true;
    else if (line.trim() === '') explained = false;
  }
  return missing;
}

/** Keys a line without `#` sets, which is how an example says production needs or decides them. */
export function activeExampleKeys(contents) {
  return new Set([...contents.matchAll(/^([A-Z][A-Z0-9_]*)\s*=/gm)].map((match) => match[1]));
}

/** A banner section that does not say which account its values come from. */
export function sectionsWithoutSource(contents) {
  return contents
    .split(/^# =+\n/m)
    .map((text, index, parts) => ({ title: text, body: parts[index + 1] }))
    .filter(({ title, body }) => body !== undefined && /^(?:#.*\n)+$/.test(title))
    .filter(({ title }) => !/^# Where from: \S/m.test(title))
    .map(({ title }) => title.split('\n')[0].replace(/^# /, ''));
}

function scanSourceEnvKeys(scan, paths) {
  const readers = new Map();
  for (const path of paths) {
    if (!scan.include.test(path) || scan.exclude.test(path)) continue;
    const absolutePath = join(REPO_ROOT, path);
    if (!existsSync(absolutePath)) continue;
    const source = readFileSync(absolutePath, 'utf8');
    const contents = scan.productSource ? scan.productSource(source) : source;
    for (const match of contents.matchAll(scan.pattern)) {
      const name = match[1] ?? match[2];
      if (!readers.has(name)) readers.set(name, path);
    }
  }
  return readers;
}

function checkExampleContracts() {
  const errors = [];
  const parsed = new Map();
  const documentedByScope = new Map();
  const tracked = execFileSync('git', ['ls-files'], {
    maxBuffer: GIT_MAX_BUFFER,
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split(/\r?\n/)
    .filter(Boolean);
  const scannable = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard'],
    { maxBuffer: GIT_MAX_BUFFER, cwd: REPO_ROOT, encoding: 'utf8' },
  )
    .split(/\r?\n/)
    .filter(Boolean);

  for (const [scope, contract] of Object.entries(contracts)) {
    for (const mode of ['production', 'development']) {
      const relativePath =
        mode === 'production' ? contract.productionExample : contract.developmentExample;
      const absolutePath = join(REPO_ROOT, relativePath);
      if (!existsSync(absolutePath)) {
        errors.push(`${scope}: missing ${relativePath}`);
        continue;
      }

      let result = parsed.get(relativePath);
      if (!result) {
        const contents = readFileSync(absolutePath, 'utf8');
        result = parseExampleKeys(contents);
        for (const name of unexplainedExampleKeys(contents)) {
          errors.push(`${relativePath}: ${name} has no line above it that says what it does`);
        }
        if (!/^# Where from: \S/m.test(contents)) {
          errors.push(`${relativePath}: no "# Where from:" line says where its values come from`);
        }
        for (const title of sectionsWithoutSource(contents)) {
          errors.push(`${relativePath}: section "${title}" has no "# Where from:" line`);
        }
        if (mode === 'production') {
          const active = activeExampleKeys(contents);
          for (const name of contract.required.production ?? []) {
            if (!active.has(name)) {
              errors.push(
                `${relativePath}: production needs ${name}, so its line must not start with #`,
              );
            }
          }
        }
        parsed.set(relativePath, result);
        for (const duplicate of result.duplicates) {
          errors.push(`${relativePath}: duplicate key ${duplicate}`);
        }
        for (const staleKey of staleExampleKeys.get(relativePath) ?? []) {
          if (result.keys.has(staleKey)) errors.push(`${relativePath}: stale key ${staleKey}`);
        }
      }

      for (const name of contract.required[mode] ?? []) {
        if (!result.keys.has(name)) {
          errors.push(`${relativePath}: missing required ${mode} key ${name}`);
        }
      }
      for (const group of contract.requiredGroups?.[mode] ?? []) {
        if (!group.some((name) => result.keys.has(name))) {
          errors.push(`${relativePath}: missing one of ${group.join(' / ')}`);
        }
      }

      let documented = documentedByScope.get(scope);
      if (!documented) {
        documented = new Set();
        documentedByScope.set(scope, documented);
      }
      for (const name of result.keys) documented.add(name);
    }

    // A local file is a subset of the full contract: local development never
    // needs a variable the production example does not list.
    if (contract.developmentExample !== contract.productionExample) {
      const full = parsed.get(contract.productionExample)?.keys;
      const local = parsed.get(contract.developmentExample)?.keys;
      for (const name of local ?? []) {
        if (full && !full.has(name)) {
          errors.push(
            `${contract.developmentExample}: ${name} is not in ${contract.productionExample}`,
          );
        }
      }
    }

    for (const name of contract.documentedKeys ?? []) {
      if (!documentedByScope.get(scope)?.has(name)) {
        errors.push(`${scope}: runtime-composed key ${name} is documented in no example file`);
      }
    }
  }

  for (const scan of sourceScans) {
    const documented = documentedByScope.get(scan.scope) ?? new Set();
    for (const [name, path] of scanSourceEnvKeys(scan, scannable)) {
      if (documented.has(name) || platformProvidedKeys.has(name) || internalKeys.has(name))
        continue;
      errors.push(`${scan.scope}: ${path} reads undocumented environment variable ${name}`);
    }
  }

  for (const path of tracked) {
    const basename = path.split('/').at(-1);
    if (
      basename === '.env' ||
      basename === '.env.local' ||
      (/^\.env\..+/.test(basename) && !basename.endsWith('.example'))
    ) {
      errors.push(`tracked secret-bearing environment file: ${path}`);
    }
  }

  const credentialTempPattern = /\/tmp\/[^'"\s]*(?:credential|secret|conn)[^'"\s]*/i;
  for (const path of tracked) {
    if (!/(^scripts\/|\/scripts\/)/.test(path) || !/\.(?:[cm]?js|ts|sh)$/.test(path)) continue;
    const absolutePath = join(REPO_ROOT, path);
    if (!existsSync(absolutePath)) continue;
    const contents = readFileSync(absolutePath, 'utf8');
    if (credentialTempPattern.test(contents)) {
      errors.push(
        `${relative(REPO_ROOT, absolutePath)}: credentials must come from process environment, not /tmp`,
      );
    }
  }

  return errors;
}

function validateUrl(name, value, mode, errors) {
  let url;
  try {
    url = new URL(value);
  } catch {
    errors.push(`${name} is not an absolute URL`);
    return;
  }

  if (url.username || url.password) {
    errors.push(`${name} must not contain URL credentials`);
  }
  if (mode !== 'production') return;

  const secureProtocols = name.includes('WS_') ? new Set(['wss:']) : new Set(['https:']);
  if (name === 'RATE_LIMIT_REDIS_URL') secureProtocols.add('rediss:');
  if (!secureProtocols.has(url.protocol)) {
    errors.push(`${name} must use ${[...secureProtocols].join(' or ')} in production`);
  }
}

function validateScope(scope, mode, env) {
  const contract = contracts[scope];
  const errors = [];
  const warnings = [];

  for (const name of contract.required[mode] ?? []) {
    if (!isSet(env, name)) errors.push(`missing ${name}`);
  }
  for (const group of contract.requiredGroups?.[mode] ?? []) {
    if (!group.some((name) => isSet(env, name))) {
      errors.push(`missing one of ${group.join(' / ')}`);
    }
  }
  for (const name of contract.urlKeys ?? []) {
    if (isSet(env, name)) validateUrl(name, env[name], mode, errors);
  }
  if (mode === 'production') {
    for (const name of contract.productionForbiddenKeys ?? []) {
      if (isEscapeHatchEnabled(env[name])) {
        errors.push(`${name} is a security escape hatch and must not be enabled in production`);
      }
    }
    for (const [name, values] of Object.entries(contract.productionForbiddenValues ?? {})) {
      const configured = env[name]?.trim().toLowerCase();
      if (configured && values.includes(configured)) {
        errors.push(
          `${name}=${configured} disables a production safety default and must not be set in production`,
        );
      }
    }
  }

  if (scope === 'web') {
    const heldClosed = (value) => /^(0|false|off|no)$/iu.test(value?.trim() ?? '');
    if (heldClosed(env.NEXT_PUBLIC_CHECKOUT_ENABLED) && !heldClosed(env.STRIPE_CHECKOUT_ENABLED)) {
      errors.push(
        'NEXT_PUBLIC_CHECKOUT_ENABLED keeps the pages saying checkout is closed while STRIPE_CHECKOUT_ENABLED lets the server open it. Close both, or remove both',
      );
    }
    const redisUrlSet = isSet(env, 'UPSTASH_REDIS_REST_URL') || isSet(env, 'KV_REST_API_URL');
    const redisTokenSet = isSet(env, 'UPSTASH_REDIS_REST_TOKEN') || isSet(env, 'KV_REST_API_TOKEN');
    if (redisUrlSet !== redisTokenSet)
      errors.push('Redis REST URL and token must be configured together');
    if (mode === 'production') {
      for (const [name, prefix] of [
        ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'pk_live_'],
        ['CLERK_SECRET_KEY', 'sk_live_'],
        ['NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'pk_live_'],
        ['STRIPE_SECRET_KEY', 'sk_live_'],
      ]) {
        if (isSet(env, name) && !env[name].startsWith(prefix)) {
          errors.push(`${name} must use its live-key prefix in production`);
        }
      }
    }
  }

  if (scope === 'mobile') {
    if (isSet(env, 'APP_ENV') && isSet(env, 'EXPO_PUBLIC_APP_ENV')) {
      if (env.APP_ENV !== env.EXPO_PUBLIC_APP_ENV) {
        errors.push('APP_ENV and EXPO_PUBLIC_APP_ENV must match');
      }
    }
    if (mode === 'production' && env.APP_ENV !== 'production') {
      errors.push('APP_ENV must be production');
    }
    if (
      mode === 'production' &&
      isSet(env, 'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY') &&
      !env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith('pk_live_')
    ) {
      errors.push('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY must be a live key in production');
    }
  }

  if (scope === 'extension' && mode === 'production') {
    if (isSet(env, 'CLERK_PUBLISHABLE_KEY') && !env.CLERK_PUBLISHABLE_KEY.startsWith('pk_live_')) {
      errors.push('CLERK_PUBLISHABLE_KEY must be a live key in production');
    }
  }

  if (scope === 'signaling' && mode === 'production' && env.NODE_ENV !== 'production') {
    errors.push('NODE_ENV must be production');
  }

  if (
    scope === 'signaling' &&
    mode === 'production' &&
    isSet(env, 'TRUST_PROXY') &&
    !['true', '1', 'false', '0'].includes(env.TRUST_PROXY)
  ) {
    errors.push('TRUST_PROXY must be true or false; the relay refuses to start otherwise');
  }

  if (
    scope === 'signaling' &&
    mode === 'production' &&
    isSet(env, 'SIGNALING_INTERNAL_SECRET') &&
    env.SIGNALING_INTERNAL_SECRET.length < 32
  ) {
    errors.push(
      'SIGNALING_INTERNAL_SECRET must be at least 32 characters; the relay refuses to start otherwise',
    );
  }

  if (
    scope === 'signaling' &&
    mode === 'production' &&
    env.SIGNALING_INTERNAL_SECRET === 'replace-with-a-shared-random-internal-secret'
  ) {
    errors.push(
      'SIGNALING_INTERNAL_SECRET is still the .env.example placeholder; the relay refuses to start',
    );
  }

  if (
    mode === 'development' &&
    scope === 'mobile' &&
    !isSet(env, 'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY')
  ) {
    warnings.push(
      'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is unset; the built-in development instance will be used',
    );
  }

  return { errors, warnings };
}

function printHelp() {
  console.log(`Usage:
  pnpm env:doctor -- --scope <scope> --mode <development|production>
  pnpm check:env-contract

Scopes: ${Object.keys(contracts).join(', ')}, all

The doctor reads process.env only. Source your local Zsh configuration before
running it; it never reads dotenv files and never prints values.`);
}

export function run(argv = process.argv.slice(2), env = process.env) {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return 0;
  }

  if (options.checkExamples) {
    const errors = checkExampleContracts();
    if (errors.length > 0) {
      console.error('Environment contract check failed:');
      for (const error of errors) console.error(`- ${error}`);
      return 1;
    }
    console.log('Environment examples and credential-handling contract are valid.');
    return 0;
  }

  const scopes = options.scope === 'all' ? Object.keys(contracts) : [options.scope];
  let failed = false;
  for (const scope of scopes) {
    const { errors, warnings } = validateScope(scope, options.mode, env);
    if (errors.length === 0) console.log(`${scope}: ready for ${options.mode}`);
    else {
      failed = true;
      console.error(`${scope}: not ready for ${options.mode}`);
      for (const error of errors) console.error(`- ${error}`);
    }
    for (const warning of warnings) console.warn(`${scope}: warning: ${warning}`);
  }
  return failed ? 1 : 0;
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) process.exitCode = run();
