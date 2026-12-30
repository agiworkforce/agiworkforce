import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ledgerRows } from '../../../../scripts/check-trust-claims.mjs';

vi.mock('@clerk/nextjs/server', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createRouteMatcher: () => () => false,
  clerkMiddleware:
    (handler: (auth: unknown, request: NextRequest, event: unknown) => Response) =>
    (request: NextRequest, event: unknown) =>
      handler({}, request, event),
}));

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const WEB_ROOT = path.join(REPO_ROOT, 'apps', 'web');
const TRUST = 'apps/web/app/trust/page.tsx';
const SECURITY = 'apps/web/app/security/page.tsx';

function repoText(relative: string): string {
  return readFileSync(path.join(REPO_ROOT, relative), 'utf8');
}

function row(page: string, label: string): string {
  const found = ledgerRows(repoText(page)).find((entry) => entry.label === label);
  expect(found, `${page} publishes no row "${label}"`).toBeDefined();
  return found?.value ?? '';
}

const workflows = readdirSync(path.join(REPO_ROOT, '.github', 'workflows'))
  .filter((name) => /\.ya?ml$/u.test(name))
  .map((name) => ({ name, text: repoText(`.github/workflows/${name}`) }));

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((entry) => /\.tsx?$/u.test(entry) && !/(__tests__|\.test\.|\.spec\.)/u.test(entry))
    .map((entry) => path.join(directory, entry));
}

describe('/trust release signing names the pipeline that ships the desktop app', () => {
  const build = repoText('scripts/release/build-desktop-mac-local.sh');
  const publish = repoText('scripts/release/publish-desktop-mac-local.sh');
  const page = repoText(TRUST);

  it('signs the app, notarizes each disk image, and verifies both before anything is uploaded', () => {
    const credentials = build.indexOf('\nrequire_release_identity\nload_notary_credentials\n');
    const sign = build.indexOf('electron-builder --mac --arm64 --x64');
    const notarize = build.indexOf('node apps/desktop/electron/notarizeInstallers.mjs');
    const verify = build.indexOf('scripts/release/verify-desktop-mac-release.sh');

    expect(credentials).toBeGreaterThan(-1);
    expect(sign).toBeGreaterThan(credentials);
    expect(notarize).toBeGreaterThan(sign);
    expect(verify).toBeGreaterThan(notarize);
    expect(build).not.toContain('publish-downloads.mjs');

    const upload = publish.indexOf('publish-downloads.mjs --tag');
    expect(
      publish.indexOf('scripts/release/build-desktop-mac-local.sh "$version"'),
    ).toBeGreaterThan(-1);
    expect(upload).toBeGreaterThan(
      publish.indexOf('scripts/release/build-desktop-mac-local.sh "$version"'),
    );

    const builder = repoText('apps/desktop/electron-builder.yml');
    expect(builder).toMatch(/^dmg:\n {2}sign: false$/mu);
    expect(builder).toMatch(/^ {2}notarize: true$/mu);
    const verifier = repoText('scripts/release/verify-desktop-mac-release.sh');
    expect(verifier).toContain('codesign --verify --deep --strict --verbose=2 "$app_path"');
    expect(verifier).toContain('xcrun stapler validate "$dmg"');
    expect(verifier).not.toMatch(/codesign --verify[^\n]*"\$dmg"/u);

    const text = row(TRUST, 'Release signing');
    expect(text).toContain('a disk image holding the signed app for each Mac architecture');
    expect(text).toContain('notarizes and staples each image');
    expect(text).toContain('before anything is uploaded');
    expect(text).not.toContain('a signed and notarized disk image');
    expect(page).toContain('The image is notarized and stapled but not itself code-signed');
    expect(page).toContain('on the app inside');
  });

  it('publishes no Windows installer, and names the manual workflow written to build one', () => {
    const windowsBuilds = workflows
      .filter(({ text }) => /electron-builder[^\n]*(--win\b|--windows\b|\s-w\b)/u.test(text))
      .map(({ name }) => name);
    expect(windowsBuilds).toEqual([]);

    const tauriWindows = repoText('.github/workflows/build-windows-release.yml');
    expect(tauriWindows).toMatch(/^on:\n {2}workflow_dispatch:/mu);
    expect(tauriWindows).not.toMatch(/^ {2}(push|schedule|release|pull_request):/mu);
    const verify = tauriWindows.indexOf('verify-windows-release-signatures.ps1');
    expect(verify).toBeGreaterThan(tauriWindows.indexOf('--bundles nsis'));
    expect(tauriWindows.indexOf('gh release upload')).toBeGreaterThan(verify);
    expect(repoText('apps/web/app/download/DesktopDownloadAvailability.tsx')).toContain(
      'Windows installer not published.',
    );

    const text = row(TRUST, 'Release signing');
    expect(text).toContain('/download offers no Windows installer of the desktop app.');
    expect(text).toContain(
      'A manual workflow is written to build one from the retained Tauri code',
    );
    expect(text).not.toContain('There is no Windows build');
    expect(text).not.toMatch(/Trusted Signing|universal disk image/u);
    expect(page).toContain('There is nothing to check yet: /download offers no Windows installer');
    expect(page).not.toContain('the desktop app is built for macOS only');
  });
});

