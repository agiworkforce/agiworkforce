import 'server-only';

/**
 * Cloud Code agent: tool contract and command approval boundary.
 *
 * The existing Cloud Code surface is a remote terminal: the user types a
 * command and `runCloudCodeCommand` executes it. This module is the first
 * layer of the agent turn that replaces that with a goal-directed loop, and it
 * owns the part that must be correct before any model is allowed to drive a
 * sandbox: WHICH actions an agent may take unattended.
 *
 * Design rules this file enforces:
 *
 *  - **Fail closed.** `classifyCommandRisk` returns `requires_approval` for
 *    anything it does not positively recognize as safe. A classifier that
 *    defaults to "safe" is worse than no classifier, because it launders
 *    unreviewed commands through an approval UI that always says yes.
 *  - **No parsing-based safety claims about shell syntax.** `sh -c`, backticks,
 *    `$( )`, `&&`, `;` and pipes defeat any attempt to reason about "the
 *    command", so anything containing shell metacharacters, backslashes or an
 *    unquoted glob is escalated rather than inspected further. Only a plain
 *    word list is read, with quotes removed, and a read-only command stays
 *    `safe` only when every flag on it is on that command's allowlist: an
 *    unknown, abbreviated or code-running option (`rg --pre`, `git grep -O`,
 *    `find -delete`, `tree -o`) asks, however it is spelled.
 *  - **Denied means denied.** A small set of actions are never approvable from
 *    an agent turn, because approving them in a chat UI cannot be informed
 *    consent (credential exfiltration, host escape, history rewrites).
 *
 * The repo rule this implements: "Always require explicit approval for
 * destructive, external, privileged, or expensive agent actions."
 */

import {
  CLOUD_CODE_DEFAULT_TURN_MODE,
  type CloudCodeTurnMode,
  type ToolApprovalPolicy,
} from '@agiworkforce/types';
import {
  CREATE_FOLDER_TOOL,
  EDIT_FILE_TOOL,
  WRITE_FILE_TOOL,
  e2bExecutionToolDefs,
} from '@/lib/e2b/execution-tools';

export type CommandRisk =
  | 'safe'
  /** May run only after the user explicitly approves this exact command. */
  | 'requires_approval'
  /** Never runnable from an agent turn, with or without approval. */
  | 'denied';

export interface CommandClassification {
  risk: CommandRisk;
  reason: string;
}

