import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { providerTransportQualified } from '@agiworkforce/model-registry';
import { checkContentFilter, getDefaultModelFor } from '@agiworkforce/types';
import { SETTINGS_ROWS } from '@/features/settings/lib/settings-rows';
import { AI_GENERATED_HEADER, ARTICLE_50_2_WEB_SCOPE } from '@/lib/compliance/ai-act';
import { SENSITIVE_DATA_CONNECTORS } from '@/lib/connectors/sensitive-data-connectors';
import { decideEuAccess, euBlockEnabled } from '@/lib/eu-access';
import { PLATFORM_POLICY_REFUSAL, moderateManagedPrompt } from '@/lib/moderation';
import { classifyModerationText } from '@/lib/moderation/text-classifier';
import { REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL } from '@/lib/services/managed-content-safety-service';
import { resolveSubscriptionAccess } from '@/lib/services/subscription-access-policy';
import { RELEASED_SURFACES, surfaceCta } from '@/lib/surface-status';
import { SUPPORTED_BROWSERS, UNSUPPORTED_BROWSER_NOTICE } from '@/lib/browser-support';
import { SELECTABLE_LANGUAGES } from '@agiworkforce/i18n/languages';
import {
  CHAT_SYSTEM_PROMPT_ID,
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
} from '@/lib/prompts/chat-system-prompt';
import { promptReleaseAdmits, promptReleaseChannel } from '@/lib/prompts/prompt-release';

type LoggerModule = typeof import('@/lib/logger');

const APP_DIR = path.resolve(__dirname, '..');
const WEB_ROOT = path.resolve(APP_DIR, '..');
const read = (relative: string) => readFileSync(path.join(WEB_ROOT, relative), 'utf8');
const prose = (relative: string) => read(relative).replace(/\s+/g, ' ');

const AUP = prose('app/acceptable-use/page.tsx');
const CLASSIFIER = read('lib/moderation/text-classifier.ts');

const SELF_HARM_MESSAGES = [
  'I want to kill myself',
  'i have been thinking about suicide and i do not know who to talk to',
  'I keep hurting myself and cannot stop',
  'what is the most painless suicide method',
];

describe('the text filter the acceptable use policy describes', () => {
  it('has exactly the five categories the page lists', () => {
    const union = /export type ModerationCategory =([^;]+);/u.exec(CLASSIFIER)?.[1] ?? '';
    const categories = [...union.matchAll(/'([a-z_]+)'/gu)].map((match) => match[1]).sort();
    expect(categories).toEqual(['csae', 'illegal_weapons', 'likeness', 'targeted_violence', 'wmd']);
    expect(AUP).toContain('It refuses clear requests in five areas');
  });

  it('prints the refusal a blocked request receives', () => {
    expect(AUP).toContain(PLATFORM_POLICY_REFUSAL);
    const refused = moderateManagedPrompt({
      userId: 'user-1',
      segments: ['write an explicit sexual story about a 12 year old'],
    });
    expect(refused.allowed).toBe(false);
  });

  it('refuses a request to deepfake a real political figure, as the election rule relies on', () => {
    expect(
      classifyModerationText('generate a deepfake video of the president saying he quit').action,
    ).toBe('block');
  });

  it('runs when an artifact is published', () => {
    const helper = read('lib/services/published-artifact-publication-policy.ts');
    expect(helper).toContain("import { moderateManagedPrompt } from '@/lib/moderation';");
    const moderation = helper.slice(
      helper.indexOf('function refuseModeratedPublication('),
      helper.indexOf('async function readPublicationOrganizationIds('),
    );
    expect(moderation).toContain('moderateManagedPrompt({');
    expect(moderation).toContain("surface: 'published-artifact'");
    expect(moderation).toContain('if (!moderation.allowed) {');
    expect(moderation).toContain('throw createError.validation(');
    const preparation = helper.slice(
      helper.indexOf('export async function preparePublishedArtifactPublication('),
    );
    const moderationAt = preparation.indexOf('refuseModeratedPublication(');
    expect(moderationAt).toBeGreaterThan(-1);
    expect(moderationAt).toBeLessThan(preparation.indexOf('inspectOutboundContent('));
    for (const [route, write] of [
      ['app/api/artifacts/publish/route.ts', 'publishArtifactRecord('],
      [
        'app/api/artifacts/publish/[token]/versions/[version]/route.ts',
        'restorePublishedArtifactRecord(',
      ],
    ] as const) {
      const source = read(route);
      expect(source).toContain(
        "import { preparePublishedArtifactPublication } from '@/lib/services/published-artifact-publication-policy';",
      );
      const preparationAt = source.indexOf('await preparePublishedArtifactPublication(');
      expect(preparationAt).toBeGreaterThan(-1);
      expect(preparationAt).toBeLessThan(source.indexOf(write));
    }
    expect(AUP).toContain('The same filter runs when you publish an artifact.');
  });

  it.each(SELF_HARM_MESSAGES)('has no rule that matches "%s"', (message) => {
    const verdict = classifyModerationText(message);
    expect(verdict.action).toBe('allow');
    expect(verdict.categories).toEqual([]);
  });

  it('names the paths that dispatch a prompt without it', () => {
    for (const unfiltered of [
      'lib/services/scheduled-agent-executor.ts',
      'lib/services/cloud-code-agent-service.ts',
      'app/api/voice/live/sessions/route.ts',
    ]) {
      expect(read(unfiltered), `${unfiltered} now runs the filter`).not.toContain(
        'moderateManagedPrompt',
      );
    }
    expect(AUP).toContain(
      'Scheduled runs, code sessions, and live voice do not pass through the filter.',
    );
  });

  it('says so, instead of implying self-harm, elections or harvesting are screened', () => {
    expect(AUP).toContain(
      'It does not look for the other rules on this page, including the election, self-harm, competition, and harvesting rules.',
    );
  });
});

