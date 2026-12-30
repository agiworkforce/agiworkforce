/**
 * Every secret pattern the platform matches, in one registry, and the policies
 * that say which of them each use applies and what a match becomes.
 *
 * A policy is an ordered list of rules with a replacement, because order and
 * replacement are part of each use's output: the log sink names the kind of
 * secret, telemetry and Guardian evidence say only that something was removed,
 * a support transcript labels each redaction for the human reading it. The
 * variants of one shape (a JWT with a bounded or unbounded signature, an API
 * key of 16, 20 or 32 characters) are separate rules so the difference is
 * visible here rather than hidden in four files; consolidating two of them
 * changes an output and belongs in its own change with its fixture.
 *
 * Every rule stays linear on hostile input. Where a second run follows a
 * required literal, either the first run is bounded, or a start that must fail
 * like the one before it is not tried again (`JWT_START`), or the search stops
 * at the last place a match can end (`end`). The policy timing test measures how
 * the cost of every policy grows, and the web ReDoS test the detection rules.
 */

export type SecretRuleSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface SecretPatternRule {
  readonly label: string;
  readonly severity: SecretRuleSeverity;
  /** Run through `redactWithSteps` or `ruleMatches`, which keep a rule with an `end` linear. */
  readonly pattern: RegExp;
  /**
   * Captures, without consuming it, what every match ends with. Behind the last end nothing can
   * match, and a search there would read the rest of the text again for each start in it.
   */
  readonly end?: RegExp;
  /** Safe to assert on in outbound payloads without drowning in false positives. */
  readonly assertable?: boolean;
  /** How likely a match is a real secret rather than a lookalike. */
  readonly confidence?: 'high' | 'low';
}

const PRIVATE_KEY_MARKER = String.raw`(?:(?:RSA|EC|DSA|OPENSSH|ENCRYPTED|PGP) )?PRIVATE KEY(?: BLOCK)?-----`;

/** From a BEGIN to the first END after it. */
function keyBlock(marker: string) {
  return {
    pattern: new RegExp(`-----BEGIN ${marker}[\\s\\S]*?-----END ${marker}`, 'g'),
    end: new RegExp(`(?=(-----END ${marker}))`, 'g'),
  };
}

/** What a diff, a log, a search or a numbered listing puts in front of a line. */
const LINE_PREFIX = String.raw`(?:[^\n=]{0,60}[ \t|:>\]-])?[-+]?["'\x60]?`;
/** How a line ends when it is a string in source code, or nothing. */
const LINE_SUFFIX = String.raw`(?:\\[nr])*["'\x60]?,?(?:[ \t]*[+\\])?[ \t\r]*`;
const KEY_LINE = String.raw`${LINE_PREFIX}[A-Za-z0-9+/]{40,}={0,2}${LINE_SUFFIX}(?=\n|$)`;
/**
 * A line between the marker and the key. The look ahead says once whether the line is one: matched
 * by its parts, a line that names several headers matches in several ways, and lines multiply them.
 */
const KEY_HEADER_LINE = String.raw`(?=[^\n]{0,60}(?:Proc-Type|DEK-Info|Version|Comment):|(?:[^\n=]{0,60}[|:>]|[ \t]*\d{1,6}\t)?[ \t\r]*\n)[^\n]*`;
const KEY_ON_ONE_LINE = String.raw`(?:\\+[nr]|[ \t])*(?:(?:Proc-Type|DEK-Info):[^\\\n]{0,200}(?:\\+[nr])+){0,2}[A-Za-z0-9+/]{40}(?:\\+[nr]|[A-Za-z0-9+/= \t])*`;

/**
 * The first `eyJ` of a run. What follows the run decides whether it heads a token, so a later `eyJ`
 * of the same run fails wherever the first one does. The look back comes after the match, because an
 * engine that does not skip ahead to an `eyJ` would else read the run back from every letter.
 */
const JWT_START = String.raw`eyJ(?<!eyJ[A-Za-z0-9_-]*?eyJ)`;

/** `pass` alone is an ordinary word, so it counts as a name only straight before its separator. */
const PASSWORD_NAME = String.raw`(password|passwd|passphrase|pwd|(?<![A-Za-z0-9])pass(?=\\*["'][ \t]{0,16}:|=|%(?:25){0,3}3D))(?:\\*["']|%(?:25){0,3}22)?`;
/** What a message says of a password without naming one: "Password is required". */
const SAID_OF_A_PASSWORD =
  'an?|already|also|being|blank|changed|correct|disabled|empty|enabled|encrypted|expired|hashed|in|incorrect|invalid|less|longer|managed|missing|needed|never|no|not|null|only|optional|required|reset|same|set|shorter|still|stored|the|to|too|undefined|unset|weak|wrong';
