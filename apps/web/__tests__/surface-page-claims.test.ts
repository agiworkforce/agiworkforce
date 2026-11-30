import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BILLING_PLAN_PRICING,
  MANAGED_USAGE_LIMITS,
  isByokPlanTier,
  isLocalOnlyPlanTier,
  type BillingPlanTier,
  PRODUCT_NAMES,
  PRIVACY_MODE_DISPLAY,
} from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';
import { CANONICAL_SITE_URL } from '@/lib/seo/site';
import {
  canUseManagedCloudChatSurface,
  getCloudChatSurfaceCapability,
} from '@/lib/free-chat-surface-policy';
const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

/**
 * Claim guards for the surface and audience pages, written after the flagship
 * rewrite (d42d3cb15) carried four false claims across with it. Each rule below
 * pins the true statement to the code that decides it and bans the phrasing the
 * rewrite shipped, so the next rewrite cannot reintroduce it.
 *
 * Follows app/chrome-extension/__tests__/chrome-boundary-claims.test.ts: the
 * page is read as text and matched on the words a future writer types, whether
 * or not the component renders under test.
 */

const WEB_ROOT = join(__dirname, '..');
const REPO_ROOT = join(WEB_ROOT, '..', '..');

function rendered(relativePath: string): string {
  return readFileSync(join(WEB_ROOT, relativePath), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/gu, '');
}

function collapsed(relativePath: string): string {
  return rendered(relativePath).replace(/\s+/gu, ' ');
}

const MINUTE_WORDS: Record<string, string> = {
  '5': 'five',
  '10': 'ten',
  '15': 'fifteen',
  '20': 'twenty',
  '30': 'thirty',
  '60': 'sixty',
};

function cronMinuteInterval(path: string): string {
  const manifest = JSON.parse(readFileSync(join(REPO_ROOT, 'vercel.json'), 'utf8')) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  const entry = manifest.crons?.find((cron) => cron.path === path);
  expect(entry, `${path} is not scheduled in vercel.json`).toBeDefined();
  const minutes = /^\*\/(\d+) /u.exec(entry!.schedule);
  expect(minutes, `${path} is not on a minute interval: ${entry!.schedule}`).not.toBeNull();
  const word = MINUTE_WORDS[minutes![1]!];
  expect(word, `no word for a ${minutes![1]!} minute interval`).toBeDefined();
  return word!;
}

describe('/enterprise, audit delivery cadence matches the cron that delivers it', () => {
  it('states the interval vercel.json actually schedules', () => {
    const word = cronMinuteInterval('/api/cron/drain-audit-streams');
    const page = collapsed('app/enterprise/page.tsx');
    expect(page).toMatch(new RegExp(`drained to your endpoint every ${word} minutes`, 'u'));
  });

  it('never claims a cadence faster than the drain runs', () => {
    const word = cronMinuteInterval('/api/cron/drain-audit-streams');
    const page = collapsed('app/enterprise/page.tsx');
    for (const [, candidate] of Object.entries(MINUTE_WORDS)) {
      if (candidate === word) continue;
      expect(
        new RegExp(`every ${candidate} minutes`, 'u').test(page),
        `page claims audit batches drain every ${candidate} minutes`,
      ).toBe(false);
    }
  });

  it('keeps the batches described as signed per workspace', () => {
    const page = collapsed('app/enterprise/page.tsx');
    expect(page).toMatch(/signed with a per-workspace secret/iu);
  });
});

describe('/status, the Postgres row admits how stale it can be', () => {
  it('reads the reuse window out of the render cache, the only one left', () => {
    const health = readFileSync(join(WEB_ROOT, 'lib/server/health-check.ts'), 'utf8');
    expect(health, 'a probe throttle is back, so the page understates its lag').not.toMatch(
      /PROBE_MIN_INTERVAL_SECONDS/u,
    );
    expect(health).toMatch(/revalidate: RENDER_CACHE_SECONDS\.liveSignal/u);
    const cache = readFileSync(join(WEB_ROOT, 'lib/server/render-cache.ts'), 'utf8');
    expect(Number(/liveSignal: (\d+)/u.exec(cache)?.[1])).toBe(60);
  });

  it('says an answer is reused rather than implying every load runs a query', () => {
    const page = collapsed('app/status/page.tsx');
    expect(page).toMatch(/reused for up to a minute/iu);
    expect(page).not.toMatch(/up to an hour|the same hour/iu);
    expect(
      /A query is executed against the primary database and returns\.'/u.test(page),
      'the Postgres row dropped the reuse caveat and claims a query every time',
    ).toBe(false);
  });
});

describe('/business, enterprise admin controls are not underclaimed', () => {
  it('names the controls that ship, since the entitlement gates them rather than a contract', () => {
    const page = collapsed('app/business/page.tsx');
    expect(page).toMatch(/single sign-on/iu);
    expect(page).toMatch(/SCIM/u);
    expect(page).toMatch(/audit trail/iu);
    expect(page).toMatch(/retention/iu);
    expect(page).toMatch(/entitlement/iu);
  });

  it('does not call a shipped, entitlement-gated control a commitment', () => {
    const page = collapsed('app/business/page.tsx');
    for (const [label, pattern] of [
      ['identity and audit are commitments', /contract-scoped commitments/iu],
      ['controls are not self-serve', /rather than self-serve settings/iu],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(page), `page still claims: ${label}`).toBe(false);
    }
  });

  it('agrees with /enterprise, which states the same controls as built in', () => {
    expect(collapsed('app/enterprise/page.tsx')).toMatch(/built into the product/iu);
  });

  it('claims no control is live or seen working, because no enterprise run is recorded', () => {
    const enterprise = collapsed('app/enterprise/page.tsx');
    expect(enterprise).not.toMatch(/implemented and live/iu);
    expect(enterprise).toMatch(
      /We have not yet seen these controls working end to end in production\./u,
    );
    expect(collapsed('app/waitlist/page.tsx')).not.toMatch(/controls are live/iu);
  });
});

/**
 * What a workflow builds and what a user can download are different facts, and
 * this page is about the second one. An earlier pass read a release workflow,
 * saw macOS signed and notarized, and rewrote the page to list a notarized dmg
 * as published. Reasoning from the pipeline to the shelf is the mistake these
 * cases exist to stop, in either direction: the page types no publication
 * state for macOS and leaves it to the live release check it embeds. Since
 * D-2026-09-15-04 the desktop is the Electron app for macOS, so the page must
 * also stop describing the Tauri build and its Linux packages.
 */
describe('/desktop separates what is built from what is published', () => {
  it('signs and notarizes one macOS installer per architecture in the release workflow', () => {
    const workflow = readFileSync(
      join(REPO_ROOT, '.github', 'workflows', 'release-desktop-cloud.yml'),
      'utf8',
    );
    expect(workflow).toMatch(/electron-builder --mac --arm64 --x64/u);
    expect(workflow).toMatch(/scripts\/release\/verify-desktop-mac-release\.sh/u);
    expect(
      readFileSync(join(REPO_ROOT, 'scripts', 'release', 'verify-desktop-mac-release.sh'), 'utf8'),
    ).toMatch(/xcrun stapler validate/u);
  });

  it('describes the Electron app and never the Tauri build or its Linux packages', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/Electron shell/u);
    for (const [label, pattern] of [
      ['the Tauri engine', /Tauri/u],
      ['a Rust native app', /built in Rust/iu],
      ['a Linux package', /AppImage|\.deb|\.rpm|Linux x64/u],
      ['a published macOS asset', /Published package assets/u],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(page), `page claims: ${label}`).toBe(false);
    }
  });

  it('leaves the macOS publication state to the live release check instead of typing it', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/<DesktopDownloadAvailability \/>/u);
    expect(page).toMatch(/reports what that check finds for macOS right now/u);
    expect(page).not.toMatch(/not yet published|has not been published/iu);
    expect(page).not.toMatch(/macOS (?:build|app|installer) (?:is|has been) published/iu);

    expect(collapsed('app/download/use-desktop-release.ts')).toMatch(
      /fetch\('\/api\/releases\/desktop-cloud\/latest'/u,
    );
    const live = collapsed('app/download/DesktopDownloadAvailability.tsx');
    expect(live).toMatch(
      new RegExp(`No signed ${PRODUCT_NAMES.desktop} installer is available right now`, 'u'),
    );
  });

  it('shows the registry label on the landing Desktop cards and types no publication state', () => {
    const card = collapsed('features/marketing/components/MarketingLanding.tsx');
    expect(card).toMatch(
      /platforms: 'macOS, Apple silicon and Intel', status: SURFACE_STATUS\.desktop,/u,
    );
    expect(card).not.toMatch(/not yet published|has not been published/iu);
  });

  it('advertises computer use only as the macOS implementation supports it', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/Screen Recording and Accessibility/u);
  });

  it('keeps Windows stated as unpublished, which is still true', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/Windows[^']*not published/iu);
  });

  it('still gates every download on a verified signature', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/verifies a signed build/iu);
  });
});