describe('/trust evidence rows point at what the documents and pages actually hold', () => {
  it('puts the severity ladder on /status, where the incident row says it is', () => {
    const status = repoText('apps/web/app/status/page.tsx');
    for (const level of ['Severity 1', 'Severity 2', 'Severity 3']) {
      expect(status).toContain(`label: '${level}'`);
    }
    expect(status).toContain('We have not published an incident archive or postmortems.');
    expect(repoText(TRUST)).not.toMatch(/label: 'Severity \d'/u);
    expect(repoText('docs/runbooks/incident-response.md')).toMatch(
      /it already states the severity ladder/u,
    );

    const text = row(TRUST, 'Incident handling');
    expect(text).toContain('the severity ladder itself is stated on /status');
    expect(text).toContain('No postmortem has been published.');
    // Whether a severity 1 was ever declared is an operational record outside
    // the repository, so the row may not answer it either way.
    expect(text).not.toMatch(
      /severity ladder on this page|severity 1 has (?:not )?been declared/iu,
    );
  });

  it('names the subjects docs/security/security.md covers, not every control on /security', () => {
    const document = repoText('docs/security/security.md');
    const tableStart = document.indexOf('| Section | Subject');
    expect(tableStart).toBeGreaterThan(-1);
    const security = document.slice(tableStart, document.indexOf('\n---', tableStart));
    const text = row(TRUST, 'Security mechanisms');
    const subjects: [RegExp, string][] = [
      [/^\| 1 +\| Agent authority and connector scopes +\|/mu, 'agent authority'],
      [/^\| 2 +\| Connector OAuth scope ceilings +\|/mu, 'connector OAuth scopes'],
      [/^\| 3 +\| Encryption key rotation +\|/mu, 'encryption key rotation'],
      [/^\| 4 +\| Tauri updater signing key custody +\|/mu, 'signing-key custody'],
      [/^\| 5 +\| Data retention, erasure and holds +\|/mu, 'data retention'],
      [/^\| 6 +\| Closed reviews +\|/mu, ''],
    ];
    for (const [section, phrase] of subjects) {
      expect(security, `docs/security/security.md no longer lists ${section.source}`).toMatch(
        section,
      );
      if (phrase) expect(text).toContain(phrase);
    }
    expect(security).not.toMatch(/^\| 7 +\|/mu);
    expect(document).toContain('### Restoring a database backup');
    expect(text).toContain('the encryption key ring a restore depends on');
    expect(text).not.toContain('each control named on /security');
  });

  it('does not call the breach procedure rehearsed while its drill log is empty', () => {
    expect(repoText('docs/runbooks/personal-data-breach.md')).toContain('No drill has been run.');
    const india = repoText('apps/web/app/privacy/india/page.tsx').replace(/\s+/gu, ' ');
    expect(india).toContain('It has not yet been rehearsed.');
    expect(india).not.toMatch(/written down and rehearsed/u);
    expect(row(TRUST, 'Personal data breach')).not.toMatch(/rehears|drill/iu);
  });
});