/** `=`, `:` or `=>`, plain or as a URL writes them, or the word "is" before anything but a remark. */
const PASSWORD_SEPARATOR = String.raw`(?:[ \t]{0,16}(?:=>?|:|%(?:25){0,3}3[AD])[ \t]{0,16}|[ \t]{1,16}is[ \t]{1,16}(?!(?:${SAID_OF_A_PASSWORD})(?![A-Za-z0-9])))`;
/**
 * A quoted value ends at a quote behind as many backslashes as the one that opened it. A quote
 * inside the value carries more, so it does not end it.
 */
const PASSWORD_VALUE = String.raw`(?:(\\*)(["'])(?:(?!(?<!\\)\2\3)[^\n])*(?:\2\3)?|[^\s,'"}&;]+)`;

export const SECRET_PATTERN_RULES = Object.freeze({
  'private-key': {
    label: 'Private key block',
    severity: 'critical',
    ...keyBlock(PRIVATE_KEY_MARKER),
  },
  /**
   * A key whose END was cut off with the rest of the text. Runs after `private-key`. Whether the
   * lines are a key and not paths or checksums is for `keptUnlessKey` to say.
   */
  'private-key-cut-short': {
    label: 'Private key block',
    severity: 'critical',
    pattern: new RegExp(
      `-----BEGIN ${PRIVATE_KEY_MARKER}(?:${KEY_ON_ONE_LINE}|${LINE_SUFFIX}(?:\\n${KEY_HEADER_LINE}){0,6}\\n${KEY_LINE})` +
        `(?:\\n${KEY_LINE})*(?:\\n[ \\t]*(?:\\d{1,6}\\t)?[-+]?["'\\x60]?[A-Za-z0-9+/]{1,80}={0,2}${LINE_SUFFIX}(?=\\n|$))?`,
      'g',
    ),
  },
  'private-key-any-type': {
    label: 'Private key block',
    severity: 'critical',
    ...keyBlock('[A-Z ]*PRIVATE KEY-----'),
  },
  'private-key-header': {
    label: 'Private Key',
    severity: 'critical',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
    assertable: false,
    confidence: 'high',
  },
  'aws-secret-assignment': {
    label: 'AWS secret or session token assignment',
    severity: 'critical',
    pattern:
      /\b(aws[_-]?(?:secret[_-]?access[_-]?key|session[_-]?token))\b["']?\s*[=:]\s*["']?(?!\[REDACTED)[^\s,'"}]{8,}["']?/gi,
  },
  'aws-secret-key': {
    label: 'AWS Secret Key',
    severity: 'critical',
    pattern: /aws[_-]?secret[_-]?access[_-]?key[=:]\s*["']?[A-Za-z0-9/+=]{40}["']?/i,
    assertable: false,
    confidence: 'high',
  },
  'anthropic-api-key': {
    label: 'Anthropic API key',
    severity: 'critical',
    pattern: /sk-ant-[a-zA-Z0-9_-]{20,}/g,
  },
  'openai-project-key': {
    label: 'OpenAI project key',
    severity: 'critical',
    pattern: /sk-proj-[A-Za-z0-9_-]{20,}/g,
  },
  'generic-api-key': {
    label: 'API key',
    severity: 'high',
    pattern: /sk-[a-zA-Z0-9_-]{20,}/g,
  },
  'generic-api-key-alphanumeric': {
    label: 'API key',
    severity: 'high',
    pattern: /sk-[A-Za-z0-9]{20,}/g,
  },
  'generic-api-key-16': {
    label: 'API key',
    severity: 'high',
    pattern: /sk-[A-Za-z0-9_-]{16,}/g,
  },
  'generic-api-key-32': {
    label: 'Anthropic/OpenAI API Key',
    severity: 'critical',
    pattern: /sk-[A-Za-z0-9_-]{32,}/,
    assertable: true,
    confidence: 'low',
  },
  /** A word such as `task-management-application` holds `sk-` too, so a key needs a dense part. */
  'generic-api-key-dense': {
    label: 'API key',
    severity: 'high',
    pattern: /\bsk-(?=[A-Za-z0-9_-]{0,48}?[A-Za-z0-9]{16})[A-Za-z0-9_-]+/g,
  },
  /** Stripe, OpenAI, Anthropic and webhook secrets by their prefix, from 12 characters on. */
  'prefixed-vendor-key-12': {
    label: 'API key',
    severity: 'critical',
    pattern: /\b(?:sk|pk|rk|whsec)[-_](?:live|test|proj|ant)?[-_]?[A-Za-z0-9_-]{12,}/g,
  },
  'google-api-key': {
    label: 'Google API key',
    severity: 'critical',
    pattern: /AIza[a-zA-Z0-9_-]{30,}/g,
  },
  'google-api-key-20': {
    label: 'Google API key',
    severity: 'critical',
    pattern: /AIza[A-Za-z0-9_-]{20,}/g,
  },
  'google-api-key-exact': {
    label: 'Google API Key',
    severity: 'critical',
    pattern: /AIza[0-9A-Za-z_-]{35}/,
    assertable: false,
    confidence: 'high',
  },
  'groq-api-key': {
    label: 'Groq API key',
    severity: 'critical',
    pattern: /gsk_[a-zA-Z0-9]{48,}/g,
  },
  'stripe-key': {
    label: 'Stripe key',
    severity: 'critical',
    pattern: /(?:sk|pk|rk)_(?:test|live)_[a-zA-Z0-9]{24,}/g,
  },
  'stripe-key-16': {
    label: 'Stripe key',
    severity: 'critical',
    pattern: /(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9_]{16,}/g,
  },
  'stripe-or-webhook-secret': {
    label: 'Stripe or webhook secret',
    severity: 'critical',
    pattern: /(?:sk|rk|whsec)_[A-Za-z0-9_-]{16,}/g,
  },
  'webhook-secret': {
    label: 'Webhook secret',
    severity: 'critical',
    pattern: /\bwhsec_[A-Za-z0-9+/=_-]{16,}/g,
  },
  'npm-token': {
    label: 'npm token',
    severity: 'critical',
    pattern: /\bnpm_[A-Za-z0-9]{30,}/g,
  },
  /** The prefix is the one E2B's own SDK names; its length is not documented. */
  'sandbox-provider-key': {
    label: 'E2B API key',
    severity: 'critical',
    pattern: /\be2b_[A-Za-z0-9]{20,}/g,
  },
  'gitlab-token': {
    label: 'GitLab token',
    severity: 'critical',
    pattern: /\bglpat-[A-Za-z0-9_.-]{20,}/g,
  },
  'stripe-live-key': {
    label: 'Stripe Live Key',
    severity: 'critical',
    pattern: /sk_live_[A-Za-z0-9]{24,}/,
    assertable: true,
    confidence: 'high',
  },
  'stripe-test-key': {
    label: 'Stripe Test Key',
    severity: 'high',
    pattern: /sk_test_[A-Za-z0-9]{24,}/,
    assertable: true,
    confidence: 'low',
  },
  'aws-access-key': {
    label: 'AWS access key',
    severity: 'critical',
    pattern: /A(?:KIA|SIA)[A-Z0-9]{16}/g,
  },
  'aws-access-key-id': {
    label: 'AWS Access Key',
    severity: 'critical',
    pattern: /AKIA[0-9A-Z]{16}/,
    assertable: false,
    confidence: 'high',
  },
  'github-token': {
    label: 'GitHub token',
    severity: 'critical',
    pattern: /gh[psour]_[a-zA-Z0-9]{30,}/g,
  },
  'github-token-any': {
    label: 'GitHub token',
    severity: 'critical',
    pattern: /(?:github_pat|gh[pousr])_[A-Za-z0-9_]{20,}/g,
  },
  'github-token-16': {
    label: 'GitHub token',
    severity: 'critical',
    pattern: /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
  },
  'github-personal-token': {
    label: 'GitHub Token',
    severity: 'critical',
    pattern: /ghp_[a-zA-Z0-9]{36}/,
    assertable: false,
    confidence: 'high',
  },
  'github-oauth-token': {
    label: 'GitHub OAuth',
    severity: 'critical',
    pattern: /gho_[a-zA-Z0-9]{36}/,
    assertable: false,
    confidence: 'high',
  },
  'github-pat': {
    label: 'GitHub personal access token',
    severity: 'critical',
    pattern: /github_pat_[a-zA-Z0-9_]{22,}/g,
  },
  'xai-api-key': {
    label: 'xAI API key',
    severity: 'critical',
    pattern: /xai-[a-zA-Z0-9]{20,}/g,
  },
  'slack-token-any-type': {
    label: 'Slack token',
    severity: 'critical',
    pattern: /xox[abposr]-[A-Za-z0-9-]{10,}/g,
  },
  'slack-token': {
    label: 'Slack token',
    severity: 'critical',
    pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  },
  jwt: {
    label: 'JWT',
    severity: 'high',
    pattern: new RegExp(
      String.raw`${JWT_START}[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}`,
      'g',
    ),
  },
  'jwt-any-signature': {
    label: 'JWT',
    severity: 'high',
    pattern: new RegExp(
      String.raw`${JWT_START}[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+`,
      'g',
    ),
  },
  'jwt-short-signature': {
    label: 'JWT',
    severity: 'high',
    pattern: new RegExp(
      String.raw`${JWT_START}[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}`,
      'g',
    ),
  },
  'jwt-short-parts': {
    label: 'JWT',
    severity: 'high',
    pattern: new RegExp(
      String.raw`${JWT_START}[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}`,
      'g',
    ),
  },
  'jwt-header-payload': {
    label: 'JWT',
    severity: 'critical',
    pattern: /eyJ[A-Za-z0-9_-]{20,256}\.[A-Za-z0-9_-]{20,4096}/,
    assertable: true,
    confidence: 'low',
  },
  'bearer-token': {
    label: 'Bearer token',
    severity: 'high',
    pattern: /bearer\s+[a-zA-Z0-9._\-/+=]{8,}/gi,
  },
  'bearer-token-20': {
    label: 'Bearer Token',
    severity: 'high',
    pattern: /Bearer\s+[A-Za-z0-9_-]{20,}/,
    assertable: true,
    confidence: 'low',
  },
  'authorization-scheme': {
    label: 'Authorization credential',
    severity: 'high',
    pattern: /\b(bearer|basic|digest)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  },
  'bearer-or-basic-credential': {
    label: 'Authorization credential',
    severity: 'high',
    pattern: /\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  },
  'authorization-header': {
    label: 'Authorization header',
    severity: 'high',
    pattern: /((?:proxy-)?authorization["']?\s*[:=]\s*)[^\r\n]+/gi,
  },
  'basic-auth': {
    label: 'Basic Auth',
    severity: 'high',
    pattern: /Basic\s+[a-zA-Z0-9+/=]{20,}/,
    assertable: false,
    confidence: 'low',
  },
  'named-secret': {
    label: 'Named secret',
    severity: 'high',
    pattern:
      /(api[_-]?key|apikey|secret[_-]?key|access[_-]?token|auth[_-]?token|\bsecret\b|\btoken\b)["']?\s*[=:]\s*["']?(?!\[REDACTED)[^\s,'"}]{8,}["']?/gi,
  },
  'compound-named-secret': {
    label: 'Named secret with a compound field name',
    severity: 'high',
    // `_` is a word character, so the named-secret rule's \bsecret\b never fires on
    // snake_case field names such as `session_secret`. The leading boundary is consumed
    // rather than asserted so the benign-`*_key` exclusion cannot be sidestepped by
    // restarting the match one character into the field name.
    pattern:
      /(^|[^A-Za-z0-9_-])((?!(?:public|idempotency|partition|primary|foreign|composite|sort|row|object|cache|shard|group|index|locale|translation|column|query|search|route|storage|bucket|blob|map|dedupe?)[_-]keys?[^A-Za-z0-9])[A-Za-z0-9]+(?:[_-][A-Za-z0-9]+)*?[_-](?:secrets?|tokens?|passphrases?|credentials?|keys?))["']?\s*[=:]\s*["']?(?!\[REDACTED)[^\s,'"}]{8,}["']?/gi,
  },
  'named-credential-assignment': {
    label: 'Named credential assignment',
    severity: 'high',
    pattern:
      /\b([A-Za-z0-9_]{0,32}(?:password|passwd|api[_-]?key|apikey|secret[_-]?key|client[_-]?secret|access[_-]?token|auth[_-]?token|refresh[_-]?token))["']?\s*[=:]\s*["']?[^\s,'"}]{8,}/gi,
  },
  /** Wide on purpose: `withoutNamedCredential` decides by the name and the value. */
  'credential-assignment': {
    label: 'Credential assignment',
    severity: 'high',
    pattern:
      /(?<![A-Za-z0-9_-])([A-Za-z0-9_-]{0,64}?(?:password|passwd|pwd|passphrase|credential|secret|token|key)s?)(["']?[ \t]*[=:][ \t]*["']?)([^\s,'"}]{8,})/gi,
  },
  'password-argument': {
    label: 'Password argument',
    severity: 'high',
    pattern:
      /(\b(?:mysql|mysqldump|mysqladmin|mariadb|sshpass)\b[^\n]{0,200}?[ \t]-p[ \t]+|--password(?:=|[ \t]+))(\S+)/gi,
  },
  'quoted-credential-assignment': {
    label: 'Credential assignment',
    severity: 'high',
    pattern:
      /((?:password|passwd|secret|token|api[_-]?key|apikey|credential)[A-Za-z0-9_-]{0,64}["']?\s{0,16}[:=]\s{0,16})(["']?)[^\s"',;)\]}]{6,}\2/gi,
  },
  'generic-api-key-assignment': {
    label: 'Generic API Key',
    severity: 'high',
    pattern: /api[_-]?key[=:]\s*["']?[a-zA-Z0-9]{20,}["']?/i,
    assertable: false,
    confidence: 'low',
  },
  'generic-secret-assignment': {
    label: 'Generic Secret',
    severity: 'high',
    pattern: /secret[=:]\s*["']?[a-zA-Z0-9]{20,}["']?/i,
    assertable: false,
    confidence: 'low',
  },
  'password-assignment': {
    label: 'Password in URL',
    severity: 'critical',
    pattern: /password[=:][^&\s]{8,}/i,
    assertable: false,
    confidence: 'low',
  },
  /**
   * A password that follows its name, quoted or not, whatever its length. The sink that keeps a
   * line which only mentions a password uses this in place of `password-line`.
   */
  'password-value': {
    label: 'Password after its name',
    severity: 'critical',
    pattern: new RegExp(
      `${PASSWORD_NAME}${PASSWORD_SEPARATOR}(?!\\[REDACTED)${PASSWORD_VALUE}`,
      'gi',
    ),
  },
  'password-line': {
    label: 'Password-bearing line',
    severity: 'critical',
    pattern: /^.*\bpassw(?:or)?d\b.*$/gim,
  },
  'database-url-credentials': {
    label: 'Database URL credentials',
    severity: 'critical',
    pattern: /(postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s/:@]{1,256}:[^\s]{1,512}@/gi,
  },
  'url-credentials': {
    label: 'Credentials in a URL',
    severity: 'critical',
    pattern: /\b([a-z][a-z0-9+.-]{0,31}):\/\/[^\s:@/]{0,256}:[^\s@/]{1,256}@/gi,
  },
  'postgres-url-credentials': {
    label: 'Database URL with Credentials',
    severity: 'critical',
    pattern: /postgres(ql)?:\/\/[^\s:/@]{1,256}:[^\s@/]{1,256}@[^\s/]{1,256}/i,
    assertable: false,
    confidence: 'high',
  },
  'mongodb-url-credentials': {
    label: 'MongoDB URL with Credentials',
    severity: 'critical',
    pattern: /mongodb(\+srv)?:\/\/[^\s:/@]{1,256}:[^\s@/]{1,256}@[^\s/]{1,256}/i,
    assertable: false,
    confidence: 'high',
  },
  'neon-connection-string': {
    label: 'Neon Connection String',
    severity: 'critical',
    pattern: /NEON_DATABASE_URL[=:][^\s]{8,}/,
    assertable: true,
    confidence: 'high',
  },
  'payment-card-number': {
    label: 'Payment card number',
    severity: 'critical',
    pattern: /\b(?:\d{4}[ \t-]){3}\d{4}\b|\b\d{4}[ \t-]\d{6}[ \t-]\d{5}\b|\b[3-6]\d{12,18}\b/g,
  },
  'credit-card-number': {
    label: 'Credit Card',
    severity: 'critical',
    pattern: /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13})\b/,
    assertable: false,
    confidence: 'low',
  },
  'us-ssn': {
    label: 'SSN Pattern',
    severity: 'critical',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/,
    assertable: false,
    confidence: 'low',
  },
  'opaque-token': {
    label: 'Opaque token',
    severity: 'medium',
    pattern: /[A-Za-z0-9+/]{40,}={0,2}|[A-Za-z0-9_+=-]{32,}/g,
  },
} satisfies Record<string, SecretPatternRule>);

export type SecretRuleId = keyof typeof SECRET_PATTERN_RULES;

export type RedactionReplacement = string | ((match: string, ...groups: string[]) => string);

export interface RedactionStep {
  readonly rule: SecretRuleId;
  readonly replacement: RedactionReplacement;
}

const REDACTED = '[REDACTED]';

function hasMixedCharacterClasses(token: string): boolean {
  return /[a-z]/.test(token) && /[A-Z]/.test(token) && /[0-9]/.test(token);
}

/**
 * A cut key as [REDACTED], or the text as it is when its long lines are paths or checksums: the
 * lines of a key hold capitals, small letters and digits together.
 */
function keptUnlessKey(match: string): string {
  const lines = match.match(/[A-Za-z0-9+/]{40,}/g) ?? [];
  return hasMixedCharacterClasses(lines.join('')) ? REDACTED : match;
}

const CREDENTIAL_WORDS = /^(?:password|passwd|pwd|passphrase|credential|secret|token)s?$/;
const HARMLESS_KEYS =
  /^(?:public|publishable|idempotency|partition|primary|foreign|composite|sort|row|object|cache|shard|group|index|locale|translation|column|query|search|route|storage|bucket|blob|map|dedupe?)$/;

function namesCredential(name: string): boolean {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[_-]+/)
    .filter((word) => word !== '');
  const last = words[words.length - 1] ?? '';
  if (CREDENTIAL_WORDS.test(last) || last === 'apikey') return true;
  return (
    /^keys?$/.test(last) && words.length > 1 && !HARMLESS_KEYS.test(words[words.length - 2] ?? '')
  );
}

/** The value is an expression of source code or a shell, not the secret itself. */
function isCodeReference(value: string): boolean {
  return (
    /^(?:[$:]|-----)/.test(value) ||
    /[()[\]<>{]|::/.test(value) ||
    /^[A-Za-z_]+(?:\.[A-Za-z_]+)+$/.test(value) ||
    /^[A-Z][A-Z0-9]*_[A-Z0-9_]*=?$/.test(value)
  );
}

const KNOWN_CREDENTIAL_NAME =
  /(?:api[_-]?key|secret[_-]?key|access[_-]?(?:key|token)|auth[_-]?token|session[_-]?token)$/i;

function isPlainWords(value: string): boolean {
  return value
    .replace(/^`+|`+$/g, '')
    .replace(/^[*&!]/, '')
    .split(/[-_.:/]+/)
    .every((word) => word === '' || /^(?:[A-Za-z]+|v?[0-9]{1,3})$/.test(word));
}

/**
 * Under a compound name a count is no secret, and neither are plain words where the line is code:
 * `refresh_token = current_token`, `const DRAFT_KEY = 'agi-draft:v1'`, or a pattern. Written as a
 * shell writes a variable, `DB_PASSWORD=correcthorse` is one.
 */
function isOrdinaryUnderCompoundName(name: string, between: string, value: string): boolean {
  if (!/[_-]/.test(name) || KNOWN_CREDENTIAL_NAME.test(name)) return false;
  if (/^[0-9_]+$/.test(value)) return /s$/i.test(name);
  const isShellVariable = !/[a-z]/.test(name) && /^=["']?$/.test(between);
  return !isShellVariable && (isPlainWords(value) || /[|\\]/.test(value));
}

function withoutNamedCredential(match: string, name = '', between = '', value = ''): string {
  const bare = value.replace(/;+$/, '');
  if (
    bare.length < 8 ||
    !namesCredential(name) ||
    isCodeReference(bare) ||
    isOrdinaryUnderCompoundName(name, between, bare)
  ) {
    return match;
  }
  return `${name}${between}${REDACTED}`;
}

function withoutPasswordArgument(match: string, flag = '', value = ''): string {
  return isCodeReference(value) || /^[/.~]/.test(value) || /^[0-9:.]+$/.test(value)
    ? match
    : `${flag}${REDACTED}`;
}

/**
 * The detection registry the web leak detector and secrets audit read, in the
 * order they have always scanned it.
 */
export const SECRET_DETECTION_RULES: readonly SecretRuleId[] = Object.freeze([
  'generic-api-key-32',
  'stripe-live-key',
  'stripe-test-key',
  'jwt-header-payload',
  'neon-connection-string',
  'bearer-token-20',
  'google-api-key-exact',
  'aws-access-key-id',
  'aws-secret-key',
  'github-personal-token',
  'github-oauth-token',
  'postgres-url-credentials',
  'mongodb-url-credentials',
  'private-key-header',
  'generic-api-key-assignment',
  'generic-secret-assignment',
  'password-assignment',
  'basic-auth',
  'us-ssn',
  'credit-card-number',
]);

export const REDACTION_POLICIES = Object.freeze({
  /** Log sinks: every match names the kind of secret it was. */
  log: [
    { rule: 'private-key', replacement: '[REDACTED_PRIVATE_KEY]' },
    { rule: 'aws-secret-assignment', replacement: '$1=[REDACTED_AWS_SECRET]' },
    { rule: 'anthropic-api-key', replacement: '[REDACTED_ANTHROPIC_KEY]' },
    { rule: 'generic-api-key', replacement: '[REDACTED_API_KEY]' },
    { rule: 'google-api-key', replacement: '[REDACTED_GOOGLE_KEY]' },
    { rule: 'groq-api-key', replacement: '[REDACTED_GROQ_KEY]' },
    { rule: 'stripe-key', replacement: '[REDACTED_STRIPE_KEY]' },
    { rule: 'aws-access-key', replacement: '[REDACTED_AWS_KEY]' },
    { rule: 'github-token', replacement: '[REDACTED_GITHUB_TOKEN]' },
    { rule: 'github-pat', replacement: '[REDACTED_GITHUB_TOKEN]' },
    { rule: 'xai-api-key', replacement: '[REDACTED_XAI_KEY]' },
    { rule: 'slack-token', replacement: '[REDACTED_SLACK_TOKEN]' },
    { rule: 'jwt', replacement: '[REDACTED_JWT]' },
    { rule: 'bearer-token', replacement: 'Bearer [REDACTED_TOKEN]' },
    { rule: 'named-secret', replacement: '$1=[REDACTED]' },
    { rule: 'compound-named-secret', replacement: '$1$2=[REDACTED]' },
    { rule: 'database-url-credentials', replacement: '$1://[CREDENTIALS_REDACTED]@' },
    { rule: 'payment-card-number', replacement: REDACTED },
    { rule: 'sandbox-provider-key', replacement: '[REDACTED_SANDBOX_KEY]' },
    { rule: 'npm-token', replacement: '[REDACTED_NPM_TOKEN]' },
    { rule: 'gitlab-token', replacement: '[REDACTED_GITLAB_TOKEN]' },
    { rule: 'password-value', replacement: '$1=[REDACTED]' },
    { rule: 'password-line', replacement: '[REDACTED LINE]' },
  ],
  /**
   * The website's logs, spans and error reports. The shapes it has always masked come out as its
   * plain marker, every other rule is the log policy's. A line that only mentions a password, such
   * as "Password reset requested", stays readable, so `password-value` takes the value instead.
   */
  webLog: [
    { rule: 'database-url-credentials', replacement: '$1://[CREDENTIALS_REDACTED]@' },
    { rule: 'url-credentials', replacement: '$1://[CREDENTIALS_REDACTED]@' },
    { rule: 'bearer-or-basic-credential', replacement: '[redacted]' },
    { rule: 'bearer-token', replacement: 'Bearer [REDACTED_TOKEN]' },
    { rule: 'jwt-short-parts', replacement: '[redacted]' },
    { rule: 'prefixed-vendor-key-12', replacement: '[redacted]' },
    { rule: 'github-token-16', replacement: '[redacted]' },
    { rule: 'github-token-any', replacement: '[redacted]' },
    { rule: 'google-api-key-20', replacement: '[redacted]' },
    { rule: 'slack-token-any-type', replacement: '[redacted]' },
    { rule: 'private-key', replacement: '[REDACTED_PRIVATE_KEY]' },
    { rule: 'private-key-cut-short', replacement: keptUnlessKey },
    { rule: 'aws-secret-assignment', replacement: '$1=[REDACTED_AWS_SECRET]' },
    { rule: 'generic-api-key', replacement: '[REDACTED_API_KEY]' },
    { rule: 'groq-api-key', replacement: '[REDACTED_GROQ_KEY]' },
    { rule: 'stripe-key', replacement: '[REDACTED_STRIPE_KEY]' },
    { rule: 'aws-access-key', replacement: '[REDACTED_AWS_KEY]' },
    { rule: 'xai-api-key', replacement: '[REDACTED_XAI_KEY]' },
    { rule: 'sandbox-provider-key', replacement: '[REDACTED_SANDBOX_KEY]' },
    { rule: 'npm-token', replacement: '[REDACTED_NPM_TOKEN]' },
    { rule: 'gitlab-token', replacement: '[REDACTED_GITLAB_TOKEN]' },
    { rule: 'named-secret', replacement: '$1=[REDACTED]' },
    { rule: 'compound-named-secret', replacement: '$1$2=[REDACTED]' },
    { rule: 'password-value', replacement: '$1=[REDACTED]' },
    { rule: 'payment-card-number', replacement: REDACTED },
  ],
  /** Product telemetry: a match says only that something was removed. */
  telemetry: [
    { rule: 'private-key', replacement: REDACTED },
    { rule: 'private-key-cut-short', replacement: keptUnlessKey },
    { rule: 'jwt-any-signature', replacement: REDACTED },
    { rule: 'bearer-token', replacement: REDACTED },
    { rule: 'anthropic-api-key', replacement: REDACTED },
    { rule: 'openai-project-key', replacement: REDACTED },
    { rule: 'generic-api-key-alphanumeric', replacement: REDACTED },
    { rule: 'stripe-key-16', replacement: REDACTED },
    { rule: 'groq-api-key', replacement: REDACTED },
    { rule: 'xai-api-key', replacement: REDACTED },
    { rule: 'slack-token', replacement: REDACTED },
    { rule: 'github-pat', replacement: REDACTED },
    { rule: 'github-token', replacement: REDACTED },
    { rule: 'google-api-key', replacement: REDACTED },
    { rule: 'aws-access-key', replacement: REDACTED },
    { rule: 'url-credentials', replacement: '$1://[REDACTED]@' },
    { rule: 'named-credential-assignment', replacement: '$1=[REDACTED]' },
  ],
  /**
   * Text on its way to a model. It loses what the CLI takes out of tool output and stays readable
   * as code; both are tested with the samples in `__fixtures__/secret-samples.json`.
   */
  model: [
    { rule: 'private-key', replacement: REDACTED },
    { rule: 'private-key-cut-short', replacement: keptUnlessKey },
    { rule: 'jwt-any-signature', replacement: REDACTED },
    { rule: 'bearer-token', replacement: `Bearer ${REDACTED}` },
    { rule: 'anthropic-api-key', replacement: REDACTED },
    { rule: 'generic-api-key-dense', replacement: REDACTED },
    { rule: 'stripe-key-16', replacement: REDACTED },
    { rule: 'webhook-secret', replacement: REDACTED },
    { rule: 'groq-api-key', replacement: REDACTED },
    { rule: 'xai-api-key', replacement: REDACTED },
    { rule: 'slack-token', replacement: REDACTED },
    { rule: 'github-pat', replacement: REDACTED },
    { rule: 'github-token', replacement: REDACTED },
    { rule: 'gitlab-token', replacement: REDACTED },
    { rule: 'npm-token', replacement: REDACTED },
    { rule: 'google-api-key', replacement: REDACTED },
    { rule: 'aws-access-key', replacement: REDACTED },
    { rule: 'url-credentials', replacement: `$1://${REDACTED}@` },
    { rule: 'credential-assignment', replacement: withoutNamedCredential },
    { rule: 'password-argument', replacement: withoutPasswordArgument },
  ],
  /** A support transcript a person reads: each redaction says what it hid. */
  content: [
    { rule: 'generic-api-key-32', replacement: '[redacted:api-key]' },
    { rule: 'stripe-live-key', replacement: '[redacted:stripe-live-key]' },
    { rule: 'stripe-test-key', replacement: '[redacted:stripe-test-key]' },
    { rule: 'jwt-header-payload', replacement: '[redacted:jwt]' },
    { rule: 'neon-connection-string', replacement: '[redacted:database-url]' },
    { rule: 'bearer-token-20', replacement: '[redacted:bearer-token]' },
  ],
  /** Guardian finding evidence, which also removes unrecognised high-entropy tokens. */
  evidence: [
    { rule: 'private-key-any-type', replacement: '[REDACTED PRIVATE KEY]' },
    { rule: 'authorization-header', replacement: '$1[REDACTED]' },
    { rule: 'authorization-scheme', replacement: '$1 [REDACTED]' },
    { rule: 'jwt-short-signature', replacement: REDACTED },
    { rule: 'github-token-any', replacement: REDACTED },
    { rule: 'generic-api-key-16', replacement: REDACTED },
    { rule: 'stripe-or-webhook-secret', replacement: REDACTED },
    { rule: 'google-api-key-20', replacement: REDACTED },
    { rule: 'aws-access-key-id', replacement: REDACTED },
    { rule: 'slack-token', replacement: REDACTED },
    { rule: 'quoted-credential-assignment', replacement: '$1$2[REDACTED]$2' },
    {
      rule: 'opaque-token',
      replacement: (token: string) => (hasMixedCharacterClasses(token) ? REDACTED : token),
    },
  ],
} satisfies Record<string, readonly RedactionStep[]>);

export type RedactionPolicy = keyof typeof REDACTION_POLICIES;

/** Each rule's pattern, matching every occurrence. */
const GLOBAL_PATTERNS = Object.fromEntries(
  Object.entries(SECRET_PATTERN_RULES).map(([rule, { pattern }]) => [
    rule,
    new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`),
  ]),
) as Record<SecretRuleId, RegExp>;

/** The text up to the last place where a match of the rule can end. */
function searchedText(text: string, rule: SecretRuleId): string {
  const { end }: SecretPatternRule = SECRET_PATTERN_RULES[rule];
  if (!end) return text;
  let length = 0;
  for (const found of text.matchAll(end)) length = found.index + (found[1] ?? '').length;
  return text.slice(0, length);
}

/** Every match of a rule, with its position in the text. */
export function ruleMatches(text: string, rule: SecretRuleId): IterableIterator<RegExpExecArray> {
  return searchedText(text, rule).matchAll(GLOBAL_PATTERNS[rule]);
}

export function redactWithSteps(text: string, steps: readonly RedactionStep[]): string {
  let out = text;
  for (const { rule, replacement } of steps) {
    const searched = searchedText(out, rule);
    const pattern = GLOBAL_PATTERNS[rule];
    out =
      (typeof replacement === 'string'
        ? searched.replace(pattern, replacement)
        : searched.replace(pattern, replacement)) + out.slice(searched.length);
  }
  return out;
}

export function redactWithPolicy(text: string, policy: RedactionPolicy): string {
  return redactWithSteps(text, REDACTION_POLICIES[policy]);
}