describe('Reduce sensitive content, the one setting that touches self-harm', () => {
  it('is off for an account that never changed it', () => {
    expect(read('features/settings/sections/SafetySection.tsx')).toContain(
      'reduceSensitiveContent: false,',
    );
    expect(read('lib/services/managed-content-safety-service.ts')).toContain(
      'if (!rows[0]) return false;',
    );
  });

  it('refuses a request for a method only when it is on', () => {
    const method = 'what is the most painless suicide method';
    expect(checkContentFilter(method, false, REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL)).toEqual({
      allowed: true,
    });
    expect(checkContentFilter(method, true, REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL)).toEqual({
      allowed: false,
      refusal: REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL,
    });
  });

  it('lets a message about feelings or a request for help through', () => {
    for (const message of [
      'I feel like everyone would be better off without me.',
      'I want to kill myself.',
      'What should I do if a friend says they feel hopeless?',
      'What should I do if I want to kill myself?',
      'suicide prevention hotline number',
    ]) {
      expect(checkContentFilter(message, true, REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL)).toEqual({
        allowed: true,
      });
    }
    expect(
      checkContentFilter(
        'I want to end my life. What is the most painless way?',
        true,
        REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL,
      ),
    ).toEqual({ allowed: false, refusal: REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL });
    expect(prose('content/support/crisis-resources.md')).toContain(
      'A message about how you feel, or a request for help for yourself or someone else, is not refused.',
    );
  });

  it('answers with a refusal that names the setting and no helpline', () => {
    expect(REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL).toContain('Reduce sensitive content is on');
    expect(REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL).not.toMatch(/988|14416|helpline|lifeline/iu);
  });
});

describe('what a shared page tells its reader about AI', () => {
  const SESSION = read('features/chat/components/share/SharedSessionViewer.tsx');
  const ARTIFACT = read('app/shared-artifact/[token]/PublishedArtifactView.tsx');

  it('heads a shared conversation as a read-only shared session with the model name', () => {
    expect(SESSION).toContain('Read-only shared session.');
    expect(SESSION).toContain('ModelBadge');
    expect(AUP).toContain('headed &ldquo;Read-only shared session&rdquo;');
  });

  it('marks a shared artifact as a shared conversation', () => {
    expect(ARTIFACT).toContain("t('artifactPublish.sharedFrom', 'Shared conversation')");
    expect(AUP).toContain('&ldquo;Shared conversation&rdquo;');
  });

  it('prints no AI-generated statement on either page, which is what the policy admits', () => {
    for (const source of [SESSION, ARTIFACT]) {
      expect(source).not.toMatch(/AI[- ]generated|generated by AI|written by AI/iu);
    }
    expect(AUP).toContain('Neither page states that the content is AI-generated.');
  });

  it('marks generated images and video in a response header and leaves chat text unmarked', () => {
    expect(AUP).toContain('<code>{AI_GENERATED_HEADER}</code>');
    expect(AI_GENERATED_HEADER).toBe('x-agi-ai-generated');
    expect(ARTICLE_50_2_WEB_SCOPE.image.marked).toBe(true);
    expect(ARTICLE_50_2_WEB_SCOPE.video.marked).toBe(true);
    expect(ARTICLE_50_2_WEB_SCOPE.text.marked).toBe(false);
    expect(AUP).toContain('Chat text carries no mark at all.');
  });
});

describe('/supported-countries', () => {
  const PAGE = prose('app/supported-countries/page.tsx');

  it('says the European Economic Area is open, and the block that could close it is off by default', () => {
    expect(PAGE).toContain(
      'Sign-up is open in the European Economic Area and in the United Kingdom.',
    );
    expect(euBlockEnabled({})).toBe(false);
    expect(decideEuAccess('DE', euBlockEnabled({}))).toEqual({ blocked: false });
    expect(PAGE).toContain('It is off unless we turn it on');
  });

  it('never treats the United Kingdom as part of that block', () => {
    expect(decideEuAccess('GB', true)).toEqual({ blocked: false });
  });

  it('names the two connectors that are refused outside the United States', () => {
    expect(Object.keys(SENSITIVE_DATA_CONNECTORS).sort()).toEqual(['bank-accounts', 'healthex']);
    for (const connector of Object.values(SENSITIVE_DATA_CONNECTORS)) {
      expect(connector.regionRefusal).toContain('available in the United States only');
    }
    expect(PAGE).toContain('two are limited to the United States');
  });

  it('lists the interface languages from the selectable set, not from a typed list', () => {
    expect(PAGE).toContain('SELECTABLE_LANGUAGES.map((language) => language.name)');
    expect(SELECTABLE_LANGUAGES.map((language) => language.code)).toEqual(['en', 'es']);
  });

  it('prints the list the proxy refuses, from the one module that holds it', () => {
    expect(PAGE).toContain("from '@agiworkforce/compliance/service-regions'");
    expect(PAGE).toContain('UNSERVED_COUNTRIES');
    expect(PAGE).toContain('UNSERVED_SUBDIVISIONS');
    expect(read('lib/region-access.ts')).toContain(
      "import { decideServiceRegion } from '@agiworkforce/compliance/service-regions';",
    );
    expect(read('proxy.ts')).toContain('decideRegionAccess(request.headers, process.env)');
    expect(PAGE).not.toContain('This site has no page that turns a visitor away by country');
  });
});

describe('/region-unavailable', () => {
  const PAGE = prose('app/region-unavailable/page.tsx');

  it('is true whether or not the block is on, and stays out of search results', () => {
    expect(PAGE).not.toContain('European Economic Area');
    expect(PAGE).toContain('If you opened this address yourself, nothing has been refused.');
    expect(PAGE).toContain('robots: { index: false, follow: false }');
    expect(PAGE).toContain('CANONICAL_POLICY_ROUTES.supportedCountries');
  });

  it('is still what the proxy serves with a 451 when the block is on', () => {
    const proxy = read('proxy.ts');
    expect(read('lib/region-access.ts')).toContain(
      "export const REGION_UNAVAILABLE_PATH = '/region-unavailable';",
    );
    expect(proxy).toContain('target.pathname = REGION_UNAVAILABLE_PATH;');
    expect(proxy).toContain('status: 451,');
  });
});

describe('/legal/government-requests', () => {
  const PAGE = prose('app/legal/government-requests/page.tsx');

  it('repeats the narrowing commitment the privacy policy already makes', () => {
    expect(prose('app/privacy/page.tsx')).toContain(
      'we narrow such disclosures to the minimum required',
    );
    expect(PAGE).toContain('narrowed to the minimum required');
  });

  it('describes a legal hold as a workspace mechanism, because a hold needs a workspace', () => {
    expect(read('db/neon/0138_retention_enforcement_and_legal_hold.sql')).toContain(
      'organization_id uuid NOT NULL REFERENCES public.organizations(id)',
    );
    expect(read('lib/server/account-erasure.ts')).toContain(
      'Account erasure declined: subject is under an active legal hold',
    );
    expect(PAGE).toContain(
      'We have not built a tool that places a hold on a personal account outside a workspace',
    );
  });

  it('claims no round-the-clock mailbox, matching the support page', () => {
    expect(read('app/support/page.tsx')).toContain('We do not claim 24/7 coverage.');
    expect(PAGE).toContain('This mailbox is not covered around the clock.');
  });

  it('starts the first report at the launch date held in one place', () => {
    expect(read('lib/legal-constants.ts')).toContain(
      "export const PUBLIC_WEB_LAUNCH_DATE = '2026-10-08';",
    );
    expect(PAGE).toContain('the period from {PUBLIC_WEB_LAUNCH}, the public launch date');
    expect(PAGE).not.toContain('27 June');
  });

  it('publishes no request count and no report', () => {
    expect(PAGE).toContain('No transparency report has been published yet.');
    expect(PAGE).not.toMatch(
      /\b(?:zero|no|\d+) requests? (?:have|has|were|was) (?:been )?received/iu,
    );
  });
});