describe('/trust DPDP rows say what the consent centre and the subprocessor list hold', () => {
  it('offers one-click withdrawal only for consent held against an account, and a request for the rest', () => {
    const centre = repoText('apps/web/app/privacy/requests/ConsentCentre.tsx').replace(
      /\s+/gu,
      ' ',
    );
    expect(centre).toContain("state.kind === 'signed-out'");
    expect(centre).toContain('Consent recorded against an email address rather than an account');
    expect(centre).toContain('Use the request form below and we will act on it.');
    expect(repoText('apps/web/app/privacy/requests/RightsRequestForm.tsx')).toContain(
      "id: 'withdrawal'",
    );

    const text = row(TRUST, 'DPDP (India): consent under s.6');
    expect(text).toContain(
      'Consent held against an account is withdrawn in one click at /privacy/requests',
    );
    expect(text).toContain(
      'consent given without an account, as at that intake, is withdrawn by a request on the form there',
    );
    expect(text).not.toContain('Withdrawal is one click at /privacy/requests');
  });

  it('calls withdrawal self-serve on the rights row only for consent held against an account, as the notices do', () => {
    const centre = repoText('apps/web/app/privacy/requests/ConsentCentre.tsx').replace(
      /\s+/gu,
      ' ',
    );
    expect(centre).toContain('Use the request form below and we will act on it.');
    expect(repoText('apps/web/app/privacy/requests/page.tsx').replace(/\s+/gu, ' ')).toContain(
      'withdrawal of consent given without an account',
    );

    const text = row(TRUST, 'DPDP (India): data principal rights (ss.11–14)');
    expect(text).toContain(
      'Consent held against an account is withdrawn self-serve at /privacy/requests',
    );
    expect(text).toContain(
      'consent given without an account is withdrawn by a request on the form there',
    );
    expect(text).not.toContain('consent withdrawal is self-serve at /privacy/requests');

    const without =
      'Consent you gave without an account, as on an early-access form, is withdrawn by a request on the form on that page.';
    const india = repoText('apps/web/app/privacy/india/page.tsx').replace(/\s+/gu, ' ');
    expect(india).toContain('without contacting anyone, for consent held against your account.');
    expect(india).toContain(
      'For consent held against your account, withdrawing is as easy as giving',
    );
    expect(india.split(without).length - 1).toBe(2);
    const privacy = repoText('apps/web/app/privacy/page.tsx').replace(/\s+/gu, ' ');
    expect(privacy).toContain(
      'For consent held against your account: per purpose, one click, immediate.',
    );
    expect(privacy).toContain(
      'Consent you gave without an account, as on an early-access form, is withdrawn by a request on the form on that page.',
    );
  });

  it('states only the regions /subprocessors lists, and no Indian residency', () => {
    const subprocessors = repoText('apps/web/app/subprocessors/page.tsx');
    const entry = (name: string) => {
      const found = new RegExp(
        `name: '${name}',\\s*purpose:\\s*'([^']*)',\\s*region:\\s*'([^']*)'`,
        'u',
      ).exec(subprocessors);
      expect(found, `/subprocessors lists no ${name} row`).toBeTruthy();
      return { purpose: found?.[1] ?? '', region: found?.[2] ?? '' };
    };
    expect(entry('Neon').purpose).toContain('It gets no new data.');
    expect(entry('Neon').region).toBe('United States');
    expect(subprocessors.replace(/\s+/gu, ' ')).toContain(
      'on one server, which we operate ourselves in the United States.',
    );
    expect(entry('Clerk').purpose).toContain('Authentication');
    expect(entry('Clerk').region).toBe('United States');
    expect(entry('Cloudflare').region).toBe('Global edge');
    const regions = [...subprocessors.matchAll(/^ {4}region:\s*'([^']*)'/gmu)].map(
      (match) => match[1] ?? '',
    );
    expect(regions.length).toBeGreaterThan(10);
    expect(regions.filter((region) => region === 'Global edge').length).toBeGreaterThan(1);
    expect(regions.filter((region) => /India/iu.test(region))).toEqual([]);

    const text = row(TRUST, 'DPDP (India): data residency');
    expect(text).toContain('The primary database and the sign-in service are in the United States');
    expect(text).toContain('some of them Global edge');
    expect(text).toContain('AGI offers no Indian region');
    expect(text).not.toContain('All hosting is in the United States');

    const india = repoText('apps/web/app/privacy/india/page.tsx').replace(/\s+/gu, ' ');
    expect(india).toContain('Our primary database and sign-in service are in the United States.');
    expect(india).not.toMatch(
      /hosted in the United States|processed and stored in the United States/u,
    );
  });
});