const SHELL_METACHARACTERS = /[;&|`$(){}<>\n\r]|\|\||&&/;

/**
 * What a read-only command may carry. A flag that is not named here sends the
 * command to approval, so a code-running or file-writing option can never be
 * waved through by a denylist that missed a spelling of it.
 */
interface FlagSpec {
  /** Boolean short flags, which may be clustered (`-rn`). */
  short?: string;
  /** Short flags that take a value, attached (`-A3`) or as the next word. */
  shortValue?: string;
  /** Long flags written exactly, with no value. */
  long?: readonly string[];
  /** Long flags written exactly, bare or as `--name=value`; never take the next word. */
  longEq?: readonly string[];
  /** Long flags written as `--name=value` or `--name value`. */
  longValue?: readonly string[];
  /** `-5` style line counts. */
  numeric?: boolean;
  /** Which words that are not flags the command accepts; any when absent. */
  positional?: (word: string) => boolean;
}

const GIT_REVISION_FLAGS: FlagSpec = {
  short: 'pusRMCcmqzwbaiEF',
  shortValue: 'USGnL',
  numeric: true,
  long: [
    'cached',
    'staged',
    'name-only',
    'name-status',
    'numstat',
    'shortstat',
    'summary',
    'patch',
    'no-patch',
    'raw',
    'no-color',
    'no-ext-diff',
    'no-textconv',
    'ignore-space-change',
    'ignore-all-space',
    'ignore-blank-lines',
    'ignore-space-at-eol',
    'ignore-cr-at-eol',
    'minimal',
    'patience',
    'histogram',
    'text',
    'binary',
    'full-index',
    'check',
    'no-renames',
    'pickaxe-all',
    'oneline',
    'graph',
    'all',
    'branches',
    'tags',
    'remotes',
    'follow',
    'reverse',
    'merges',
    'no-merges',
    'first-parent',
    'topo-order',
    'date-order',
    'abbrev-commit',
    'no-abbrev-commit',
    'left-right',
    'cherry-pick',
    'boundary',
    'full-history',
    'simplify-by-decoration',
    'source',
    'root',
    'invert-grep',
    'regexp-ignore-case',
    'extended-regexp',
    'fixed-strings',
    'numbered',
    'email',
  ],
  longEq: [
    'stat',
    'color',
    'word-diff',
    'pretty',
    'format',
    'unified',
    'abbrev',
    'decorate',
    'date',
    'find-renames',
    'find-copies',
    'relative',
    'no-walk',
    'dirstat',
  ],
  longValue: [
    'max-count',
    'skip',
    'author',
    'committer',
    'grep',
    'since',
    'until',
    'after',
    'before',
    'diff-filter',
    'group',
  ],
};

const GIT_SUBCOMMAND_FLAGS: Readonly<Record<string, FlagSpec>> = {
  status: {
    short: 'sbzv',
    long: [
      'short',
      'branch',
      'long',
      'show-stash',
      'ahead-behind',
      'no-ahead-behind',
      'renames',
      'no-renames',
    ],
    longEq: ['porcelain', 'ignored', 'untracked-files'],
  },
  diff: GIT_REVISION_FLAGS,
  log: GIT_REVISION_FLAGS,
  show: GIT_REVISION_FLAGS,
  shortlog: { ...GIT_REVISION_FLAGS, short: `${GIT_REVISION_FLAGS.short}nse` },
  blame: {
    short: 'wlbfsetpMC',
    shortValue: 'L',
    long: ['porcelain', 'line-porcelain', 'incremental', 'show-name', 'show-number', 'show-email'],
    longEq: ['abbrev'],
  },
  'ls-files': {
    short: 'cdmokiusztvf',
    shortValue: 'x',
    long: [
      'cached',
      'deleted',
      'modified',
      'others',
      'ignored',
      'stage',
      'unmerged',
      'killed',
      'directory',
      'no-empty-directory',
      'deduplicate',
      'full-name',
    ],
    longEq: ['abbrev', 'format'],
    longValue: ['exclude'],
  },
  'rev-parse': {
    short: 'q',
    long: [
      'show-toplevel',
      'git-dir',
      'absolute-git-dir',
      'git-common-dir',
      'show-prefix',
      'show-cdup',
      'is-inside-work-tree',
      'is-inside-git-dir',
      'is-bare-repository',
      'is-shallow-repository',
      'verify',
      'quiet',
      'symbolic',
      'symbolic-full-name',
      'all',
      'branches',
      'tags',
      'remotes',
    ],
    longEq: ['short', 'abbrev-ref'],
  },
  describe: {
    long: ['tags', 'always', 'all', 'contains', 'first-parent', 'exact-match', 'long'],
    longEq: ['abbrev', 'dirty', 'broken'],
    longValue: ['match', 'exclude', 'candidates'],
  },
  grep: {
    short: 'iIvwxcnlLhHEFGPaqzpWTs',
    shortValue: 'eABC',
    long: [
      'line-number',
      'ignore-case',
      'word-regexp',
      'invert-match',
      'files-with-matches',
      'files-without-match',
      'count',
      'extended-regexp',
      'fixed-strings',
      'perl-regexp',
      'basic-regexp',
      'text',
      'full-name',
      'cached',
      'untracked',
      'recursive',
      'show-function',
      'function-context',
      'heading',
      'break',
      'no-color',
      'and',
      'or',
      'not',
    ],
    longEq: ['color'],
    longValue: ['max-depth', 'after-context', 'before-context', 'context'],
  },
};

const NO_FLAGS: FlagSpec = {};

const READ_ONLY_COMMAND_FLAGS: Readonly<Record<string, FlagSpec>> = {
  ls: {
    short: 'aAlhRtrS1dFpiskLHGogn',
    long: [
      'all',
      'almost-all',
      'human-readable',
      'recursive',
      'reverse',
      'directory',
      'classify',
      'size',
      'inode',
      'dereference',
    ],
  },
  pwd: { short: 'LP' },
  cat: {
    short: 'nbsETvAetu',
    long: [
      'number',
      'number-nonblank',
      'squeeze-blank',
      'show-ends',
      'show-tabs',
      'show-all',
      'show-nonprinting',
    ],
  },
  head: {
    short: 'qvz',
    shortValue: 'nc',
    numeric: true,
    long: ['quiet', 'silent', 'verbose'],
    longValue: ['lines', 'bytes'],
  },
  tail: {
    short: 'qvz',
    shortValue: 'nc',
    numeric: true,
    long: ['quiet', 'silent', 'verbose'],
    longValue: ['lines', 'bytes'],
  },
  wc: { short: 'lwcmL', long: ['lines', 'words', 'bytes', 'chars', 'max-line-length'] },
  stat: {
    short: 'fLt',
    shortValue: 'c',
    long: ['dereference', 'file-system', 'terse'],
    longValue: ['format'],
  },
  file: {
    short: 'biLkzn',
    long: ['brief', 'mime', 'mime-type', 'mime-encoding', 'dereference'],
  },
  grep: {
    short: 'ivwxclLnHhoqsrREFGPIabzT',
    shortValue: 'emABC',
    long: [
      'ignore-case',
      'invert-match',
      'word-regexp',
      'line-regexp',
      'count',
      'files-with-matches',
      'files-without-match',
      'line-number',
      'with-filename',
      'no-filename',
      'only-matching',
      'quiet',
      'no-messages',
      'recursive',
      'dereference-recursive',
      'extended-regexp',
      'fixed-strings',
      'basic-regexp',
      'perl-regexp',
      'text',
      'null',
    ],
    longValue: [
      'regexp',
      'max-count',
      'after-context',
      'before-context',
      'context',
      'include',
      'exclude',
      'exclude-dir',
      'binary-files',
    ],
  },
  rg: {
    short: 'iSswxvclLnNHIoqFUau.0',
    shortValue: 'egtTmABCjMdr',
    long: [
      'ignore-case',
      'smart-case',
      'case-sensitive',
      'word-regexp',
      'line-regexp',
      'invert-match',
      'count',
      'count-matches',
      'files-with-matches',
      'files-without-match',
      'files',
      'line-number',
      'no-line-number',
      'with-filename',
      'no-filename',
      'only-matching',
      'quiet',
      'fixed-strings',
      'hidden',
      'no-ignore',
      'unrestricted',
      'text',
      'multiline',
      'heading',
      'no-heading',
      'column',
      'json',
      'stats',
      'no-messages',
      'follow',
    ],
    longValue: [
      'regexp',
      'glob',
      'iglob',
      'type',
      'type-not',
      'max-count',
      'after-context',
      'before-context',
      'context',
      'max-depth',
      'threads',
      'max-columns',
      'replace',
    ],
  },
  tree: {
    short: 'adfilpsugDFCnNQh',
    shortValue: 'LIP',
    long: ['noreport', 'dirsfirst', 'prune'],
    longValue: ['filelimit'],
  },
  du: {
    short: 'achskmbxS',
    shortValue: 'd',
    long: ['summarize', 'human-readable', 'total', 'all', 'apparent-size'],
    longValue: ['max-depth'],
  },
  df: { short: 'hkTiaPl', long: ['human-readable', 'all', 'local'] },
  basename: { short: 'az', shortValue: 's', long: ['multiple', 'zero'], longValue: ['suffix'] },
  dirname: { short: 'z', long: ['zero'] },
  realpath: {
    short: 'emsLPqz',
    long: [
      'canonicalize-existing',
      'canonicalize-missing',
      'no-symlinks',
      'logical',
      'physical',
      'quiet',
      'strip',
      'zero',
    ],
    longValue: ['relative-to', 'relative-base'],
  },
  diff: {
    short: 'uqrsiybBEZNaStw',
    shortValue: 'UC',
    long: [
      'brief',
      'recursive',
      'ignore-case',
      'ignore-space-change',
      'ignore-all-space',
      'ignore-blank-lines',
      'new-file',
      'report-identical-files',
      'text',
      'side-by-side',
      'strip-trailing-cr',
      'minimal',
    ],
    longValue: ['exclude'],
  },
  which: { short: 'a' },
  whoami: NO_FLAGS,
  date: {
    short: 'u',
    shortValue: 'dr',
    long: ['utc', 'universal'],
    longValue: ['date', 'reference'],
    positional: (word) => word.startsWith('+'),
  },
};

const FIND_STARTING_OPTIONS: ReadonlySet<string> = new Set(['-L', '-H', '-P']);
const FIND_BARE_PRIMARIES: ReadonlySet<string> = new Set([
  '!',
  '-not',
  '-and',
  '-or',
  '-a',
  '-o',
  '-true',
  '-false',
  '-print',
  '-print0',
  '-ls',
  '-empty',
  '-prune',
  '-depth',
  '-readable',
  '-writable',
  '-executable',
  '-nogroup',
  '-nouser',
  '-xdev',
  '-mount',
]);
const FIND_VALUED_PRIMARIES: ReadonlySet<string> = new Set([
  '-name',
  '-iname',
  '-path',
  '-ipath',
  '-wholename',
  '-iwholename',
  '-regex',
  '-iregex',
  '-type',
  '-xtype',
  '-maxdepth',
  '-mindepth',
  '-size',
  '-mtime',
  '-mmin',
  '-atime',
  '-amin',
  '-ctime',
  '-cmin',
  '-newer',
  '-perm',
  '-user',
  '-group',
  '-uid',
  '-gid',
  '-links',
  '-inum',
]);

function findPrimariesAllowed(args: readonly string[]): boolean {
  let index = 0;
  while (index < args.length && FIND_STARTING_OPTIONS.has(args[index]!)) index += 1;
  while (index < args.length && !args[index]!.startsWith('-') && args[index] !== '!') index += 1;
  for (; index < args.length; index += 1) {
    const word = args[index]!;
    if (FIND_BARE_PRIMARIES.has(word)) continue;
    if (FIND_VALUED_PRIMARIES.has(word)) {
      index += 1;
      continue;
    }
    return false;
  }
  return true;
}

/**
 * The word after a flag that takes a value is skipped, not read. A command that
 * does not consume it parses it as an option instead, so a value that looks
 * like a flag (`-U --output=x`) is not a value: only a bare count (`-n -5`) is.
 */
function takesNextWordAsValue(args: readonly string[], index: number): boolean {
  const value = args[index + 1];
  return value === undefined || !value.startsWith('-') || /^-\d+$/.test(value);
}

function flagsAllowed(args: readonly string[], spec: FlagSpec): boolean {
  let optionsEnded = false;
  for (let index = 0; index < args.length; index += 1) {
    const word = args[index]!;
    if (optionsEnded || !word.startsWith('-') || word === '-') {
      if (spec.positional && !spec.positional(word)) return false;
      continue;
    }
    if (word === '--') {
      optionsEnded = true;
      continue;
    }
    if (word.startsWith('--')) {
      const equals = word.indexOf('=');
      const name = equals === -1 ? word.slice(2) : word.slice(2, equals);
      if (spec.long?.includes(name)) {
        if (equals !== -1) return false;
        continue;
      }
      if (spec.longEq?.includes(name)) continue;
      if (spec.longValue?.includes(name)) {
        if (equals === -1) {
          if (!takesNextWordAsValue(args, index)) return false;
          index += 1;
        }
        continue;
      }
      return false;
    }
    if (spec.numeric && /^-\d+$/.test(word)) continue;
    for (let position = 1; position < word.length; position += 1) {
      const flag = word[position]!;
      if (spec.short?.includes(flag)) continue;
      if (spec.shortValue?.includes(flag)) {
        if (position === word.length - 1) {
          if (!takesNextWordAsValue(args, index)) return false;
          index += 1;
        }
        break;
      }
      return false;
    }
  }
  return true;
}

interface ShellWord {
  text: string;
  /** An unquoted `*`, `?` or `[` expands to filenames, which can be read as flags. */
  globs: boolean;
}

/**
 * Splits a command the way a shell reads plain words: spaces and tabs separate,
 * single and double quotes group and disappear. Returns null for an unclosed
 * quote. Operators, substitutions and escapes are rejected before this runs.
 */
function splitShellWords(command: string): ShellWord[] | null {
  const words: ShellWord[] = [];
  let text = '';
  let globs = false;
  let started = false;
  let quote: string | null = null;
  for (const char of command) {
    if (quote !== null) {
      if (char === quote) quote = null;
      else text += char;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      started = true;
      continue;
    }
    if (char === ' ' || char === '\t') {
      if (started) words.push({ text, globs });
      text = '';
      globs = false;
      started = false;
      continue;
    }
    if (char === '*' || char === '?' || char === '[') globs = true;
    text += char;
    started = true;
  }
  if (quote !== null) return null;
  if (started) words.push({ text, globs });
  return words;
}

function readOnlyArgumentsAllowed(name: string, args: readonly string[]): boolean {
  if (name === 'find') return findPrimariesAllowed(args);
  const spec = READ_ONLY_COMMAND_FLAGS[name];
  return spec !== undefined && flagsAllowed(args, spec);
}

/**
 * A command runner takes the rest of the line as the program to run, so the
 * first token says nothing about what executes. `env` is the reason this list
 * exists: it was classified read-only, and `env sh -c "cat /etc/environment"`
 * carries no shell metacharacter and matches no denied pattern, so it ran with
 * no approval at all. `printenv` is not a runner but dumps the credentials the
 * sandbox was given, which is not read-only in any sense that matters here.
 */
const COMMAND_RUNNERS = new Set([
  'env',
  'nice',
  'nohup',
  'timeout',
  'xargs',
  'time',
  'stdbuf',
  'setsid',
  'chroot',
  'busybox',
  'sudo',
  'doas',
  'nsenter',
  'unshare',
]);

/**
 * A two-token probe of a toolchain binary: `node --version`, `git --version`.
 * It reads no file, writes nothing and reaches no network, and asking the reader
 * to approve one is the kind of prompt that trains people to click Approve
 * without reading. The check runs AFTER the approval patterns on purpose, so
 * `npm --version` still stops at the dependency-manager rule.
 */
const VERSION_PROBE_BINARIES = new Set([
  'node',
  'python',
  'python3',
  'git',
  'go',
  'cargo',
  'rustc',
  'java',
  'ruby',
  'php',
  'deno',
  'bun',
  'tsc',
  'gcc',
  'make',
]);

const VERSION_PROBE_FLAGS = new Set(['--version', '-v', '-V', '--help']);

const VERSION_PROBE_TOKEN_COUNT = 2;

const CREDENTIAL_REASON = 'Reads or writes credential material.';

/**
 * The file tools name one path, so they are held to whole path segments. The
 * word match commands get would also refuse source files such as
 * `src/auth/credentials.ts`.
 */
const CREDENTIAL_PATH_SEGMENT =
  /^(?:\.ssh|\.aws|\.npmrc|id_rsa|\.env(?!(?:\.[\w-]+)*\.(?:example|sample|template)$)(?:[.-].*)?)$/i;

/** `credentials` alone is a credential file to read or write, and an ordinary folder to list. */
const FILE_CONTENT_TOOLS = new Set(['read_file', 'write_file', 'edit_file']);

function namesCredentialPath(toolName: string, path: unknown): boolean {
  if (typeof path !== 'string') return false;
  const segments = path.split('/').map((segment) => segment.trim());
  return (
    segments.some((segment) => CREDENTIAL_PATH_SEGMENT.test(segment)) ||
    (FILE_CONTENT_TOOLS.has(toolName) && /^credentials(?:\.json)?$/i.test(segments.at(-1) ?? ''))
  );
}

const DENIED_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\bsudo\b|\bsu\b/,
    reason: 'Privilege escalation is never available to an agent turn.',
  },
  {
    pattern: /\bcurl\b|\bwget\b|\bnc\b|\bncat\b|\btelnet\b/,
    reason:
      'Network egress from an agent turn could exfiltrate workspace contents or fetch ' +
      'unreviewed code. Use a declared tool instead of an ad-hoc network command.',
  },
  {
    pattern: /\bgit\s+push\b/,
    reason: 'Pushing to a remote is an external, hard-to-reverse action; do it yourself.',
  },
  {
    pattern: /\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f)/,
    reason: 'Destroys uncommitted work irrecoverably.',
  },
  {
    pattern: /\brm\s+(-[a-zA-Z]*[rf][a-zA-Z]*\s+)?\/(?:\s|$)/,
    reason: 'Recursive delete targeting the filesystem root.',
  },
  {
    pattern: /\b(mkfs|dd|shutdown|reboot|halt|kill|pkill|killall)\b/,
    reason: 'Host-level or process-level control is outside the sandbox contract.',
  },
  {
    pattern:
      /\.ssh\b|\bid_rsa\b|\bcredentials\b|\.aws\b|\.npmrc\b|\.env\b(?!(?:\.[\w-]+)*\.(?:example|sample|template)(?![\w.-]))/,
    reason: CREDENTIAL_REASON,
  },
];

const APPROVAL_PATTERNS: Array<{ pattern: RegExp; reason: string; destructive: boolean }> = [
  {
    pattern: /\brm\b|\bmv\b|\btruncate\b|\bshred\b/,
    reason: 'Deletes or moves files in the workspace.',
    destructive: true,
  },
  {
    pattern: /\bfind\b.*\s-(?:delete|exec|execdir|ok|okdir|fprint0?|fprintf|fls)\b/,
    reason: 'find with an action flag deletes files or executes commands.',
    destructive: true,
  },
  {
    pattern: /\b(npm|pnpm|yarn|pip|pip3|cargo|go|gem|apt|apt-get|brew)\b/,
    reason:
      'Installs or builds dependencies. This fetches and executes third-party code and can ' +
      'take a long time.',
    destructive: false,
  },
  {
    pattern: /\bgit\s+(commit|checkout|switch|merge|rebase|revert|restore|branch|tag)\b/,
    reason: 'Changes version-control state in the workspace.',
    destructive: true,
  },
  {
    pattern: /\bchmod\b|\bchown\b|\bln\b/,
    reason: 'Changes file permissions or ownership.',
    destructive: false,
  },
  {
    pattern: /\/proc\/\S*environ\b/,
    reason:
      'Reads the environment of a process, which holds the credentials the sandbox was given.',
    destructive: false,
  },
];

function isDestructiveCommand(command: string): boolean {
  return APPROVAL_PATTERNS.some(({ pattern, destructive }) => destructive && pattern.test(command));
}

const APPROVAL_FOR_OPAQUE_WORDS =
  'Command uses backslash escapes, unbalanced quotes or an unquoted wildcard, so the words ' +
  'the shell will run cannot be verified automatically.';

export function classifyCommandRisk(rawCommand: string): CommandClassification {
  const command = rawCommand.trim();

  if (!command) {
    return { risk: 'denied', reason: 'Empty command.' };
  }
  if (command.includes('\0')) {
    return { risk: 'denied', reason: 'Command contains a null byte.' };
  }

  // Quotes and backslashes can split a word the patterns look for (`cu"rl"`,
  // `r\m`), so each pattern sees the line as written and with them removed.
  const spellings = [command, command.replace(/['"\\]/g, '')];

  for (const { pattern, reason } of DENIED_PATTERNS) {
    if (spellings.some((spelling) => pattern.test(spelling))) return { risk: 'denied', reason };
  }

  for (const { pattern, reason } of APPROVAL_PATTERNS) {
    if (spellings.some((spelling) => pattern.test(spelling))) {
      return { risk: 'requires_approval', reason };
    }
  }

  if (SHELL_METACHARACTERS.test(command)) {
    return {
      risk: 'requires_approval',
      reason:
        'Command uses shell operators (pipes, redirection, chaining or substitution), so its ' +
        'full effect cannot be verified automatically.',
    };
  }

  const words = command.includes('\\') ? null : splitShellWords(command);
  if (words === null || words.some((word) => word.globs)) {
    return { risk: 'requires_approval', reason: APPROVAL_FOR_OPAQUE_WORDS };
  }
  const tokens = words.map((word) => word.text);
  const firstToken = tokens[0] ?? '';
  if (COMMAND_RUNNERS.has(firstToken) || firstToken === 'printenv') {
    return {
      risk: 'requires_approval',
      reason: `"${firstToken}" runs another program or exposes the sandbox environment, so it needs your approval.`,
    };
  }
  if (Object.hasOwn(READ_ONLY_COMMAND_FLAGS, firstToken) || firstToken === 'find') {
    if (readOnlyArgumentsAllowed(firstToken, tokens.slice(1))) {
      return { risk: 'safe', reason: 'Read-only, workspace-scoped command.' };
    }
    return {
      risk: 'requires_approval',
      reason: `"${firstToken}" carries an option that is not on the read-only list, so it needs your approval.`,
    };
  }
  if (firstToken === 'git') {
    const subcommand = tokens[1] ?? '';
    const spec = Object.hasOwn(GIT_SUBCOMMAND_FLAGS, subcommand)
      ? GIT_SUBCOMMAND_FLAGS[subcommand]
      : undefined;
    if (spec && flagsAllowed(tokens.slice(2), spec)) {
      return { risk: 'safe', reason: 'Reads the repository history or working tree.' };
    }
    if (spec) {
      return {
        risk: 'requires_approval',
        reason: `"git ${subcommand}" carries an option that is not on the read-only list, so it needs your approval.`,
      };
    }
  }
  if (
    tokens.length === VERSION_PROBE_TOKEN_COUNT &&
    VERSION_PROBE_BINARIES.has(firstToken) &&
    VERSION_PROBE_FLAGS.has(tokens[1] ?? '')
  ) {
    return { risk: 'safe', reason: 'Version or help probe of an installed tool.' };
  }

  return {
    risk: 'requires_approval',
    reason: `"${firstToken}" is not a recognized read-only command, so it needs your approval.`,
  };
}

const EXECUTE_CODE_INTERPRETERS: Readonly<Record<string, string>> = Object.freeze({
  python: 'python3 -',
  python3: 'python3 -',
  node: 'node -',
  javascript: 'node -',
  bash: 'bash -s',
  sh: 'sh -s',
  shell: 'sh -s',
});
const MAX_EXECUTE_CODE_CHARS = 20_000;

// execute_code is expressed as the shell command it amounts to, so it crosses the same
// classification and approval boundary as run_command instead of bypassing it.
export function executeCodeAsShellCommand(
  input: Record<string, unknown>,
): { command: string } | { refused: string } {
  const language =
    typeof input['language'] === 'string' ? input['language'].trim().toLowerCase() : '';
  const code = typeof input['code'] === 'string' ? input['code'] : '';
  const interpreter = EXECUTE_CODE_INTERPRETERS[language];
  if (!interpreter) {
    return {
      refused: `execute_code does not support "${language || '<missing>'}" in Code sessions; use run_command instead.`,
    };
  }
  if (!code.trim()) return { refused: 'execute_code requires non-empty "code".' };
  if (code.length > MAX_EXECUTE_CODE_CHARS) {
    return {
      refused: `execute_code accepts at most ${MAX_EXECUTE_CODE_CHARS} characters of code.`,
    };
  }
  const lines = code.split('\n').map((line) => line.trim());
  let delimiter = 'AGI_CODE_EOF';
  for (let suffix = 1; lines.includes(delimiter); suffix += 1) delimiter = `AGI_CODE_EOF_${suffix}`;
  return { command: `${interpreter} <<'${delimiter}'\n${code}\n${delimiter}` };
}

export const CLOUD_CODE_READ_FILE_TOOL = 'read_file';
export const CLOUD_CODE_LIST_FILES_TOOL = 'list_files';
export const CLOUD_CODE_RUN_COMMAND_TOOL = 'run_command';

const READ_TOOLS: ReadonlySet<string> = new Set([
  CLOUD_CODE_READ_FILE_TOOL,
  CLOUD_CODE_LIST_FILES_TOOL,
]);
const EDIT_TOOLS: ReadonlySet<string> = new Set([
  WRITE_FILE_TOOL,
  EDIT_FILE_TOOL,
  CREATE_FOLDER_TOOL,
]);
const EVERY_ACTION_REASON =
  'Ask before every action is on, so this waits for you even though it only reads.';
const EDIT_REASON = 'Changes files in the workspace.';
const PLAN_EDIT_REASON =
  'Plan mode proposes changes without making them. Switch to an editing mode to apply the plan.';
const MAX_APPROVAL_SUMMARY_LENGTH = 100_000;
const APPROVAL_SUMMARY_TAIL_RESERVE = 64;
const OVERSIZED_COMMAND_REASON =
  'This command is too long to show for approval. Split it into smaller commands.';

export type CloudCodeToolGate =
  { action: 'run' } | { action: 'refuse'; reason: string } | { action: 'ask'; reason: string };

export function gateCloudCodeTool(
  policy: ToolApprovalPolicy,
  toolName: string,
  command: string | null,
  mode: CloudCodeTurnMode = CLOUD_CODE_DEFAULT_TURN_MODE,
  path?: unknown,
): CloudCodeToolGate {
  if (command !== null) {
    const verdict = classifyCommandRisk(command);
    if (verdict.risk === 'denied') return { action: 'refuse', reason: verdict.reason };
    const ask = (reason: string): CloudCodeToolGate =>
      command.length > MAX_APPROVAL_SUMMARY_LENGTH
        ? { action: 'refuse', reason: OVERSIZED_COMMAND_REASON }
        : { action: 'ask', reason };
    if (mode === 'plan') return verdict.risk === 'safe' ? { action: 'run' } : ask(verdict.reason);
    if (policy === 'ask_every_time') {
      return ask(verdict.risk === 'safe' ? EVERY_ACTION_REASON : verdict.reason);
    }
    if (verdict.risk === 'safe') return { action: 'run' };
    if (policy === 'autonomous' && !isDestructiveCommand(command)) return { action: 'run' };
    return ask(verdict.reason);
  }
  if (namesCredentialPath(toolName, path)) return { action: 'refuse', reason: CREDENTIAL_REASON };
  if (READ_TOOLS.has(toolName)) {
    return policy === 'ask_every_time' && mode !== 'plan'
      ? { action: 'ask', reason: EVERY_ACTION_REASON }
      : { action: 'run' };
  }
  if (EDIT_TOOLS.has(toolName)) {
    if (mode === 'plan') return { action: 'refuse', reason: PLAN_EDIT_REASON };
    return policy === 'autonomous' ? { action: 'run' } : { action: 'ask', reason: EDIT_REASON };
  }
  return { action: 'refuse', reason: `Tool "${toolName}" is not available in Code sessions.` };
}

const APPROVAL_MODE_LINES: Record<ToolApprovalPolicy, string> = {
  ask_every_time:
    'Approval mode for this turn: ask before every action. Every command, file read and file ' +
    'edit waits for the user approval.',
  auto_approve_read_only:
    'Approval mode for this turn: reads and read-only commands run immediately; file edits and ' +
    'commands that change the workspace wait for the user approval.',
  autonomous:
    'Approval mode for this turn: file edits and most commands run immediately; commands that ' +
    'delete or move files or change version-control state wait for the user approval.',
};

const PLAN_MODE_LINE =
  'Plan mode for this turn: research the repository and propose changes without making them. ' +
  'Reads and read-only commands run immediately, any other command waits for the user ' +
  'approval, and there are no file editing tools. End with the plan: each file to change and ' +
  'what to change in it.';

export function cloudCodeApprovalModeLine(policy: ToolApprovalPolicy): string {
  return APPROVAL_MODE_LINES[policy];
}

export function cloudCodeTurnModeLine(mode: CloudCodeTurnMode, policy: ToolApprovalPolicy): string {
  return mode === 'plan' ? PLAN_MODE_LINE : cloudCodeApprovalModeLine(policy);
}

function prefixedLines(text: unknown, prefix: string): string[] {
  return typeof text === 'string' ? text.split('\n').map((line) => `${prefix}${line}`) : [];
}

export function cloudCodeActionLabel(toolName: string, args: Record<string, unknown>): string {
  if (toolName === CLOUD_CODE_RUN_COMMAND_TOOL) return String(args['command'] ?? '');
  const path = typeof args['path'] === 'string' ? args['path'] : '';
  return `${toolName} ${path || '.'}`;
}

export function cloudCodeApprovalSummary(toolName: string, args: Record<string, unknown>): string {
  const label = cloudCodeActionLabel(toolName, args);
  const summary =
    toolName === WRITE_FILE_TOOL
      ? [label, ...prefixedLines(args['content'], '+ ')].join('\n')
      : toolName === EDIT_FILE_TOOL
        ? [
            label,
            ...prefixedLines(args['old_text'], '- '),
            ...prefixedLines(args['new_text'], '+ '),
          ].join('\n')
        : label;
  if (toolName === CLOUD_CODE_RUN_COMMAND_TOOL || summary.length <= MAX_APPROVAL_SUMMARY_LENGTH) {
    return summary;
  }
  const shownLength = MAX_APPROVAL_SUMMARY_LENGTH - APPROVAL_SUMMARY_TAIL_RESERVE;
  const hiddenLines = summary.slice(shownLength).split('\n').length;
  return `${summary.slice(0, shownLength)}\n[${hiddenLines} more ${hiddenLines === 1 ? 'line' : 'lines'} not shown]`;
}

export function cloudCodeAgentToolDefs(
  mode: CloudCodeTurnMode = CLOUD_CODE_DEFAULT_TURN_MODE,
): Array<{
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  const editTools =
    mode === 'plan'
      ? []
      : e2bExecutionToolDefs().filter(
          (tool) => tool.function.name === WRITE_FILE_TOOL || tool.function.name === EDIT_FILE_TOOL,
        );
  return [
    ...editTools,
    {
      type: 'function',
      function: {
        name: CLOUD_CODE_READ_FILE_TOOL,
        description:
          'Read a UTF-8 text file from the session workspace. Use this before editing so ' +
          'edits are based on current contents rather than assumptions.',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Workspace-relative file path.' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: CLOUD_CODE_LIST_FILES_TOOL,
        description: 'List files and folders under a workspace-relative path.',
        parameters: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description: 'Workspace-relative folder path. Defaults to the workspace root.',
            },
          },
          required: [],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: CLOUD_CODE_RUN_COMMAND_TOOL,
        description:
          'Run a shell command in the session workspace. Depending on the approval mode, ' +
          'a command that changes the workspace may pause for the user approval before it ' +
          'runs; read-only commands run immediately and some commands are always refused.',
        parameters: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'The shell command to run.' },
          },
          required: ['command'],
        },
      },
    },
  ];
}