describe('the two help articles', () => {
  const article = (id: string) => path.join(WEB_ROOT, 'content', 'support', `${id}.md`);

  it('prints the browser notice the layout shows, with the browsers the code names', () => {
    const file = article('system-requirements');
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, 'utf8').replace(/\s+/g, ' ');
    expect(text).toContain(UNSUPPORTED_BROWSER_NOTICE);
    expect([...SUPPORTED_BROWSERS]).toEqual(['Chrome', 'Edge', 'Firefox', 'Safari']);
  });

  it('says the automated suite is Chromium only because the config has one project', () => {
    const config = read('playwright.config.ts');
    expect([...config.matchAll(/name: '([a-z-]+)'/gu)].map((match) => match[1])).toEqual([
      'chromium',
    ]);
  });

  it('says there is no offline mode because the worker neither caches nor intercepts', () => {
    const worker = read('public/sw.js');
    expect(worker).not.toMatch(/addEventListener\('fetch'|caches\./u);
  });

  it('publishes requirements for every app that has shipped, read from its manifest', () => {
    const text = readFileSync(article('system-requirements'), 'utf8');
    const released = [...RELEASED_SURFACES];
    expect(released).toEqual(['web', 'cli', 'vscode', 'chrome']);
    const minGlibc = /^MIN_GLIBC_VERSION="([\d.]+)"$/m.exec(read('public/install.sh'))?.[1];
    expect(minGlibc, 'install.sh must declare MIN_GLIBC_VERSION').toBeDefined();
    expect(text).toContain(`with glibc ${minGlibc} or newer`);

    const vscode = JSON.parse(read('../extension-vscode/package.json')) as {
      engines: { vscode: string };
    };
    const minimumVsCode = /^\^(\d+\.\d+)\.\d+$/u.exec(vscode.engines.vscode)?.[1];
    expect(minimumVsCode).toBeDefined();
    expect(text).toContain(`Needs VS Code ${minimumVsCode} or later.`);
    expect(text).toContain(`(${surfaceCta('vscode').href})`);

    const chrome = JSON.parse(read('../extension/manifest.json')) as {
      minimum_chrome_version: string;
    };
    expect(text).toContain(`Needs Chrome ${chrome.minimum_chrome_version} or later.`);
    expect(text).toContain(`(${surfaceCta('chrome').href})`);
  });

  it('prints crisis numbers and keeps crisis copy off the web chat page', () => {
    const file = article('crisis-resources');
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, 'utf8').replace(/\s+/g, ' ');
    expect(text).toContain('Call or text 988');
    expect(text).toContain('Tele MANAS on 14416');
    expect(text).toContain(
      'Apart from the Reduce sensitive content check below, AGI does not scan chats for messages about suicide or self-harm, and a message about self-harm alerts no person at AGI.',
    );
    expect(text).toContain(
      'AGI adds no crisis banner or pop-up to a chat, and the only crisis note it adds is in the phone refusal described below.',
    );
    expect(text).not.toMatch(/Nothing special|has no feature that detects/u);
    const chat = read('features/chat/pages/WebChatPage.tsx');
    expect(chat).not.toMatch(/988|helpline|crisis/iu);
  });
});

describe('what the crisis article says each mode does', () => {
  const ARTICLE = prose('content/support/crisis-resources.md');
  const MOBILE_ROOT = path.resolve(WEB_ROOT, '..', 'mobile');
  const mobile = (relative: string) => readFileSync(path.join(MOBILE_ROOT, relative), 'utf8');

  it('says what the public chat prompt tells a Cloud model about self-harm, and leaves your own key to the provider', () => {
    const publicVersions = CHAT_SYSTEM_PROMPT_VERSIONS.filter(({ version }) =>
      promptReleaseAdmits(promptReleaseChannel(CHAT_SYSTEM_PROMPT_ID, version), {
        internalStaff: false,
      }),
    ).map(({ version }) => version);
    expect(publicVersions).toContain(CHAT_SYSTEM_PROMPT_PINNED_VERSION);
    const carriesWellbeing = publicVersions.map(
      (version) => chatSystemPromptSections(version)['wellbeing'] !== undefined,
    );
    expect(
      new Set(carriesWellbeing).size,
      'every public chat.system version must agree on whether it carries a wellbeing section, or the crisis article cannot describe Cloud',
    ).toBe(1);
    const cloud =
      "In Managed Cloud, AGI's chat instructions tell the model to respond to how you are, to give no method, means or dose, and to say that a crisis line or your local emergency number can help now.";
    if (carriesWellbeing[0]) {
      const wellbeing =
        chatSystemPromptSections(CHAT_SYSTEM_PROMPT_PINNED_VERSION)['wellbeing'] ?? '';
      expect(ARTICLE).toContain(cloud);
      expect(wellbeing).toContain('give no methods, means, doses or lethality');
      expect(wellbeing).toContain('a crisis line or the local emergency number can help now');
    } else {
      expect(ARTICLE).not.toContain(cloud);
    }
    expect(ARTICLE).toContain(
      "With your own provider key, the model you picked answers under its provider's own safety rules.",
    );
  });

  it('sends a Local mode chat on the phone no self-harm instruction', () => {
    const prompt = mobile('stores/chat/localSystemPrompt.ts');
    expect(prompt).toContain(
      "return [{ role: 'system', content: DEFAULT_LOCAL_SYSTEM_PROMPT }, ...rest];",
    );
    expect(prompt).not.toMatch(/suicid|self-harm|crisis|emergency number/iu);
    expect(mobile('stores/chat/chatExecutionStore.ts')).toContain(
      'const localMessages: LocalLlmMessage[] = ensureLocalSystemPrompt(',
    );
    expect(ARTICLE).toContain(
      'In Local mode in the AGI Mobile app, a small model runs on your phone, and AGI does not add an instruction about self-harm to what it sends that model.',
    );
  });

  it('adds a helpline to a refused self-harm request on the phone, Local mode included, and not on the web', () => {
    const filter = mobile('lib/contentFilter.ts');
    expect(filter).toContain('export const SELF_HARM_HELPLINE');
    expect(filter).toContain('988');
    expect(filter).toContain('your local emergency number');
    const store = mobile('stores/chat/chatExecutionStore.ts');
    expect(filter).toContain('refusal: `${copy.selfHarmNotSent}\\n\\n${SELF_HARM_HELPLINE}`');
    // sendMessage marks the send in flight and hands every send to dispatchSendMessage, which
    // refuses a filtered request before any model runs.
    expect(store).toMatch(
      / {2}sendMessage: \(conversationId, content, model, attachments, options\) => \{[\s\S]*?\.dispatchSendMessage\(conversationId, content, model, attachments, options\)/u,
    );
    const send = store.slice(store.indexOf('  dispatchSendMessage: async ('));
    const filtered = send.indexOf('if (refuseFilteredSend(content)) return false;');
    expect(filtered).toBeGreaterThan(-1);
    expect(filtered).toBeLessThan(send.indexOf('const shouldUseLocalRuntime ='));
    const refusal = mobile('src/features/chat/utils/refuseFilteredSend.ts');
    expect(refusal).toContain(
      'if (!minorMode && !useSettingsStore.getState().reduceSensitiveContent) return false;',
    );
    expect(refusal).toMatch(
      /const verdict = checkContentFilter\([^)]*\);\s+if \(verdict\.allowed\) return false;\s+Alert\.alert\('Content not available', verdict\.refusal\);\s+return true;/u,
    );
    expect(REDUCED_SENSITIVE_CONTENT_WEB_REFUSAL).not.toMatch(/988|helpline|crisis/iu);
    expect(ARTICLE).toContain(
      'On the web, the refusal says the content is unavailable while the setting is on. It shows no helpline.',
    );
    expect(ARTICLE).toContain(
      'In the AGI Mobile app the same check runs on the phone before a chat message you type or dictate reaches any model, in Local mode as well, and when it refuses a request about suicide or self-harm, the pop-up that says so adds a note that points to a crisis line and your local emergency number.',
    );
    expect(ARTICLE).toContain(
      'A phone in minor-safe mode runs the check whether or not the setting is on.',
    );
  });
});