describe('/trust rate limiting row states the fail-open share the limiter declares', () => {
  it('counts the fail-open and fail-closed limits and holds the row to that share', async () => {
    const { rateLimitConfigs } = await import('@/lib/rate-limit');
    const limits = Object.entries(rateLimitConfigs) as [string, { failClosed: boolean }][];
    const open = limits.filter(([, config]) => !config.failClosed).map(([key]) => key);
    const share = open.length / limits.length;

    const text = row(TRUST, 'Rate limiting');
    // "About half" is held to a band rather than a typed count, so adding a
    // limit does not fail the build while the statement still holds.
    expect(share, `${open.length} of ${limits.length} limits fail open`).toBeGreaterThanOrEqual(
      0.4,
    );
    expect(share, `${open.length} of ${limits.length} limits fail open`).toBeLessThanOrEqual(0.6);
    expect(text).toContain('About half of all limits are marked fail-open');
    expect(text).not.toContain('a small number of business-critical paths');

    expect(open).toContain('default');
    expect(open).toContain('chat-message');
    expect(text).toContain('including the default limit and the chat message limit');

    const source = repoText('apps/web/lib/rate-limit.ts');
    expect(source).toContain("config.failClosed && policy === 'fail-closed'");
    expect(repoText('apps/web/lib/redis-outage-policy.ts')).toContain(
      "if (configured === 'fail-closed' || configured === 'fail-open') return configured;",
    );
    expect(text).toContain('under the default outage policy');
    expect(text).toContain('an operator setting can make them fail open as well');
  });
});

describe('/trust continuity rows name the restore drill that is scheduled', () => {
  it('runs the host-neutral drill on a weekly schedule', () => {
    const drill = repoText('.github/workflows/db-restore-drill.yml');
    expect(drill).toMatch(/schedule:\s*\n\s*- cron: '\d+ \d+ \* \* \d'/u);
    expect(drill).toContain('node scripts/db-restore-drill-logical.mjs');
  });

  it('runs the point-in-time drill against the real database from no workflow', () => {
    const scheduled = workflows
      .filter(({ text }) => /scripts\/db-restore-drill\.mjs/u.test(text))
      .map(({ name }) => name);
    expect(scheduled).toEqual([]);
  });

  it('restores each nightly copy on the server before it is encrypted and sent away', () => {
    const host = repoText('infrastructure/self-host/host.sh');
    expect(host).toContain('OnCalendar=*-*-* 02:35:00 UTC');
    const backup = host.slice(host.indexOf('\nbackup() {'), host.indexOf('\nfetch_backup() {'));
    const dump = backup.indexOf('agi-db dump /work/database.dump');
    const restore = backup.indexOf('agi-db restore /work/database.dump agi_restore_check');
    const encrypt = backup.indexOf('age --encrypt');
    const send = backup.indexOf('store put');
    expect(dump).toBeGreaterThan(-1);
    expect(restore).toBeGreaterThan(dump);
    expect(encrypt).toBeGreaterThan(restore);
    expect(send).toBeGreaterThan(encrypt);
  });

  it('says one server, a day of possible loss and no measured recovery elsewhere', () => {
    const posture = row(TRUST, 'Business continuity evidence');
    const evidence = row(TRUST, 'Business continuity and disaster recovery');

    expect(posture).toContain('the host-neutral drill runs every week');
    expect(posture).toContain('the copy is restored on the same server to prove that it opens');
    expect(posture).toContain('up to one day of data can be lost');
    for (const text of [posture, evidence]) {
      expect(text).toContain('one server in one place');
      expect(text).toMatch(/no measured recovery onto another machine/u);
      expect(text).not.toMatch(/Neon|point-in-time/u);
    }
  });
});