describe('Desktop computer use is described by the prompts the runtime really shows', () => {
  const PAGES = [
    'app/desktop/page.tsx',
    'features/marketing/components/MarketingLanding.tsx',
    'lib/changelog-entries.ts',
  ];

  it('grants every screen step from one session prompt and asks again per app', () => {
    const runtime = (file: string) => repoText('apps', 'desktop', 'electron', 'runtime', file);

    expect(runtime('dispatcher.ts')).toMatch(
      /computer_click: \{ capability: 'computer\.use', reason: COMPUTER_USE_REASON \}/u,
    );
    expect(runtime('permissionManager.ts')).toMatch(
      /It lasts until you quit the app; there is no permanent grant from this prompt/u,
    );
    expect(runtime('applicationControl.ts')).toMatch(
      /It asks again before it touches any other app/u,
    );
    expect(runtime('computerUseSteps.ts')).toMatch(/title: 'Check this step'/u);
    expect(runtime('computerUseSession.ts')).toMatch(
      /globalShortcut\.register\(COMPUTER_USE_STOP_SHORTCUT, \(\) => \{\s*stopComputerUse\(\);/u,
    );
    expect(repoText('packages', 'contracts', 'local-runtime', 'src', 'computer-use.ts')).toMatch(
      /COMPUTER_USE_STOP_SHORTCUT = 'Escape'/u,
    );
  });

  it('states the session prompt, the per-app prompt and the stop key on /desktop', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/It asks each session and before each app, not at every step/u);
    expect(page).toMatch(/\$\{COMPUTER_USE_STOP_SHORTCUT\} stops it/u);
  });

  it('never says every step is approved, on any page that describes Desktop', () => {
    for (const file of PAGES) {
      expect(
        /one (?:approved )?step at a time|step by step/iu.test(collapsed(file)),
        `${file} still says each computer-use step is approved`,
      ).toBe(false);
    }
  });

  it('carries the same two prompts into the landing cards', () => {
    const page = collapsed('features/marketing/components/MarketingLanding.tsx');
    expect(page).toContain('computer use that asks each session and before each app');
    expect(page).toContain('Computer use on macOS, asked per session and per app');
    expect(collapsed('lib/changelog-entries.ts')).toContain(
      'computer use that asks before its first step each session and before each app it controls',
    );
  });
});