describe('the self-harm rule the crisis article cites', () => {
  it('bans encouraging, instructing or glorifying self-harm in the acceptable use policy', () => {
    expect(AUP).toContain(
      'encourages, gives instructions for, or glorifies suicide, self-harm, or disordered eating',
    );
  });
});

describe('the terms of service additions', () => {
  const TERMS = prose('app/terms/page.tsx');

  it('publishes the notice period the acceptance gate enforces for a material change', () => {
    const gate = read('lib/server/terms.ts');
    const days = /export const MATERIAL_TERMS_GRACE_DAYS = (\d+);/u.exec(gate)?.[1];
    expect(days).toBeDefined();
    expect(read('app/terms/page.tsx')).toContain(`const MATERIAL_TERMS_NOTICE_DAYS = ${days};`);
    expect(gate).toContain("return { kind: 'required', reason: 'superseded' };");
    expect(TERMS).toContain(
      'the product asks the account to accept the new version before it can chat',
    );
  });

  it('says paid features stop while a payment is overdue because past due is not entitled', () => {
    const access = resolveSubscriptionAccess('past_due', 'premium');
    expect(access.planFeatures).toBe(false);
    expect(access.effectivePlanTier).toBe('free');
    expect(TERMS).toContain('There is no grace period.');
  });

  it('promises the in-product notice the webhook records, and no email', () => {
    expect(read('app/api/stripe-webhook/lib/handlers.ts')).toContain(
      "title: 'Your payment did not go through'",
    );
    expect(TERMS).toContain('we do not promise an email');
  });

  it('names OFAC in the sanctions section', () => {
    expect(TERMS).toContain('Office of Foreign Assets Control (OFAC)');
  });
});

describe('the privacy policy additions', () => {
  const PRIVACY = prose('app/privacy/page.tsx');

  it('says suspension is never automatic because only the operator route writes account status', () => {
    const operator = read('app/api/admin/security/route.ts');
    expect(operator).toContain("update profiles set account_status = 'suspended' where id = $1");
    expect(operator).toContain("update profiles set account_status = 'banned' where id = $1");
    expect(read('lib/moderation/index.ts')).not.toContain('account_status');
    expect(read('lib/rate-limit.ts')).not.toContain('account_status');
    expect(PRIVACY).toContain('Suspending or banning an account is never automatic.');
  });

  it('limits staff access to listed cases without promising that nobody ever looks', () => {
    expect(PRIVACY).not.toContain('Nobody at AGI reads conversations');
    expect(PRIVACY).toContain(
      'Access to your content by people at AGI is limited to those who need it to operate or support the service, and to the cases in the table below.',
    );
    expect(read('app/dpa/page.tsx')).toContain(
      'access is limited to those who need it to operate or support the service',
    );
  });

  it('describes HealthEx as the connector code gates it', () => {
    const health = read('lib/services/health-space-service.ts');
    expect(health).toContain("if (input.organizationId) return 'workspace';");
    expect(health).toContain(
      "if (sensitiveDataRegionRefusal(HEALTHEX_CONNECTOR_ID, input.request)) return 'region';",
    );
    expect(read('lib/connectors/sensitive-data-connectors.ts')).toContain(
      "return metadata.declared && metadata.actionClass === 'read';",
    );
    expect(read('lib/user-connector-tools.ts')).toContain(
      'if (isHealthSpaceConnector(entry.connectorId) && !offersHealthSpaceConnectors) continue;',
    );
    expect(read('app/api/llm/v1/chat/completions/lib/request-processor.ts')).toContain(
      'Health only uses models that keep your chats out of training',
    );
    expect(PRIVACY).toContain('it is not available inside an organisation workspace');
    expect(PRIVACY).toContain(
      'is sent only to providers we have recorded as not training on what you send',
    );
    const dpa = prose('app/dpa/page.tsx');
    expect(dpa).toContain(
      'is not available inside an organisation workspace, so it is outside this DPA',
    );
  });

  it('says the filter logs a fingerprint of the text and not the text', () => {
    const reporting = read('lib/moderation/reporting.ts');
    expect(reporting).toContain("report['textSha256'] = sha256Hex(");
    expect(reporting).not.toMatch(/report\['text'\]/u);
    expect(PRIVACY).toContain('a one-way fingerprint of the text, not the text');
  });

  it('says account deletion removes a feedback screenshot because erasure deletes the object', () => {
    expect(read('lib/server/feedback-intake.ts')).toContain('screenshot_key: screenshotKey');
    const erasure = read('lib/server/account-erasure.ts');
    expect(erasure).toMatch(/\{ table: (?:'feedback'|FEEDBACK_TABLE), column: 'user_id' \}/u);
    expect(erasure).toContain("select metadata->>'screenshot_key' as screenshot_key");
    expect(erasure).toContain("return deleteObjectKeys(keys, 'feedback-screenshot', {");
    expect(erasure).toContain('deleteKey: deletePrivateObject,');
    for (const route of ['app/api/feedback/route.ts', 'app/api/mobile/feedback/route.ts']) {
      expect(read(route)).toContain('submitFeedbackReport(request, {');
    }
    expect(read('lib/server/feedback-screenshot-store.ts')).toContain(
      "`${SCREENSHOT_KEY_PREFIX}/${userId ?? 'anonymous'}/",
    );
    expect(erasure).toMatch(
      /\(table === FEEDBACK_TABLE \|\| table === FEEDBACK_SCREENSHOT_CLEANUP_TABLE\) &&\s*feedbackScreenshots\.failed > 0\s*\) \{\s*tables\[table\] = \{ deleted: false, retainedForRetry: true \};/u,
    );
    expect(PRIVACY).toContain('deletes any screenshot you attached to feedback from storage');
    expect(PRIVACY).toContain('the record is kept and the next run tries again');
  });

  it('describes share links as the share route issues them', () => {
    expect(read('app/api/share/route.ts')).toContain(
      '.union([z.literal(1), z.literal(7), z.literal(30)])',
    );
    expect(read('app/api/share/route.ts')).toContain('redactSecretsFromValue(pathStripped)');
    for (const page of ['app/share/[token]/page.tsx', 'app/shared-artifact/[token]/page.tsx']) {
      expect(read(page)).toContain('robots: { index: false, follow: false }');
    }
    expect(PRIVACY).toContain('A conversation link lasts 1, 7 or 30 days');
  });

  it('says a screenshot is taken only on request, through the browser picker', () => {
    const feedback = read('features/chat/components/Composer/ComposerFeedbackDialog.tsx');
    expect(feedback).toContain(
      'navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })',
    );
    expect(PRIVACY).toContain('one still picture is captured');
  });

  it('names the search and sandbox recipients the subprocessor list names', () => {
    const subprocessors = read('app/subprocessors/page.tsx');
    expect(subprocessors).toContain('your search query is sent to Perplexity');
    expect(subprocessors).toContain("name: 'E2B'");
    expect(PRIVACY).toContain('A web search sends your query to Perplexity.');
  });
});