describe('the connector call log holds what /trust and /security say it holds', () => {
  const PUBLISHED_FIELDS = ['connector_id', 'tool_name', 'occurred_at', 'outcome'];
  const BOOKKEEPING = ['id', 'user_id', 'organization_id', 'duration_ms', 'surface'];

  function loggedColumns(): string[] {
    const migrations = path.join(WEB_ROOT, 'db', 'neon');
    const columns: string[] = [];
    for (const name of readdirSync(migrations).filter((entry) => /^\d+_.*\.sql$/u.test(entry))) {
      if (name.endsWith('.down.sql')) continue;
      const sql = readFileSync(path.join(migrations, name), 'utf8');
      const table =
        /create table if not exists public\.connector_call_events \(([\s\S]*?)\n\);/iu.exec(sql);
      if (table?.[1]) {
        for (const line of table[1].split('\n')) {
          const column = /^\s{2}([a-z_]+)\s/u.exec(line)?.[1];
          if (column) columns.push(column);
        }
      }
      for (const added of sql.matchAll(
        /alter table (?:if exists )?(?:public\.)?connector_call_events\s+add column (?:if not exists )?([a-z_]+)/giu,
      )) {
        columns.push(added[1] ?? '');
      }
    }
    return columns;
  }

  it('keeps the connector call log to the connector, the tool, the time and the outcome', () => {
    const columns = loggedColumns();
    for (const field of PUBLISHED_FIELDS) expect(columns).toContain(field);
    expect(
      columns.filter((column) => ![...PUBLISHED_FIELDS, ...BOOKKEEPING].includes(column)),
    ).toEqual([]);
  });

  it('is written from the connector tool path alone, so built-in tool calls never reach it', () => {
    const writers = [
      ...sourceFiles(path.join(WEB_ROOT, 'lib')),
      ...sourceFiles(path.join(WEB_ROOT, 'app')),
      ...sourceFiles(path.join(WEB_ROOT, 'features')),
    ]
      .filter((file) => /\brecordConnectorCallOutcome\(/u.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(WEB_ROOT, file))
      .filter((file) => file !== path.join('lib', 'services', 'connector-call-log-service.ts'))
      .sort();
    expect(writers).toEqual([path.join('lib', 'connectors', 'health.ts')]);

    const meters = [
      ...sourceFiles(path.join(WEB_ROOT, 'lib')),
      ...sourceFiles(path.join(WEB_ROOT, 'app')),
      ...sourceFiles(path.join(WEB_ROOT, 'features')),
    ]
      .filter((file) => /\bmeterConnectorCall\(/u.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(WEB_ROOT, file))
      .filter((file) => file !== path.join('lib', 'connectors', 'health.ts'))
      .sort();
    expect(meters).toEqual([path.join('lib', 'user-connector-tools.ts')]);
  });

  it('is described the same way on /trust and /security', () => {
    const trust = row(TRUST, 'Security event logging');
    const security = row(SECURITY, 'What it does not record');

    for (const text of [trust, security]) {
      expect(text).toMatch(
        /(?:never|does not store) the (?:call’s )?arguments or (?:the )?result/u,
      );
      expect(text).not.toMatch(/no hosted per-tool|no hosted, user-visible journal/u);
    }
    expect(trust).toContain('Calls to built-in tools are not in that log');
    expect(security).toContain(
      'Individual built-in tool calls are not listed in the account activity feed',
    );
    expect(security).toContain(
      'The security audit path records a tool’s name, category and outcome',
    );
  });
});

describe('/trust content security row matches the policy the proxy sends', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses inline script everywhere and permits inline style, the documented exemption', async () => {
    vi.stubEnv('AGI_BLOCK_EEA_TRAFFIC', '1');
    const { proxy } = await import('../../proxy');

    const response = await proxy(
      new NextRequest(
        new Request('https://agiworkforce.com/pricing', {
          headers: { 'x-vercel-ip-country': 'DE' },
        }),
      ),
      {} as never,
    );
    const policy = response?.headers.get('Content-Security-Policy') ?? '';
    const directive = (name: string) => new RegExp(`${name} ([^;]+)`, 'u').exec(policy)?.[1] ?? '';

    expect(directive('script-src')).toMatch(/'nonce-[^']+'/u);
    expect(directive('script-src')).not.toContain("'unsafe-inline'");
    expect(directive('object-src')).toBe("'none'");
    expect(directive('frame-ancestors')).toBe("'none'");
    expect(directive('style-src')).toContain("'unsafe-inline'");

    const text = row(TRUST, 'Content Security Policy');
    expect(text).toContain("no 'unsafe-inline' in script-src");
    expect(text).toContain('Inline styles are still permitted');
  });
});