describe('public Local and BYOK claims follow the shipping Electron enforcement', () => {
  it('anchors the claim to the Desktop chat gate and the CLI behind local coding sessions, not to a shared premise in prose', () => {
    const config = repoText('apps', 'desktop', 'electron', 'config.ts');
    const dispatcher = repoText('apps', 'desktop', 'electron', 'runtime', 'dispatcher.ts');

    expect(config).toMatch(/Desktop chat has no Local mode/u);
    expect(dispatcher).toMatch(/localModels: false/u);
    expect(dispatcher).toMatch(/localMcp: localMcpAvailable\(\)/u);
    expect(dispatcher).toMatch(
      /if \(localInferenceCommands\.has\(command\)\) \{\s*return runtimeFailure\('unsupported-platform'/u,
    );
    expect(dispatcher).not.toContain('providers/setKey');

    const sessions = repoText(
      'apps',
      'desktop',
      'electron',
      'runtime',
      'developerSessionService.ts',
    );
    expect(sessions).toContain("'app-server'");
    expect(sessions).toMatch(/requestOrNull\(server, 'model\/list'/u);
    expect(repoText('apps', 'cli', 'src', 'model_reachability.rs')).toMatch(
      /"ollama" \| "lmstudio" => DeveloperSessionTrustMode::Local/u,
    );

    expect(repoText('apps', 'desktop', 'electron', 'runtime', 'developerAccountSync.ts')).toContain(
      "call('account/login', {})",
    );
    expect(repoText('apps', 'cli', 'src', 'app_server', 'account.rs')).toMatch(
      /pub fn save_device_grant[\s\S]*AuthStore::transaction_with_commit/u,
    );
    expect(repoText('apps', 'desktop', 'electron', 'runtime', 'runtimeEnvironment.ts')).toContain(
      "import { GUARD_LIFTING_ENVIRONMENT } from '@agiworkforce/local-runtime-contract';",
    );
    expect(
      repoText('packages', 'contracts', 'local-runtime', 'src', 'developer-sessions.ts'),
    ).toMatch(
      /export const GUARD_LIFTING_ENVIRONMENT: readonly string\[\] = \[[^\]]*'AGIWORKFORCE_NO_KEYRING'/u,
    );
    expect(repoText('apps', 'cli', 'src', 'secure_store.rs')).toContain(
      '!cfg!(test) && !cfg!(target_os = "linux") && !keyring_disabled()',
    );
  });

  it('states the same contract on the Desktop, Local, and BYOK pages', () => {
    expect(collapsed('app/desktop/page.tsx')).toMatch(
      /Desktop chat is cloud-only for inference, and Desktop takes no provider key/u,
    );
    expect(collapsed('app/desktop/page.tsx')).toMatch(/A local coding session runs the CLI/u);
    expect(collapsed('app/local/page.tsx')).toMatch(
      /Desktop chat takes no local-inference commands or provider keys/u,
    );
    for (const page of ['app/desktop/page.tsx', 'app/local/page.tsx']) {
      expect(collapsed(page), `${page} words Desktop as already released`).not.toMatch(
        /current public (Electron )?Desktop/iu,
      );
    }
    expect(collapsed('app/byok/page.tsx')).toMatch(
      /Desktop runs on your AGI account and takes no provider key/u,
    );
  });

  it('keeps the help sources free of the retired Desktop Local and Desktop BYOK story', () => {
    const help = [
      'content/support/byok-provider-keys.md',
      'content/support/desktop-and-cli.md',
      'content/support/getting-started.md',
      'content/support/install-desktop-and-mobile.md',
      'content/support/local-mode.md',
      'content/support/privacy-controls.md',
      'content/support/providers-and-models.md',
    ]
      .map(fileText)
      .join('\n');

    for (const [label, pattern] of [
      ['Desktop Local mode', /Desktop Local mode/iu],
      ['Desktop local-provider support', /Desktop supports (?:Ollama|LM Studio|llama\.cpp|vLLM)/iu],
      ['Desktop provider-key entry', /provider API key on Desktop/iu],
      ['the retired desktop master password', /desktop master password/iu],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(help), `help still advertises ${label}`).toBe(false);
    }

    expect(help).toMatch(
      /CLI implementation supports local inference through\s+Ollama and LM Studio/iu,
    );
    expect(help).not.toMatch(/released CLI/iu);
    expect(help).toMatch(/Desktop chat uses Cloud and Desktop does not accept\s+provider keys/iu);
  });

  it('keeps public pricing copy on the two CLI local runtimes', () => {
    const pricing = repoText('packages', 'ui', 'i18n', 'locales', 'en', 'pricing.json');
    expect(pricing).toMatch(/Local mode supports Ollama or LM Studio models/u);
    expect(pricing).toMatch(/\{\{surface\}\}: \{\{status\}\}/u);
    expect(pricing).not.toMatch(/released CLI|CLI today/u);
    expect(pricing).toMatch(/Local session files on disk/u);
    expect(pricing).not.toMatch(/Desktop runs (?:managed )?cloud/iu);
    expect(pricing).not.toMatch(/SQLite|llama\.cpp|vLLM|Desktop, CLI & VS Code/u);
    const page = rendered('app/pricing/page.tsx');
    expect(page).toMatch(
      /capabilityRow\('developer_surfaces', pricingDeveloperSurfaceNote\(t\)\)/u,
    );
    expect(page).toMatch(/<PlanComparisonTable[^>]*groups=\{comparisonGroups\}/u);
    expect(page).not.toMatch(/PlanComparisonStack/u);
  });

  it('keeps every translated pricing file free of the retired SQLite claim', () => {
    const localeRoot = join(REPO_ROOT, 'packages', 'ui', 'i18n', 'locales');
    for (const entry of readdirSync(localeRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pricing = readFileSync(join(localeRoot, entry.name, 'pricing.json'), 'utf8');
      expect(pricing, `${entry.name} pricing still claims CLI sessions use SQLite`).not.toMatch(
        /SQLite/u,
      );
    }
  });

  it('keeps privacy, terms, and trust copy on the executable CLI and Electron contract', () => {
    const publicContract = [
      'app/privacy/page.tsx',
      'app/privacy/india/page.tsx',
      'app/terms/page.tsx',
      'app/trust/page.tsx',
      'app/security/page.tsx',
      'app/subprocessors/page.tsx',
      'app/agent-permissions/page.tsx',
    ]
      .map(collapsed)
      .join('\n');

    expect(publicContract).toMatch(/from the CLI to Ollama or LM Studio on loopback/iu);
    expect(publicContract).not.toMatch(/released CLI/iu);
    expect(publicContract).toMatch(new RegExp(`Desktop chat and the web app use ${CLOUD}`, 'iu'));
    expect(publicContract).toMatch(/operating system credential store/iu);

    for (const [label, pattern] of [
      ['Desktop in the BYOK surface list', /desktop app, the CLI and the VS Code extension/iu],
      ['a Desktop or BYOK master password', /master password/iu],
      ['the retired Desktop SQLCipher store', /SQLCipher/iu],
      ['the retired local SQLite connector store', /stored in local SQLite/iu],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(publicContract), `public contract still claims ${label}`).toBe(false);
    }
  });

  it('keeps local MCP and browser-bridge copy on the Electron capability declaration', () => {
    const localRuntimeCopy = [
      'app/connectors/mcp-directory/page.tsx',
      'app/plugins/[id]/page.tsx',
      'app/api/connectors/route.ts',
      'features/plugins/server/directory/constants.ts',
      'features/connectors/data/connectors.ts',
      'lib/connectors/oauth-setup.ts',
      'lib/changelog-entries.ts',
      'app/integrations/page.tsx',
    ]
      .map(collapsed)
      .join('\n');

    expect(localRuntimeCopy).toMatch(/\. Desktop reports no local MCP capability/u);
    expect(localRuntimeCopy).toMatch(/The web app and Desktop neither list nor run them/u);
    expect(localRuntimeCopy).not.toMatch(/current public Desktop/iu);
    expect(localRuntimeCopy).toMatch(new RegExp(`Panel chat remains ${CLOUD}`, 'u'));
    expect(localRuntimeCopy).toMatch(/Connect it from the CLI instead/u);
    expect(localRuntimeCopy).not.toMatch(/released CLI/iu);

    for (const [label, pattern] of [
      ['local-process MCP on Desktop', /added from Desktop or the CLI/iu],
      ['plugin installation on Desktop', /desktop app or the CLI/iu],
      ['Desktop local-MCP settings', /Connect it from Desktop device settings/iu],
      ['Desktop device-local connector execution', /Desktop device runtime (?:runs|only)/iu],
      ['Desktop local MCP in the historical release note', /Desktop: official MCP registry/iu],
      ['Desktop model inference for the Chrome bridge', /Desktop runs the model/iu],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(localRuntimeCopy), `public copy still claims ${label}`).toBe(false);
    }
  });

  it('keeps current repository documentation on the same public Desktop contract', () => {
    const currentDocs = [
      'README.md',
      'docs/architecture/desktop.md',
      'docs/architecture/overview.md',
      'docs/architecture/execution-plan-contract.md',
      'audit/prior-audits/parity-implementation-matrix.md',
    ]
      .map((path) => repoText(...path.split('/')).replace(/\s+/gu, ' '))
      .join('\n');

    expect(currentDocs).toMatch(/Electron is the only public Desktop product/iu);
    expect(currentDocs).toMatch(
      /public Electron Desktop reports `localMcp: true` when its bundled CLI serves MCP/iu,
    );
    expect(currentDocs).toMatch(/released CLI supports BYOK/iu);

    for (const [label, pattern] of [
      [
        'the Tauri renderer as the public production shell',
        /Desktop production shell is `apps\/desktop\/src\/features\/v3/iu,
      ],
      ['the retained Tauri router as the public live router', /is the live desktop router/iu],
      ['Whisper.cpp as a public Desktop feature', /speech-to-text \(Whisper\.cpp\) on desktop/iu],
      ['a public Desktop MCP client', /an MCP client in desktop\/CLI/iu],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(currentDocs), `current documentation still claims ${label}`).toBe(false);
    }
  });
});

describe('/desktop and /web state connectors by the release switch', () => {
  it('reads the switch that locks every connector path', () => {
    expect(repoText('packages', 'contracts', 'types', 'src', 'connector-release.ts')).toMatch(
      /export const CONNECTOR_RELEASE_STATE: ConnectorReleaseState = '(?:released|coming_soon)';/u,
    );
  });

  it('branches the Desktop account sentence on the switch instead of typing connectors in', () => {
    const page = collapsed('app/desktop/page.tsx');
    expect(page).toMatch(/const ACCOUNT_CARRIES = connectorsReleased\(\) \?/u);
    expect(page).toMatch(/\$\{CONNECTORS_COMING_SOON_MESSAGE\}/u);
    expect(page).toMatch(/body: ACCOUNT_CARRIES/u);
  });

  it('does not list connectors among what Desktop adds on /web', () => {
    expect(collapsed('app/web/page.tsx')).not.toMatch(/Desktop adds[^.;]*connectors/iu);
  });
});

describe('a notify action lands on the form that takes the address', () => {
  const NOTIFY_PAGES = [
    'app/mobile/page.tsx',
    'app/vscode-extension/page.tsx',
    'app/get-started/page.tsx',
  ];

  it('keeps the form on /download and names its anchor once, in the registry action itself', () => {
    const registry = collapsed('lib/surface-status.ts');
    expect(registry).toMatch(/export const NOTIFY_FORM_ID = 'notify';/u);
    expect(registry).toMatch(
      /export const NOTIFY_CTA = \{ label: 'Get notified', href: `\/download#\$\{NOTIFY_FORM_ID\}`, \} as const;/u,
    );
    expect(existsSync(join(WEB_ROOT, 'app/download/notify-form.ts'))).toBe(false);

    const download = collapsed('app/download/DownloadSurfaces.tsx');
    expect(download).toMatch(/<Section id=\{NOTIFY_FORM_ID\}/u);
    expect(download).toMatch(/<PublicWaitlistForm source="other" ctaLabel=\{NOTIFY_CTA\.label\}/u);
  });

  it('scrolls /download to the section a link names once the page has replaced its loading state', () => {
    expect(collapsed('app/download/page.tsx')).toMatch(/<ScrollToHashTarget \/>/u);

    const landing = collapsed('app/download/ScrollToHashTarget.tsx');
    expect(landing).toMatch(/^'use client';/u);
    expect(landing).toMatch(
      /document\.getElementById\(window\.location\.hash\.slice\(1\)\)\?\.scrollIntoView\(\)/u,
    );
  });

  it('says what Get notified does wherever the closing section offers it first', () => {
    expect(collapsed('app/vscode-extension/page.tsx')).toMatch(
      /\$\{NOTIFY_CTA\.label\} takes you to the form on the download page, where you leave an email/u,
    );
  });

  it('points every Get notified control at that form rather than the top of /download', () => {
    for (const file of NOTIFY_PAGES) {
      const page = collapsed(file);
      expect(page, file).toMatch(/NOTIFY_CTA/u);
      expect(
        /href[=:]\s*["']\/download["'][^}]*Get notified|Get notified[^}]*href[=:]\s*["']\/download["']/u.test(
          page,
        ),
        `${file} sends Get notified to the top of /download`,
      ).toBe(false);
      expect(page, `${file} types the form address instead of reading NOTIFY_CTA`).not.toMatch(
        /\/download#notify/u,
      );
    }
    expect(collapsed('app/agi-code/page.tsx')).toMatch(/surfaceCta\('vscode'\), \]\}/u);
  });

  it('gives the notify-list surfaces a notify action first, not the Enterprise enquiry', () => {
    const vscode = collapsed('app/vscode-extension/page.tsx');
    expect(vscode).toMatch(
      /<Link href=\{NOTIFY_CTA\.href\} className="agi-fl-cta agi-fl-cta--primary">/u,
    );
    expect(vscode).toMatch(/ctas=\{\[ NOTIFY_CTA,/u);
    expect(vscode).not.toMatch(/Ask to be notified/u);
  });

  it('never tells a reader to request a preview no control offers', () => {
    expect(collapsed('app/agi-code/page.tsx')).not.toMatch(/request the preview/iu);
  });
});

describe('surface pages take their status label from the registry', () => {
  it('reads VS Code status in the hero and the closing section', () => {
    const vscode = collapsed('app/vscode-extension/page.tsx');
    expect(vscode).toContain('· {SURFACE_STATUS.vscode}</p>');
    expect(vscode).toContain('eyebrow={SURFACE_STATUS.vscode}');
    expect(vscode).not.toMatch(/· coming soon<|Coming soon ·|LAUNCH\.publicLabel/u);
  });

  it('shows a visible Chrome heading with one registry-owned install action', () => {
    const chrome = collapsed('app/chrome-extension/page.tsx');
    expect(chrome).toContain("const chromeCta = surfaceCta('chrome');");
    expect(chrome).toMatch(
      /<h1 id="agi-fl-chrome-hero-title" className="agi-fl-h1"> \{PRODUCT_COPYRIGHT_NAME\} for Chrome <\/h1>/u,
    );
    expect(chrome.match(/href=\{chromeCta\.href\}/gu)).toHaveLength(1);
    expect(chrome).toMatch(
      /<Link href=\{chromeCta\.href\} className="agi-fl-cta agi-fl-cta--primary"> \{chromeCta\.label\}/u,
    );
    expect(chrome).not.toMatch(/See Desktop|Get Started|NOTIFY_CTA|Coming soon/u);
  });

  it('leads with an install, open and pin sequence when Chrome is available', () => {
    const chrome = collapsed('app/chrome-extension/page.tsx');
    expect(chrome).toContain("{isReleased('chrome') && (");
    expect(chrome).toMatch(
      /const INSTALL_STEPS = \[[^\]]*Install the extension[^\]]*Open the side panel[^\]]*Pin it for later/u,
    );
    const install = chrome.indexOf('aria-labelledby="agi-fl-chrome-install-title"');
    expect(install).toBeGreaterThan(0);
    expect(install).toBeLessThan(chrome.indexOf('aria-labelledby="agi-fl-chrome-arch-title"'));
  });

  it('heads no closing section with the launch-date label beside a registry status', () => {
    const mobile = collapsed('app/mobile/page.tsx');
    expect(mobile).toContain('· {SURFACE_STATUS.mobile} </p>');
    expect(mobile).toContain('eyebrow={SURFACE_STATUS.mobile}');

    for (const file of ['app/mobile/page.tsx', 'app/agi-code/page.tsx', 'app/cli/page.tsx']) {
      expect(collapsed(file), file).not.toMatch(/eyebrow=\{LAUNCH\.publicLabel\}/u);
    }
  });

  it('lets the live release lookup overrule the registry label on /cli', () => {
    const lookup = collapsed('app/cli/CliInstallCommand.tsx');
    expect(lookup).toMatch(
      /release\.state === 'published' \? RELEASE_PUBLISHED_LABEL : SURFACE_STATUS\.cli/u,
    );
    const page = collapsed('app/cli/page.tsx');
    expect(page).toMatch(new RegExp(`${PRODUCT_NAMES.cli} · <CliReleaseStatus \\/>`, 'u'));
    expect(page).not.toMatch(/eyebrow">\{SURFACE_STATUS\.cli\}|eyebrow=\{SURFACE_STATUS\.cli\}/u);
  });

  it('keeps the /download labels in the registry and prints no ledger prose about them', () => {
    const page =
      collapsed('app/download/page.tsx') + collapsed('app/download/DownloadSurfaces.tsx');
    expect(page).not.toMatch(/Every label here reads one status list we update by hand/u);
    expect(page).not.toMatch(/check the stable channel live/u);
    expect(page).not.toMatch(/same release registry as the footer/u);
    expect(fileText('lib/surface-status.ts')).toMatch(/export const SURFACE_STATUS = \{/u);
  });
});

describe(`/cli and /agi-code, ${CLOUD} on the developer surfaces is a paid-plan capability`, () => {
  it('gates the CLI and VS Code on developer_surfaces, which Free and Basic do not hold', () => {
    for (const surface of ['cli', 'vscode'] as const) {
      expect(getCloudChatSurfaceCapability(surface)).toBe('developer_surfaces');
      expect(canUseManagedCloudChatSurface('free', surface)).toBe(false);
      expect(canUseManagedCloudChatSurface('basic', surface)).toBe(false);
      expect(canUseManagedCloudChatSurface('pro', surface)).toBe(true);
    }
  });

  it('names the plans from the catalog and never calls these surfaces open by default', () => {
    for (const file of ['app/cli/page.tsx', 'app/agi-code/page.tsx']) {
      const page = collapsed(file);
      expect(page, file).toMatch(/billingPlanCapabilityPlanLabels\('developer_surfaces'\)/u);
      expect(page, file).toMatch(/included with \$\{DEVELOPER_SURFACE_PLANS\}/u);
      expect(
        /open by default/iu.test(page),
        `${file} calls CLI managed cloud open by default`,
      ).toBe(false);
    }
  });
});

describe('/cli, no subcommand the binary refuses to expose', () => {
  it('does not advertise an agi cloud command', () => {
    const page = collapsed('app/cli/page.tsx');
    expect(
      /\bagi cloud\b(?! command)/u.test(page),
      'page advertises an agi cloud command the binary does not define',
    ).toBe(false);
  });

  it('matches the guard in the binary that keeps the command unexposed', () => {
    const lib = readFileSync(join(REPO_ROOT, 'apps', 'cli', 'src', 'lib.rs'), 'utf8');
    expect(lib).toMatch(/cli_does_not_advertise_an_unimplemented_cloud_task_surface/u);
  });

  it('says where managed runs go instead', () => {
    expect(collapsed('app/cli/page.tsx')).toMatch(/managed runs use the normal model path/iu);
  });
});

describe('/get-started, a bare agi login is the managed-cloud sign-in, not a BYOK key paste', () => {
  it('reads the default login provider out of the binary', () => {
    const auth = readFileSync(join(REPO_ROOT, 'apps', 'cli', 'src', 'auth.rs'), 'utf8');
    expect(auth).toMatch(
      /fn is_agiworkforce_login_provider[\s\S]{0,160}matches!\(provider, None \| Some\("agi"\) \| Some\("agiworkforce"\)\)/u,
    );
    expect(auth).toMatch(
      /is_agiworkforce_login_provider\(provider\) \{\s*return login_agiworkforce\(\)/u,
    );
    expect(auth).toMatch(
      /is_api_key_provider\(pid\) \{\s*interactive_api_key_login_for_provider\(pid\)/u,
    );
  });

  it('names the provider argument and the store the key lands in', () => {
    const auth = repoText('apps', 'cli', 'src', 'auth.rs');
    const secureStore = repoText('apps', 'cli', 'src', 'secure_store.rs');
    expect(secureStore).toMatch(/std::env::var\("AGIWORKFORCE_NO_KEYRING"\)/u);
    expect(secureStore).toMatch(/!cfg!\(target_os = "linux"\) && !keyring_disabled\(\)/u);
    expect(auth).toMatch(
      /if !crate::secure_store::uses_keychain\(\) \{[\s\S]{0,350}write_owner_only_file\(&path, &data\)/u,
    );
    expect(auth).toContain('save_keyring_auth(&OsKeyring::for_config_root()?, &path, self)');
    const page = collapsed('app/get-started/page.tsx');
    expect(page).toMatch(/agi login &lt;provider&gt;/u);
    expect(page).toContain(
      'saved to the OS credential store except on Linux or when AGIWORKFORCE_NO_KEYRING disables the keyring',
    );
    expect(page).toContain('files in the CLI configuration directory');
    expect(page).toMatch(
      new RegExp(`bare(?:\\{' '\\})?\\s+<code>agi login<\\/code> signs into ${CLOUD}`, 'iu'),
    );
    expect(page).toMatch(/agi login anthropic/u);
  });

  it('never offers a bare agi login as the way to paste a provider key', () => {
    const page = collapsed('app/get-started/page.tsx');
    for (const [label, pattern] of [
      ['bare agi login pastes a provider key', /<code>agi login<\/code>\. Paste/u],
      ['the key is merely encrypted on device', /Encrypted on device/iu],
      [
        'the byok transcript line is a bare agi login',
        /# byok:[^}]*\}, \{ kind: 'cmd', text: 'agi login' \}/u,
      ],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(page), `page still claims: ${label}`).toBe(false);
    }
  });
});

describe('/get-started, desktop availability matches the release pipeline', () => {
  it('requires Apple signing and notarization in the desktop release workflow', () => {
    const workflow = readFileSync(
      join(REPO_ROOT, '.github', 'workflows', 'release-desktop-cloud.yml'),
      'utf8',
    );
    expect(workflow).toMatch(/build-macos:/u);
    expect(workflow).toMatch(/scripts\/release\/verify-desktop-mac-release\.sh/u);
    expect(
      readFileSync(join(REPO_ROOT, 'scripts', 'release', 'verify-desktop-mac-release.sh'), 'utf8'),
    ).toMatch(/codesign --verify --deep --strict/u);
  });

  it('states the signature gate and keeps both unpublished platforms unpublished', () => {
    const page = collapsed('app/get-started/page.tsx');
    expect(page).toMatch(/signed and notarized by the release job/iu);
    // The distinction the page has to keep: notarized in the pipeline is not
    // the same as downloadable. Whether a macOS asset is published is read live
    // by /download, so this page types neither answer.
    expect(page).toMatch(
      /The download page checks that live and shows whether an installer is available for your Mac/u,
    );
    expect(page).not.toMatch(
      /has not been published yet|no signed release has been published yet/iu,
    );
    expect(page).toMatch(/release API verifies that platform's signature/iu);
    expect(page).toMatch(/Windows installers have not been published/iu);
  });

  it('does not tell a reader every platform but Linux is unsigned', () => {
    const page = collapsed('app/get-started/page.tsx');
    expect(
      /other platforms are not yet signed/iu.test(page),
      'page still claims macOS desktop builds are unsigned',
    ).toBe(false);
  });
});

describe('/get-started, local and BYOK surfaces are stated with their release state', () => {
  it('ties Local and BYOK to the CLI through the registry and keeps Desktop out of them', () => {
    const page = collapsed('app/get-started/page.tsx');
    expect(
      /Local and BYOK run on Desktop/u.test(page),
      'page claims BYOK runs on Desktop, which runs on the AGI account and takes no key',
    ).toBe(false);
    expect(
      /Local and BYOK run on the CLI today/u.test(page),
      'page calls the CLI a path that runs today while the registry says it is unreleased',
    ).toBe(false);
    expect(page).toMatch(
      /Local and BYOK run on the CLI, which is \$\{SURFACE_STATUS\.cli\.toLowerCase\(\)\}/u,
    );
    expect(page).toMatch(/VS Code BYOK is \$\{SURFACE_STATUS\.vscode\.toLowerCase\(\)\}/u);
  });
});

describe('/get-started leads with the surface a visitor can use now', () => {
  const page = rendered('app/get-started/page.tsx');
  const nav = rendered('features/marketing/components/system/nav.ts');

  it('offers Try chat as the first hero action, on the shared web entry', () => {
    expect(nav).toMatch(/WEB_ENTRY_HREF = '\/login\?redirectTo=%2F'/u);
    expect(page).toMatch(
      new RegExp(`ctas=\\{\\[\\s*\\{ href: WEB_ENTRY_HREF, label: 'Try chat' \\}`, 'u'),
    );
  });

  it('puts the Web action before any CLI link and before the CLI transcript', () => {
    const webAction = page.indexOf(`label: 'Try chat'`);
    const cliLinks = [...page.matchAll(/href[=:]\s*["']\/cli["']/gu)].map((m) => m.index ?? -1);
    const transcript = page.indexOf('lines={CLI_PREVIEW_TRANSCRIPT}');

    expect(webAction).toBeGreaterThan(-1);
    expect(cliLinks.length).toBeGreaterThan(0);
    expect(transcript).toBeGreaterThan(-1);
    for (const index of cliLinks) expect(index).toBeGreaterThan(webAction);
    expect(transcript).toBeGreaterThan(webAction);
  });

  it('sends the reader to the live CLI release check before showing its commands', () => {
    expect(collapsed('app/cli/CliInstallCommand.tsx')).toMatch(
      /fetch\('\/api\/releases\/cli\/latest'/u,
    );
    const prerequisite = collapsed('app/get-started/page.tsx').indexOf(
      'the CLI page shows the install command only once a signed release is published',
    );
    const transcript = collapsed('app/get-started/page.tsx').indexOf(
      'lines={CLI_PREVIEW_TRANSCRIPT}',
    );
    expect(prerequisite).toBeGreaterThan(-1);
    expect(transcript).toBeGreaterThan(prerequisite);
  });

  it('gives Mobile, Chrome and VS Code their own registry-read rows', () => {
    expect(page).toMatch(/\{ id: 'mobile', detail:/u);
    expect(page).toMatch(/\{ id: 'chrome', detail:/u);
    expect(page).toMatch(/\{ id: 'vscode', detail:/u);
    expect(page).toMatch(/\{SURFACE_STATUS\[surface\.id\]\}/u);
    expect(
      /name="Mobile, Chrome, and VS Code"/u.test(page),
      'page still folds three surfaces into one row',
    ).toBe(false);
  });
});

describe('/docs, the Chrome card names the route the panel actually answers on', () => {
  it(`agrees with /chrome-extension, which was corrected to name ${CLOUD}`, () => {
    const chrome = collapsed('app/chrome-extension/page.tsx');
    expect(chrome).toMatch(new RegExp(`Chat answers come back from ${CLOUD}`, 'iu'));
    expect(chrome).toMatch(/the Desktop bridge is an optional local handoff/iu);
  });

  it(`says the panel answers from ${CLOUD} and pairing is optional`, () => {
    const page = collapsed('app/docs/page.tsx');
    expect(page).toMatch(new RegExp(`Answers come back from ${CLOUD}`, 'iu'));
    expect(page).toMatch(/pairing Desktop is an optional local road/iu);
  });

  it('never puts the panel chat work on the paired Desktop', () => {
    const page = collapsed('app/docs/page.tsx');
    expect(
      /paired Desktop handles the real work/iu.test(page),
      'page still routes extension chat through the paired Desktop',
    ).toBe(false);
  });
});

describe('/support chrome-extension, managed chat is on every cloud plan', () => {
  const plans = Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[];
  const cloudPlans: BillingPlanTier[] = plans.filter(
    (plan) => !isLocalOnlyPlanTier(plan) && !isByokPlanTier(plan),
  );

  it('gives the Chrome side panel managed chat on every cloud plan, Free included', () => {
    expect(cloudPlans).toContain('free');
    for (const plan of cloudPlans) {
      expect(canUseManagedCloudChatSurface(plan, 'chrome'), plan).toBe(true);
    }
    for (const plan of plans.filter((candidate) => !cloudPlans.includes(candidate))) {
      expect(canUseManagedCloudChatSurface(plan, 'chrome'), plan).toBe(false);
    }
  });

  it('gates and meters Chrome chat under the same capability as web chat', () => {
    expect(getCloudChatSurfaceCapability('chrome')).toBe(getCloudChatSurfaceCapability('web'));
    for (const plan of plans) {
      expect(canUseManagedCloudChatSurface(plan, 'chrome'), plan).toBe(
        canUseManagedCloudChatSurface(plan, 'web'),
      );
    }
  });

  it('no longer sells Chrome managed cloud as a higher-tier feature', () => {
    const article = collapsed('content/support/chrome-extension.md');
    expect(article).toContain(
      'Managed chat in the Chrome side panel works on every cloud plan, {{PLAN.free}} included',
    );
    expect(article).not.toMatch(/all run on your AGI account/u);
    expect(/higher paid tiers/iu.test(article)).toBe(false);
  });
});

describe('/about, the colophon names every face the page is set in', () => {
  it('sets the company pages in the body face, headings included', () => {
    const globals = readFileSync(join(WEB_ROOT, 'app', 'globals.css'), 'utf8');
    expect(globals).toMatch(/--agi-font: var\(--font-geist-sans\)/u);
    const company = readFileSync(
      join(WEB_ROOT, 'features', 'marketing', 'components', 'pages', 'company', 'company.css'),
      'utf8',
    );
    expect(company).toMatch(/--agi-font-display: var\(--agi-font\);/u);
    expect(company).not.toMatch(/--agi-font-mono|--font-newsreader|--font-jetbrains/u);
    expect(collapsed('app/about/page.tsx')).toContain('className="agi-ds-page agi-co"');
  });

  it('names Geist and no face the page does not render', () => {
    const page = collapsed('app/about/page.tsx');
    expect(page).toContain("{ label: 'Set in', value: 'Geist' }");
    expect(
      /Newsreader|JetBrains Mono/u.test(page),
      'colophon names a face no text on the page is set in',
    ).toBe(false);
  });
});

/**
 * Second pass over the product surfaces, for the same reason as the block
 * above: the flagship rewrite carried claims across that no code backs. Two
 * rules the cases below encode, both learned the expensive way.
 *
 * A pipeline is not a shelf. `release-desktop.yml` builds macOS, and no macOS
 * asset has ever been published; `apps/extension-vscode` is a complete
 * extension, and no VSIX has ever been published either. `gh release view
 * <tag> --json assets` is the only thing that settles an availability claim.
 *
 * A value that exists is not a value a reader sees. `answeredByLabel` is
 * computed on every assistant turn, and it renders inside the More-actions
 * dropdown, not under the reply, so "a receipt under every reply" was false
 * while the receipt code was right there.
 */

function fileText(relativePath: string): string {
  return readFileSync(join(WEB_ROOT, relativePath), 'utf8');
}

function repoText(...segments: string[]): string {
  return readFileSync(join(REPO_ROOT, ...segments), 'utf8');
}

function canonicalSupportUrl(path: string): string {
  return new URL(path, CANONICAL_SITE_URL).href;
}

describe('/byok, VS Code is named with the release state it actually has', () => {
  it('reads VS Code as coming soon out of the shared surface table', () => {
    const constants = fileText('lib/surface-status.ts');
    expect(constants).toMatch(/vscode: COMING_SOON_LABEL/u);
    expect(constants).toMatch(/COMING_SOON_LABEL = 'Coming soon'/u);
  });

  it('takes each release state from the shared surface table on /byok and /help', () => {
    const page = collapsed('app/byok/page.tsx');
    const help = collapsed('app/help/page.tsx');
    for (const [route, text] of [
      ['/byok', page],
      ['/help', help],
    ] as const) {
      expect(
        /The CLI has a published release/u.test(text),
        `${route} states a CLI release in its own words, and the surface table says it is unreleased`,
      ).toBe(false);
    }
    expect(page).toMatch(/value: `\$\{SURFACE_STATUS\.cli\}\./u);
    expect(page).toMatch(/value: `\$\{SURFACE_STATUS\.vscode\}\./u);
    expect(help).toMatch(
      /provider keys on \$\{BYOK_SURFACES\.label\}\. \$\{BYOK_SURFACES\.availability\}/u,
    );
  });

  it('never titles the page as if VS Code took keys today', () => {
    const page = collapsed('app/byok/page.tsx');
    expect(
      /bring your own keys to Desktop, CLI, and VS Code/u.test(page),
      'page titles VS Code as a surface that accepts keys today, and no VSIX is published',
    ).toBe(false);
  });
});

describe('/byok, custody names the store each runtime really writes to', () => {
  it('states the implemented CLI storage exceptions rather than a universal keyring promise', () => {
    const auth = repoText('apps', 'cli', 'src', 'auth.rs');
    const secureStore = repoText('apps', 'cli', 'src', 'secure_store.rs');
    expect(auth).toMatch(/const AUTH_KEYRING_SERVICE: &str = "com\.agiworkforce\.cli\.auth";/u);
    expect(secureStore).toMatch(/std::env::var\("AGIWORKFORCE_NO_KEYRING"\)/u);
    expect(secureStore).toMatch(/!cfg!\(target_os = "linux"\) && !keyring_disabled\(\)/u);
    expect(auth).toMatch(
      /if !crate::secure_store::uses_keychain\(\) \{[\s\S]{0,350}write_owner_only_file\(&path, &data\)/u,
    );
    expect(auth).toContain('save_keyring_auth(&OsKeyring::for_config_root()?, &path, self)');
    const page = collapsed('app/byok/page.tsx');
    expect(page).toContain('except on Linux or when AGIWORKFORCE_NO_KEYRING disables the keyring');
    expect(page).toContain('files in the CLI configuration directory');
    expect(page).not.toMatch(
      /One OS-keyring entry per provider|on-disk index keeps provider names only/u,
    );
  });

  it('follows VS Code provider entry through the connected CLI runtime to the same auth store', () => {
    const capability = repoText(
      'apps',
      'extension-vscode',
      'src',
      'features',
      'surfaces',
      'capabilityManagement.ts',
    );
    const runtime = repoText(
      'apps',
      'extension-vscode',
      'src',
      'integrations',
      'localRuntimeClient.ts',
    );
    const host = repoText('apps', 'cli', 'src', 'app_server', 'developer_host.rs');
    expect(capability).toMatch(/async function setProviderKey\([\s\S]{0,850}'providerKeysSet'/u);
    expect(runtime).toMatch(
      /async setProviderKey\([\s\S]{0,350}connection.request\('providers\/setKey', \{ provider, apiKey \}\)/u,
    );
    expect(host).toMatch(
      /async fn set_provider_key\([\s\S]{0,450}crate::auth::save_api_key\(&params.provider, &params.api_key\)/u,
    );
    const page = collapsed('app/byok/page.tsx');
    expect(page).toContain(
      'Provider-key management requires a connected local CLI runtime and delegates key storage to that runtime',
    );
    expect(page).not.toMatch(
      /key added to the CLI is unknown to VS Code|extension hands the key to the editor/u,
    );
  });

  it('distinguishes the AGI account SecretStorage entry from provider-key management', () => {
    expect(repoText('apps', 'extension-vscode', 'src', 'utils', 'api.ts')).toMatch(
      /secrets\.store\(SECRET_KEY, apiKey\)/u,
    );
    expect(repoText('apps', 'extension-vscode', 'src', 'utils', 'api.ts')).toContain(
      "const SECRET_KEY = 'agiWorkforce.apiKey';",
    );
    expect(repoText('apps', 'extension-vscode', 'src', 'core', 'commandSetup.ts')).toContain(
      'Enter your ${PRODUCT_BRAND} API key. It will be stored in VS Code SecretStorage',
    );
    expect(collapsed('app/byok/page.tsx')).toContain(
      'VS Code stores its separate AGI account API key in SecretStorage',
    );
  });

  it('keeps Desktop on its AGI account without inventing a storage rationale', () => {
    const page = collapsed('app/byok/page.tsx');
    expect(page).toMatch(/Desktop runs on your AGI account and takes no provider key/u);
    expect(page).toContain('{BYOK_SURFACES.exclusion}');
    expect(page).not.toMatch(/nowhere private to put a key/u);
    expect(
      /Desktop encrypts the key into its local settings database/u.test(page),
      'page still describes the Tauri key vault',
    ).toBe(false);
  });

  it('never puts all three keys in a platform credential store', () => {
    const page = collapsed('app/byok/page.tsx');
    for (const [label, pattern] of [
      ['every runtime uses a platform credential store', /its own platform credential store/u],
      ['custody is the platform-provided store', /the credential store its own platform provides/u],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(page), `page still claims: ${label}`).toBe(false);
    }
  });

  it('does not claim unverified self-hosted Settings custody or universal transport secrecy', () => {
    const page = collapsed('app/byok/page.tsx');
    expect(page).not.toMatch(
      /label: 'Self-hosted'|value stays server-side|Presence is all that is ever reported/u,
    );
    expect(page).not.toMatch(
      /AGI Cloud never sees|never held by AGI|traffic goes direct to your provider/u,
    );
    expect(page).toMatch(/<h1[^>]*>\s*Bring your own provider keys\./u);
  });

  it('uses the verified key guide and CLI commands instead of a private provider-env inventory', () => {
    const commands = repoText('apps', 'cli', 'src', 'lib.rs');
    const auth = repoText('apps', 'cli', 'src', 'auth.rs');
    expect(commands).toMatch(/Login \{[\s\S]{0,350}provider: Option<String>/u);
    expect(commands).toMatch(/Command::AuthStatus => \{[\s\S]{0,150}auth::auth_status\(\)/u);
    expect(auth).toMatch(
      /is_api_key_provider\(pid\) \{\s*interactive_api_key_login_for_provider\(pid\)/u,
    );
    expect(auth).toMatch(
      /dialoguer::Password::new\(\)[\s\S]{0,500}save_auth_entry\(provider.id, AuthEntry::ApiKey \{ key \}\)/u,
    );
    const start = auth.indexOf('pub fn auth_status()');
    const end = auth.indexOf('/// Core status logic', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(auth.slice(start, end)).toContain('let store = AuthStore::load()?;');
    expect(auth.slice(start, end)).toContain('let results = auth_status_from_store(');
    const page = collapsed('app/byok/page.tsx');
    expect(page).toContain('href="/help/byok-provider-keys"');
    expect(page).toContain("label: 'agi login <provider>'");
    expect(page).toContain("label: 'agi auth-status'");
    expect(page).toContain(
      'Reports stored credentials; it does not validate the key with the provider',
    );
    expect(page).not.toMatch(
      /BYOK_PROVIDERS|SELF_HOSTED_KEY_PROVIDERS|provider env vars|href="\/docs\/byok-env"/u,
    );
  });

  it(`keeps ${CLOUD} account authentication separate without a blanket billing promise`, () => {
    const dispatch = repoText('apps', 'cli', 'src', 'models', 'provider_dispatch.rs');
    const resolver = dispatch.indexOf('fn resolve_key');
    const start = dispatch.indexOf('Provider::ManagedCloud => {', resolver);
    const end = dispatch.indexOf('Provider::Ollama(OllamaMode::Local) =>', start);
    expect(resolver).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(resolver);
    expect(end).toBeGreaterThan(start);
    const managed = dispatch.slice(start, end);
    expect(managed).toContain('let token = crate::tier_cache::load_jwt();');
    expect(managed).toContain('Ok(token)');
    expect(managed).not.toMatch(/resolve_config_env_auth_key|auth_store_api_key/u);
    const page = collapsed('app/byok/page.tsx');
    expect(page).toContain(
      `CLI ${CLOUD} requests require an AGI account token rather than a saved provider API key`,
    );
    expect(page).not.toMatch(/You pay the provider at its own rates/u);
  });
});

describe('/web, the browser surface has one route and it is managed cloud', () => {
  it('reads the single trust mode the web chat route stamps on every turn', () => {
    const routing = fileText('lib/server/managed-cloud-routing/routing-request.ts');
    expect(routing).toMatch(/export const MANAGED_CLOUD_TRUST_MODE = 'managed_cloud';/u);
    expect(fileText('lib/marketing-constants.ts')).toMatch(
      /exclusion: 'Web, Mobile, Desktop and Chrome do not accept provider keys\.'/u,
    );
    expect(fileText('lib/marketing-constants.ts')).not.toMatch(/each runs on your AGI account/u);
  });

  it('never counts more than one route, with or without a numbers band', () => {
    const page = collapsed('app/web/page.tsx');
    const routeCounts = [...page.matchAll(/value: '([^']+)', label: 'routes?\b[^']*'/gu)].map(
      (match) => match[1],
    );
    for (const count of routeCounts) expect(count).toBe('1');
    expect(page).not.toMatch(/\b(?:two|three|four|[2-9]|\d{2,}) routes\b/iu);
    expect(page).toMatch(new RegExp(`${PRODUCT_NAMES.chat} uses ${CLOUD.toLowerCase()}`, 'u'));
  });

  it('never offers Local or BYOK as a route of the browser surface', () => {
    const page = collapsed('app/web/page.tsx');
    for (const [label, pattern] of [
      ['the browser has three routes', /routes: Local, BYOK, Cloud/u],
      ['the browser runs on your provider key', /providers on your key/u],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(page), `page still claims: ${label}`).toBe(false);
    }
  });
});

describe('/web, the served-by label is stated where the code renders it', () => {
  it('renders the answering model inside the message actions menu', () => {
    const bubble = collapsed('features/chat/components/messages/MessageBubble.tsx');
    expect(bubble).toMatch(/const answeredByModelId = !isUser \?/u);
    expect(bubble).toMatch(
      /<DropdownMenuLabel[\s\S]{0,900}\{answeredByLabel && \( <span className="block truncate">\{answeredByLabel\}<\/span> \)\}/u,
    );
  });

  it('gates the inline receipt line on Auto having moved off the pin', () => {
    const bubble = collapsed('features/chat/components/messages/MessageBubble.tsx');
    expect(bubble).toMatch(
      /\{!isUser && !message\.isStreaming && modelEscalation && \( <p data-testid="model-escalation-receipt"/u,
    );
  });

  it('marks a move only when the turn asked for Auto and the chat had a model to move off', () => {
    const processor = collapsed('app/api/llm/v1/chat/completions/lib/request-processor.ts');
    expect(processor).toMatch(
      /if \(!isAutoModeModelId\(requestedModel\) \|\| !priorModelKey\) \{ return \{ movedFromModel: null, movedReason: null \}; \}/u,
    );
    expect(processor).toMatch(
      /return \{ movedFromModel: priorModelKey, movedReason: routeDecision\.reason \?\? null \};/u,
    );
  });

  it('names the actions menu and the condition the inline receipt has', () => {
    const page = collapsed('app/web/page.tsx');
    expect(page).toMatch(/names the model that answered it in its actions menu/u);
    expect(page).toMatch(
      /On Auto a chat keeps the model it started on, and when Auto moves it to another, that reply shows a receipt line/u,
    );
    expect(page).not.toMatch(/Auto (?:changes|left|leaves|overrides) the model you pinned/iu);
  });

  it('never promises a receipt under every reply, on any page that describes the web app', () => {
    for (const file of [
      'app/web/page.tsx',
      'app/features/page.tsx',
      'features/marketing/components/MarketingLanding.tsx',
    ]) {
      const page = collapsed(file);
      for (const [label, pattern] of [
        ['a served-by receipt under every reply', /served-by receipt under every reply/u],
        ['a receipt on every reply', /Receipt · on every reply/u],
        ['the reply itself names its route', /the reply names the route that served it/u],
        ['a route named on every reply', /route (?:is )?(?:named|printed) on every reply/u],
      ] as ReadonlyArray<readonly [string, RegExp]>) {
        expect(pattern.test(page), `${file} still claims: ${label}`).toBe(false);
      }
    }
  });
});

describe('/plugins, a declared pack is never given an install command', () => {
  it('builds an install command only from a published distribution', () => {
    const detail = collapsed('app/plugins/[id]/page.tsx');
    expect(detail).toMatch(/const installCommand = installable && entry\.distribution/u);
  });

  it('says a declared pack prints no command', () => {
    const page = collapsed('app/plugins/page.tsx');
    expect(page).toMatch(/prints none, because there is nothing published to install yet/u);
  });

  it('never sends a reader to a command a declared pack does not carry', () => {
    const page = collapsed('app/plugins/page.tsx');
    expect(
      /The rest are installed from the desktop app or the CLI with the command shown on the pack/u.test(
        page,
      ),
      'page still claims every non-web pack shows an install command',
    ).toBe(false);
  });
});

describe('/vscode-extension and /solutions keep VS Code unpublished', () => {
  it('has a complete extension in the tree, which is not the same as a published VSIX', () => {
    expect(repoText('apps', 'extension-vscode', 'src', 'utils', 'api.ts')).toMatch(
      /vscode\.SecretStorage/u,
    );
    expect(fileText('lib/surface-status.ts')).toMatch(/vscode: COMING_SOON_LABEL/u);
  });

  it('says plainly that no VSIX has been published', () => {
    expect(collapsed('app/vscode-extension/page.tsx')).toMatch(/No VSIX has been published yet/u);
  });

  it('never presents the preview build as the shipped thing', () => {
    expect(
      /Here's what works today/u.test(collapsed('app/vscode-extension/page.tsx')),
      'page still presents an unpublished preview as what works today',
    ).toBe(false);
  });

  it(`keeps the solutions index on the registry for the release state of ${PRODUCT_NAMES.code}`, () => {
    const page = collapsed('app/solutions/page.tsx');
    expect(page).toMatch(/The agi binary, and the VS Code extension/u);
    expect(page).toMatch(/\$\{BYOK_SURFACES\.availability\}/u);
    expect(page).not.toMatch(/released agi binary/iu);
    expect(
      /The agi binary and the VS Code extension that spawns it over stdio/u.test(page),
      'solutions index still lists the unpublished extension as a route you can take today',
    ).toBe(false);
  });
});

/**
 * Pre-release claim audit, 2026-09-12: /changelog and /contact-sales.
 *
 * A changelog is the one page a reader trusts to be literal, so each entry is
 * pinned to the artefact that settles it. Three of them were not:
 *
 * - The 2026-09-05 entry repeated "a served-by receipt on every reply", the
 *   exact phrasing the /web guard above already bans. The label renders in the
 *   message actions menu.
 * - The CLI v1.0 entry advertised a Homebrew tap and a tested install.sh.
 *   siddharthanagula3/homebrew-tap is private, and install.sh refuses to
 *   install without SHA256SUMS plus its sigstore bundle, neither of which is
 *   published on v-cli-1.0.0 (five archives, nothing else).
 * - The desktop entry read "desktop with release signing". release-desktop.yml
 *   builds and verifies signatures; no published release carries one.
 *
 * And /contact-sales listed dedicated capacity among the shipped Enterprise
 * controls while /faq lists it among what is not built, and called retention
 * enforcement shipped when the owner has to turn it on.
 */

describe('/changelog, the served-by line names where the code renders it', () => {
  it('renders the answering model inside the message actions menu', () => {
    const bubble = collapsed('features/chat/components/messages/MessageBubble.tsx');
    expect(bubble).toMatch(/const answeredByModelId = !isUser \?/u);
    expect(bubble).toMatch(
      /<DropdownMenuLabel[\s\S]{0,900}\{answeredByLabel && \( <span className="block truncate">\{answeredByLabel\}<\/span> \)\}/u,
    );
  });

  it('dates the entry to the menu the label lives in', () => {
    expect(collapsed('lib/changelog-entries.ts')).toMatch(
      /the model that answered a reply named in that reply's actions menu/u,
    );
  });

  it('never re-announces a receipt under every reply', () => {
    const entries = collapsed('lib/changelog-entries.ts');
    for (const [label, pattern] of [
      ['a served-by receipt on every reply', /served-by receipt on every reply/u],
      ['a receipt under every reply', /receipt under every reply/u],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(entries), `changelog still claims: ${label}`).toBe(false);
    }
  });
});

describe('/changelog, CLI v1.0 promises no install route the release cannot serve', () => {
  it('reads the provenance gate install.sh actually enforces', () => {
    const installer = repoText('apps', 'web', 'public', 'install.sh');
    expect(installer).toMatch(/releases\/download\/\$\{version\}\/SHA256SUMS/u);
    expect(installer).toMatch(
      /Release signature metadata is missing; refusing to install unverified bytes/u,
    );
  });

  it('says why neither install route reached that release, now that the release is gone', () => {
    const entries = collapsed('lib/changelog-entries.ts');
    expect(entries).toMatch(/the Homebrew tap repository is private/u);
    expect(entries).toMatch(
      /install\.sh refused to install without the signed checksum manifest that release did not carry/u,
    );
    expect(entries).toMatch(/a GitHub release this repository no longer holds/u);
  });

  it('never presents the tap or the installer as a route a reader can take', () => {
    const entries = collapsed('lib/changelog-entries.ts');
    for (const [label, pattern] of [
      ['the Homebrew tap is auto-generated', /Homebrew tap auto-generated/u],
      ['install.sh is tested', /install\.sh tested/u],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(entries), `changelog still claims: ${label}`).toBe(false);
    }
  });
});

describe('/changelog, desktop signing is a pipeline and is dated as one', () => {
  it('has a workflow that builds and verifies an updater signature', () => {
    const workflow = repoText('.github', 'workflows', 'release-desktop.yml');
    expect(workflow).toMatch(/target\/release\/bundle\/appimage\/\*\.AppImage\.sig/u);
  });

  it('states that no signed installer was published from it', () => {
    const entries = collapsed('lib/changelog-entries.ts');
    expect(entries).toMatch(/No signed installer was published from it/u);
    expect(entries).toMatch(/\.AppImage, \.deb and \.rpm assets and no signature/u);
  });

  it('never dates release signing as a shipped desktop capability', () => {
    expect(
      /desktop with release signing/u.test(collapsed('lib/changelog-entries.ts')),
      'changelog still dates release signing as something the desktop shipped',
    ).toBe(false);
  });
});

describe('/contact-sales, capacity matches the pool Enterprise is actually given', () => {
  it('reads Enterprise off the same shared managed pool as every other plan', () => {
    // 1287befb0f: Enterprise has a finite allowance, the Team Premium seat's,
    // drawn from the same managed pool; nothing is reserved for it.
    expect(MANAGED_USAGE_LIMITS.enterprise).toEqual(MANAGED_USAGE_LIMITS.team_premium);
    expect(MANAGED_USAGE_LIMITS.enterprise.unlimited).not.toBe(true);
    expect(collapsed('app/faq/page.tsx')).toMatch(/What is NOT built: dedicated capacity/u);
  });

  it('says so on the page a buyer reads before the FAQ', () => {
    expect(collapsed('app/contact-sales/page.tsx')).toMatch(
      /Dedicated capacity is not built: every plan draws on the same managed pool/u,
    );
  });

  it('never lists dedicated capacity among the controls a contract turns on', () => {
    const page = collapsed('app/contact-sales/page.tsx');
    for (const [label, pattern] of [
      [
        'dedicated capacity is handled under contract',
        /dedicated capacity is handled under contract/u,
      ],
      ['capacity is reserved for the org', /reserved capacity/iu],
    ] as ReadonlyArray<readonly [string, RegExp]>) {
      expect(pattern.test(page), `page still claims: ${label}`).toBe(false);
    }
  });
});

describe('/contact-sales, retention enforcement is named as the opt-in it is', () => {
  it('reads the opt-in the enterprise page already states', () => {
    expect(collapsed('app/enterprise/page.tsx')).toMatch(
      /decides whether it is enforced; until enforcement is on, the window is recorded, nothing is deleted/u,
    );
  });

  it('carries the same condition into the sales copy', () => {
    expect(collapsed('app/contact-sales/page.tsx')).toMatch(
      /per-organization retention windows and legal holds are shipped, with enforcement off until your owner turns it on/u,
    );
  });

  it('never ships retention enforcement as unconditional', () => {
    expect(
      /retention windows with enforcement and legal holds are shipped/u.test(
        collapsed('app/contact-sales/page.tsx'),
      ),
      'page still ships retention enforcement as unconditional',
    ).toBe(false);
  });
});

describe('current CLI help articles distinguish implementation from release availability', () => {
  const availabilityUrl = canonicalSupportUrl('/get-started');

  it('derives the documentation destination from the real canonical public route', () => {
    expect(new URL(availabilityUrl).protocol).toBe('https:');
    expect(fileText('app/get-started/page.tsx')).toContain("path: '/get-started'");
    expect(fileText('app/get-started/page.tsx')).toContain('SURFACE_STATUS.cli');
    expect(fileText('lib/marketing-constants.ts')).toMatch(/surface-status/u);
  });
});