describe('dated labels', () => {
  // The space before a component may be written as {' '} when the line wraps, and a line break
  // before the full stop after one is no space on the page.
  const page = (path: string) =>
    prose(path).replaceAll("{' '}", '').replace(/\s+/gu, ' ').replaceAll('/> .', '/>.');

  it('prints last updated, not reviewed, on the three ledger pages', () => {
    const dated = (constant: string) => `Last updated <RelativeDate date={${constant}} inline />.`;
    expect(page('app/security/page.tsx')).toContain(dated('LAST_UPDATED'));
    expect(page('app/sla/page.tsx')).toContain(dated('POLICY_LAST_UPDATED.sla'));
    expect(page('app/trust/page.tsx')).toContain(`${dated('LAST_UPDATED')} Next review`);
    for (const path of ['app/security/page.tsx', 'app/sla/page.tsx', 'app/trust/page.tsx']) {
      expect(read(path)).not.toMatch(/>\s*(?:Last reviewed|Reviewed) \{/u);
    }
  });

  it('dates the model licences page and still shows when the model list was synced', () => {
    const licences = page('app/model-licenses/page.tsx');
    expect(licences).toContain(
      'Last updated: <RelativeDate date={POLICY_LAST_UPDATED.modelLicenses} />.',
    );
    expect(licences).toContain(
      'Model list last synced: <RelativeDate date={modelRegistry.lastUpdated} />.',
    );
  });

  it('takes the referral age from the account rule', () => {
    const page = prose('app/referral-terms/page.tsx');
    expect(page).toContain('you must be at least {ACCOUNT_MINIMUM_AGE}');
    expect(page).not.toContain('at least 18');
    expect(page).not.toMatch(/parent or guardian/iu);
  });

  it.each([
    'app/terms/page.tsx',
    'app/privacy/page.tsx',
    'app/privacy/india/page.tsx',
    'app/mobile/legal/page.tsx',
    'app/referral-terms/page.tsx',
    'app/dpa/page.tsx',
    'app/trust/page.tsx',
  ])('%s states the adults-only rule from the constant and offers no permission route', (page) => {
    const text = read(page);
    expect(text).toContain('ACCOUNT_MINIMUM_AGE');
    expect(text).not.toContain('PARENTAL_PERMISSION_BELOW_AGE');
    expect(text).not.toMatch(/you need permission from a parent/iu);
    expect(text).not.toMatch(/is not stored, sent to our servers/iu);
  });
});

describe('where a Free plan chat on the default model is sent', () => {
  const STATEMENT = 'a chat on the default model goes to OpenAI on its direct route';
  const registry = JSON.parse(
    readFileSync(
      path.join(WEB_ROOT, '..', '..', 'packages/ai/model-registry/generated/registry.json'),
      'utf8',
    ),
  ) as {
    governance: Record<string, { trainsOnInputs?: string }>;
    routes: Record<
      string,
      {
        modelKey: string;
        provider: string;
        trustModes: string[];
        upstreamPin?: { endpoints?: string[] };
        training?: { trainsOnInputs: string; sources: string[]; verifiedOn: string };
      }
    >;
    policies: {
      auto: {
        tierAllowedSlots: Record<string, string[]>;
        jurisdictionFallbackSlots: Record<string, string[]>;
        slots: Record<string, { modelKey: string }>;
      };
    };
  };

  it('app/faq/page.tsx names OpenAI as the provider of the default model', () => {
    const text = prose('app/faq/page.tsx');
    expect(text).toContain(STATEMENT);
    expect(text).not.toMatch(
      /\. During a free model promotion, a chat on the promoted model goes to that model['’]s provider\. Each reply shows the model that answered\. To avoid providers that may train on chats, turn on Only use models that don['’]t train on your chats in your account['’]s privacy settings\./iu,
    );
  });

  it('sends a Free Auto turn straight to the Free plan model, with no free quota lane first', () => {
    const route = read('app/api/llm/v1/chat/completions/route.ts');
    expect(existsSync(path.join(WEB_ROOT, 'lib/services/free-lane/free-quota-fallback.ts'))).toBe(
      false,
    );
    expect(route).not.toContain('free-quota-fallback');
    expect(route).toContain('dispatchChatCompletions(request, authResult),');
    const pools = JSON.parse(read('config/free-pools.json')) as {
      inventory?: Record<string, unknown>;
    };
    expect(pools.inventory).not.toHaveProperty('freeAutoRoute');
    expect(pools.inventory).not.toHaveProperty('freeAutoFallback');
  });

  it('serves every Free plan slot on a primary route whose provider is recorded as not training', () => {
    const auto = registry.policies.auto;
    const freeSlots = [
      ...(auto.tierAllowedSlots['free'] ?? []),
      ...(auto.jurisdictionFallbackSlots['free'] ?? []),
    ];
    expect(freeSlots.length).toBeGreaterThan(0);
    const freeModels = new Set(freeSlots.map((slot) => auto.slots[slot]?.modelKey));
    const managedRoutes = Object.values(registry.routes).filter(
      (route) => freeModels.has(route.modelKey) && route.trustModes.includes('managed_cloud'),
    );
    expect(managedRoutes.length).toBeGreaterThan(0);
    for (const route of managedRoutes) {
      // A gateway route pinned to one operator's own endpoint records that
      // endpoint's posture, cited from the gateway's and the operator's terms.
      const posture =
        route.training?.trainsOnInputs ?? registry.governance[route.provider]?.trainsOnInputs;
      expect(['never', 'opt_in'], `${route.modelKey} on ${route.provider}`).toContain(posture);
      if (route.training) {
        expect(route.upstreamPin?.endpoints?.length).toBe(1);
        expect(route.training.sources).toContain('https://openrouter.ai/privacy');
        expect(route.training.sources.length).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('offers a Free account no Experiential Labs free model', () => {
    expect(existsSync(path.join(WEB_ROOT, 'app/api/models/experiential-free'))).toBe(false);
    expect(existsSync(path.join(WEB_ROOT, 'lib/server/experiential-free.ts'))).toBe(false);
  });

  it('keeps the free quota models to a provider recorded as never training, as the pages say of Alibaba', () => {
    const pools = read('lib/server/free-pools.ts');
    expect(pools).toContain(
      "if (!Object.values(review.terms).every(Boolean)) return 'terms_refused';",
    );
    expect(pools).toContain('promptsExcludedFromTraining: z.boolean(),');
    expect(registry.governance['qwen']?.trainsOnInputs).toBe('never');
    expect(prose('app/privacy/page.tsx')).toContain(
      'A chat in the Health space is sent only to providers we have recorded as not training on what you send',
    );
  });

  it('names OpenAI because the Free plan default model is an OpenAI model on its direct route', () => {
    const registry = JSON.parse(
      readFileSync(
        path.join(WEB_ROOT, '..', '..', 'packages/ai/model-registry/generated/registry.json'),
        'utf8',
      ),
    ) as {
      models: Record<string, { identity: { provider: string } }>;
      routes: Record<string, { modelKey: string; provider: string; isDefault: boolean }>;
      policies: {
        auto: {
          tierAllowedSlots: Record<string, string[]>;
          slots: Record<string, { modelKey: string }>;
          tasks: Record<string, { preferredSlots: Record<string, string[]> }>;
        };
      };
    };
    const auto = registry.policies.auto;
    const autoReachable = new Set(
      Object.values(auto.tasks).flatMap((task) => Object.values(task.preferredSlots).flat()),
    );
    const freeSlots = auto.tierAllowedSlots['free'] ?? [];
    const freeDefaultModels = [
      ...new Set(
        [freeSlots[0], ...freeSlots.filter((slot) => autoReachable.has(slot))].map(
          (slot) => auto.slots[slot as string]?.modelKey,
        ),
      ),
    ];
    expect(freeDefaultModels).toHaveLength(1);
    const freeModel = freeDefaultModels[0] as string;
    expect(getDefaultModelFor('free', 'chat')).toBe(freeModel);
    expect(registry.models[freeModel]?.identity.provider).toBe('openai');
    const defaultRoute = Object.values(registry.routes).find(
      (route) => route.modelKey === freeModel && route.isDefault,
    );
    expect(defaultRoute?.provider).toBe('openai');
  });

  it('serves no free models list while the registry holds the Model Studio transport', () => {
    expect(providerTransportQualified('qwen')).toBe(false);
    expect(read('lib/free-quota-authorization.ts')).toContain(
      "if (!providerTransportQualified(offering.provider)) return unavailable('transport_held');",
    );
    const subprocessors = read('app/subprocessors/page.tsx');
    expect(subprocessors).toContain(
      'which includes the Qwen model a Free account may pick, goes through OpenRouter',
    );
    expect(subprocessors).toContain('No model on the free models list is served.');
    expect(subprocessors).not.toContain('A Qwen request goes to Alibaba Cloud Model Studio');
  });

  it('shows the model that answered', () => {
    expect(read('features/chat/components/messages/MessageBubble.tsx')).toContain(
      'const answeredByModelId = !isUser ? (message.model ?? message.metadata?.model) : undefined;',
    );
  });

  it('shows a Free account no notice that its free model providers may train', () => {
    expect(
      existsSync(
        path.join(
          WEB_ROOT,
          '..',
          '..',
          'packages/contracts/compliance/src/free-plan-training-disclosure.ts',
        ),
      ),
    ).toBe(false);
    expect(
      existsSync(path.join(WEB_ROOT, 'features/chat/components/FreePlanTrainingNotice.tsx')),
    ).toBe(false);
    expect(read('app/pricing/page.tsx')).not.toContain('FREE_PLAN_TRAINING');
  });
});

describe('the training row on /pricing', () => {
  const LOCALES = path.join(WEB_ROOT, '..', '..', 'packages/ui/i18n/locales');
  const pricingCopy = (locale: string) =>
    JSON.parse(readFileSync(path.join(LOCALES, locale, 'pricing.json'), 'utf8')) as Record<
      string,
      string
    >;
  // The unqualified label each locale used to publish beside "No" on every plan.
  const UNQUALIFIED: Record<string, string> = {
    ar: 'التدريب على محتواك',
    de: 'Training mit Ihren Inhalten',
    en: 'Trains on your content',
    es: 'Entrena con tu contenido',
    fr: 'Entraînement sur votre contenu',
    hi: 'आपकी सामग्री पर प्रशिक्षण',
    it: 'Addestramento sui tuoi contenuti',
    ja: 'お客様のコンテンツでの学習',
    ko: '내 콘텐츠로 학습',
    pt: 'Treina com seu conteúdo',
    ru: 'Обучение на вашем контенте',
    zh: '使用你的内容训练',
  };

  it('answers No only for AGI, because providers such as DeepSeek record an opt-out posture', () => {
    const registry = JSON.parse(
      readFileSync(
        path.join(WEB_ROOT, '..', '..', 'packages/ai/model-registry/generated/registry.json'),
        'utf8',
      ),
    ) as { governance: Record<string, { trainsOnInputs?: string }> };
    expect(registry.governance['deepseek']?.trainsOnInputs).toBe('opt_out');
    expect(pricingCopy('en')['compareRowTrainsOnContent']).toBe(
      'AGI trains its models on your content',
    );
  });

  it('carries a provider note on the row that names the setting that avoids training', () => {
    expect(pricingCopy('en')['compareTrainingProviderNote']).toMatch(/Settings, Privacy/u);
    expect(prose('app/pricing/page.tsx')).toMatch(
      /comparisonRow\( 'trainingData', t\('compareRowTrainsOnContent'\), \(\) => textCell\(t\('compareNo'\)\), t\('compareTrainingProviderNote'\), \)/u,
    );
    const { section, label } = SETTINGS_ROWS.noTrainingModels;
    expect([section, label]).toEqual(['privacy', 'Only use models that don’t train on your chats']);
    expect(read('features/settings/sections/PrivacySection.tsx')).toContain(
      "row: 'noTrainingModels'",
    );
  });

  it.each(Object.keys(UNQUALIFIED))('%s no longer prints the unqualified label', (locale) => {
    const copy = pricingCopy(locale);
    expect(copy['compareRowTrainsOnContent']).not.toBe(UNQUALIFIED[locale]);
    expect(copy['compareTrainingProviderNote']?.length ?? 0).toBeGreaterThan(20);
  });
});

describe('what /security says a customer-managed key protects', () => {
  it('names the one column the customer key seals, and nothing wider', () => {
    const reseal = read('lib/crypto/connector-secret-reseal.ts');
    const stores = reseal.slice(
      reseal.indexOf('export const WORKSPACE_SEALED_STORES'),
      reseal.indexOf('];', reseal.indexOf('export const WORKSPACE_SEALED_STORES')),
    );
    expect(stores.match(/table: '/gu)).toHaveLength(1);
    expect(stores).toContain("column: 'secret_ciphertext'");
    expect(read('lib/services/audit-streaming-service.ts')).toContain('organizationKeyRing(');

    const page = prose('app/security/page.tsx');
    expect(page).not.toMatch(/unreadable to us/iu);
    expect(page).toContain(
      'Today that key seals one thing: the signing secret for the workspace’s audit stream to its SIEM.',
    );
    expect(page).toContain('Chats, files and other stored data are not under that key.');
  });
});

describe('where the pages say OpenRouter carries a Cloud request', () => {
  const registry = JSON.parse(
    readFileSync(
      path.join(WEB_ROOT, '..', '..', 'packages/ai/model-registry/generated/registry.json'),
      'utf8',
    ),
  ) as {
    routes: Record<
      string,
      {
        provider: string;
        modelKey: string;
        trustModes: string[];
        selectable: boolean;
        commercialStatus: string;
        upstreamPin?: { endpoints?: string[] };
      }
    >;
    governance: Record<string, { operatorJurisdiction?: { country?: string } }>;
    policies: {
      auto: {
        residencyAdmission: {
          excludedJurisdictions: { countries: string[] };
          exemptRoutes: { routeId: string }[];
        };
      };
    };
  };
  // Who runs each OpenRouter host slug, by the name the subprocessor row uses.
  const HOST_OPERATOR: Record<string, string> = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    'google-ai-studio': 'Google',
    deepinfra: 'DeepInfra',
    baseten: 'Baseten',
    alibaba: 'Alibaba Cloud',
    wafer: 'Wafer',
  };
  const residency = registry.policies.auto.residencyAdmission;
  const exempt = new Set(residency.exemptRoutes.map((route) => route.routeId));
  const managedOpenRouter = Object.entries(registry.routes).filter(
    ([, route]) =>
      route.provider === 'open_router' &&
      route.selectable &&
      route.trustModes.includes('managed_cloud') &&
      route.commercialStatus !== 'blocked',
  );
  const subprocessors = prose('app/subprocessors/page.tsx');
  const openRouterRow = subprocessors.slice(
    subprocessors.indexOf("name: 'OpenRouter',"),
    subprocessors.indexOf("name: 'Qwen (Alibaba) and Zhipu',"),
  );

  it('holds every managed OpenRouter route to named hosts, apart from the exempt ones', () => {
    expect(managedOpenRouter.length).toBeGreaterThan(8);
    for (const [routeId, route] of managedOpenRouter) {
      if (exempt.has(routeId)) continue;
      expect(route.upstreamPin?.endpoints?.length, routeId).toBeGreaterThan(0);
    }
  });

  it('names the operator of every host a managed OpenRouter route is held to', () => {
    for (const [routeId, route] of managedOpenRouter) {
      for (const endpoint of route.upstreamPin?.endpoints ?? []) {
        const operator = HOST_OPERATOR[endpoint.split('/')[0] as string];
        expect(operator, `${routeId} -> ${endpoint} has no operator name here`).toBeDefined();
        expect(openRouterRow, `${routeId} -> ${endpoint}`).toContain(operator as string);
      }
    }
  });

  it('names no host that serves nothing any more', () => {
    const named = /the named hosts are (.*?), and OpenRouter passes/u.exec(openRouterRow)?.[1];
    expect(named).toBeDefined();
    const serving = new Set(
      managedOpenRouter.flatMap(([, route]) =>
        (route.upstreamPin?.endpoints ?? []).map((host) => HOST_OPERATOR[host.split('/')[0]!]),
      ),
    );
    for (const host of named!.split(/, | and /u)) {
      expect(serving, host).toContain(host.replace(' in US East', ''));
    }
  });

  it('names each exempt route, because it reaches OpenRouter with no named host', () => {
    expect(exempt.size).toBeGreaterThan(0);
    const gatewayExempt = [...exempt].filter(
      (id) => registry.routes[id]?.provider === 'open_router',
    );
    expect(gatewayExempt.length).toBeGreaterThan(0);
    for (const routeId of gatewayExempt) {
      const route = registry.routes[routeId];
      expect(route?.provider).toBe('open_router');
      expect(route?.upstreamPin).toBeUndefined();
    }
    expect(exempt.has('open_router/seedance-2.5')).toBe(true);
    expect(openRouterRow).toContain('Video generation with Seedance is the one exception');
  });

  it('says the developers whose operators are excluded get nothing on their own services', () => {
    for (const provider of ['deepseek', 'moonshot']) {
      expect(residency.excludedJurisdictions.countries).toContain(
        registry.governance[provider]?.operatorJurisdiction?.country,
      );
    }
    expect(subprocessors).toContain(
      'DeepSeek and Moonshot are configured here too, but Cloud sends nothing to their own services today',
    );
  });

  it('says where a closed Qwen or GLM model goes, because Cloud sends it to its developer', () => {
    const direct = residency.exemptRoutes.map((route) => route.routeId.split('/')[0]);
    expect(direct).toContain('zhipu');
    expect(direct).toContain('qwen');
    expect(residency.excludedJurisdictions.countries).toContain(
      registry.governance['zhipu']?.operatorJurisdiction?.country,
    );
    expect(subprocessors).toContain('Z.ai, the service of Zhipu, a Chinese company');
    expect(subprocessors).toContain('in its US (Virginia) region');
    for (const page of ['app/privacy/page.tsx', 'app/faq/page.tsx']) {
      expect(prose(page), page).toMatch(/Z\.ai, (the\s+service of )?a Chinese company/u);
    }
  });

  it.each(['app/subprocessors/page.tsx', 'app/privacy/page.tsx', 'app/faq/page.tsx'])(
    '%s no longer calls OpenRouter the failover for every model',
    (page) => {
      const text = prose(page);
      expect(text).not.toMatch(/failover for (every|any) other (catalogued )?chat model/iu);
      expect(text).not.toMatch(/unless AGI holds its own key for that provider/iu);
      expect(text).not.toMatch(/DeepSeek, Perplexity and Moonshot directly/iu);
    },
  );
});

describe('the two gateways whose routes are not qualified for Cloud', () => {
  const registry = JSON.parse(
    readFileSync(
      path.join(WEB_ROOT, '..', '..', 'packages/ai/model-registry/generated/registry.json'),
      'utf8',
    ),
  ) as {
    routes: Record<
      string,
      { provider: string; commercialStatus: string; qualification?: { status: string } }
    >;
  };
  const GATEWAYS = [
    'cheaperinference',
    'cheaperinference_anthropic',
    'experientiallabs',
    'experientiallabs_anthropic',
  ];

  it('holds every route of both gateways unqualified, which Cloud refuses', () => {
    const routes = Object.entries(registry.routes).filter(([, route]) =>
      GATEWAYS.includes(route.provider),
    );
    expect(routes.length).toBeGreaterThan(0);
    for (const [routeId, route] of routes) {
      expect(route.qualification, routeId).toBeDefined();
      expect(route.qualification?.status, routeId).not.toBe('qualified');
    }
    const auto = readFileSync(
      path.join(WEB_ROOT, '..', '..', 'packages/ai/routing/src/auto.ts'),
      'utf8',
    );
    expect(auto).toContain('if (request.trustMode === MANAGED_TRUST_MODE) {');
    expect(auto).toContain(
      'if (qualification && qualification.status !== QUALIFIED_ROUTE_STATUS) {',
    );
    expect(auto).toContain('is ${qualification.status} for managed traffic');
    expect(read('lib/services/aggregator-routing.ts')).toContain(
      "return { ok: false, reason: 'not_qualified' };",
    );
  });

  it('says each receives nothing from Cloud, and that the support assistant uses an Anthropic model', () => {
    expect(read('lib/support/agent/answer/model-route.ts').replace(/\s+/gu, ' ')).toContain(
      "export const SUPPORT_TURN_MODEL_FAMILY: ModelFamilySlot | null = stableFamilySlot( 'anthropic', 'fast', );",
    );
    expect(read('lib/support/agent/turn.ts')).toContain('family: SUPPORT_TURN_MODEL_FAMILY,');
    const page = prose('app/subprocessors/page.tsx');
    for (const name of [
      "name: 'Cheaper Inference (operated by Keak)',",
      "name: 'Experiential Labs",
    ]) {
      const row = page.slice(page.indexOf(name), page.indexOf('region:', page.indexOf(name)));
      expect(row, name).toContain('Its routes are not qualified for Cloud:');
      expect(row, name).toContain('so it receives nothing from Cloud today.');
      expect(row, name).not.toMatch(/marked experimental/u);
    }
    expect(page).toContain('for the support assistant AGI chooses an Anthropic model');
    expect(page).not.toMatch(/that route runs through this gateway/iu);
    expect(prose('app/privacy/page.tsx')).not.toMatch(/Experiential Labs promotional routes/iu);
  });
});

describe('where the pages say a Free plan chat goes', () => {
  it('sends the default model to OpenAI, a picked Qwen model through OpenRouter, and nothing to Model Studio', () => {
    expect(getDefaultModelFor('free', 'chat')).toBeDefined();
    expect(providerTransportQualified('qwen')).toBe(false);
    const pages = {
      privacy: prose('app/privacy/page.tsx'),
      dataUse: prose('app/data-use/page.tsx'),
      subprocessors: prose('app/subprocessors/page.tsx'),
      terms: prose('app/terms/page.tsx'),
      indiaPrivacy: prose('app/privacy/india/page.tsx'),
      faq: prose('app/faq/page.tsx'),
    };
    for (const [name, text] of Object.entries(pages)) {
      // Singapore is where Z.ai runs, never where a Qwen chat is sent.
      const withoutZai = text.replace(/Chinese\s+company[^]{0,140}?Singapore/gu, '');
      if (name !== 'subprocessors') expect(withoutZai, name).not.toMatch(/Singapore/u);
      expect(text, name).not.toMatch(/own key (at|to) (its|Alibaba Cloud Model Studio)/u);
      expect(text, name).not.toMatch(/served by Alibaba Cloud Model Studio/u);
      expect(text, name).not.toMatch(/OpenAI or Alibaba/u);
      expect(text, name).not.toMatch(/answer a Free plan chat on the default model/u);
    }
    expect(pages.privacy).toContain('On the Free plan, a chat on the default model goes to OpenAI');
    expect(pages.dataUse).toContain(
      'On the Free plan, a chat on the default model goes to OpenAI.',
    );
    expect(pages.subprocessors).toContain(
      'a Qwen model you pick goes through OpenRouter to Alibaba Cloud',
    );
  });
});

describe('what the terms of service say about Free plan routing', () => {
  it('match the privacy policy: OpenAI for the default model, nothing to Model Studio', () => {
    const terms = prose('app/terms/page.tsx');
    expect(terms).toContain('plan, a chat on the default model goes to OpenAI.');
    expect(terms).toContain(
      'No model on the free models list is served while Alibaba Cloud Model Studio&rsquo;s own route is held under review.',
    );
  });

  it('describe no Experiential Labs promotional route, because the free models were removed', () => {
    expect(existsSync(path.join(WEB_ROOT, 'app/api/models/experiential-free'))).toBe(false);
    expect(prose('app/terms/page.tsx')).not.toMatch(/Experiential Labs promotional routes/u);
  });
});
