import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPROVAL_CHOICES } from '../cli/approval-choices';
import { CLI_HELP, CLI_SHARED_OPTIONS, type CliHelp } from '../cli/cli-help';
import { LEAVING } from '../local/Boundary';

/** The developer pages print the command line's own words, so each one is read back from its source. */

const REPO = path.resolve(__dirname, '../../../../../..');
const source = (file: string) => readFileSync(path.join(REPO, file), 'utf8');
const LIB = source('apps/cli/src/lib.rs');
const flat = (text: string) => text.replace(/\s*\/\/\/\s?/gu, ' ').replace(/\s+/gu, ' ');
const kebab = (name: string) => name.replace(/(?!^)([A-Z])/gu, '-$1').toLowerCase();

const commandEnum = /\nenum Command \{([\s\S]*?)\n\}\n/u.exec(LIB)?.[1] ?? '';

/** Each variant of the enum with the comment above it and the arguments inside it. */
function variants(body: string) {
  const found = new Map<string, { about: string; text: string }>();
  for (const match of body.matchAll(
    /((?: {4}\/\/\/[^\n]*\n)+)(?: {4}#\[[^\n]*\n)*(?: {4}(\w+)([\s\S]*?)(?=\n {4}\/\/\/|$))/gu,
  )) {
    const about = match[1]!
      .split('\n')
      .map((line) => line.replace(/^ {4}\/\/\/ ?/u, ''))
      .join('\n')
      .split('\n\n')[0]!
      .replace(/\s+/gu, ' ')
      .trim()
      .replace(/\.$/u, '');
    found.set(kebab(match[2]!), { about, text: `${match[1]}${match[3]}` });
  }
  return found;
}

const commands = variants(commandEnum);
const allText = flat(LIB);

function printed(command: CliHelp) {
  return [...(command.commands ?? []), ...(command.args ?? []), ...(command.options ?? [])];
}

describe('the help printed on /cli', () => {
  it('reads the command list out of the argument definitions', () => {
    expect(commands.size).toBeGreaterThan(40);
  });

  it.each(CLI_HELP.map((command) => [command.name, command] as const))(
    'agi %s says what the binary says',
    (name, command) => {
      expect(commands.get(name)?.about).toBe(command.about);
      expect(command.usage).toMatch(new RegExp(`^agi ${name}( |$)`, 'u'));
    },
  );

  it('prints no option, argument or sentence the definitions do not hold', () => {
    for (const command of CLI_HELP) {
      for (const [term, help] of printed(command)) {
        const words = help.replace(/ \[default: [^\]]+\]$/u, '');
        expect(allText, `${command.name} ${term}`).toContain(words);
      }
    }
  });

  it('prints every option each command takes for itself', () => {
    for (const command of CLI_HELP) {
      const text = commands.get(command.name)?.text ?? '';
      const longs = [...text.matchAll(/#\[arg\(([\s\S]*?)\)\]\s*(\w+):/gu)]
        .filter((entry) => /\blong\b/u.test(entry[1]!))
        .map((entry) => /long = "([^"]+)"/u.exec(entry[1]!)?.[1] ?? entry[2]!.replace(/_/gu, '-'));
      const shown = (command.options ?? []).map(([term]) => /--([\w-]+)/u.exec(term)?.[1]);
      expect(shown, command.name).toEqual(longs);
    }
  });

  it('names shared options the top level still declares global', () => {
    for (const option of CLI_SHARED_OPTIONS.slice(0, -1)) {
      const long = /--([\w-]+)/u.exec(option)![1]!;
      expect(LIB).toMatch(new RegExp(`long = "${long}"[^\\]]*global = true`, 'u'));
    }
  });
});

describe('the approval prompt on /cli', () => {
  const overlay = source('apps/cli/src/tui/widgets/approval_overlay.rs');

  it('offers the six answers in the order the prompt does', () => {
    const order = /const CHOICES: \[ApprovalChoice; 6\] = \[([\s\S]*?)\];/u.exec(overlay)![1]!;
    const names = [...order.matchAll(/ApprovalChoice::(\w+)/gu)].map((entry) => entry[1]!);
    expect(names).toHaveLength(APPROVAL_CHOICES.length);
    APPROVAL_CHOICES.forEach((choice, index) => {
      const name = names[index]!;
      expect(choice.label.replace(/ /gu, '').toLowerCase()).toBe(name.toLowerCase());
      expect(overlay).toContain(`Self::${name} => '${choice.key}'`);
      expect(overlay.replace(/\s+/gu, ' ')).toContain(choice.help);
    });
  });
});

describe('the refusal on /local', () => {
  const parity = source('apps/cli/src/claude_parity.rs');

  it('names the command that carries the work across, as the refusal does', () => {
    for (const way of LEAVING) {
      expect(parity).toContain(`("${way.label}", "${way.command}")`);
    }
    expect(parity).toContain('Privacy mode was not changed.');
    expect(parity).toContain('requires an explicit reviewable handoff.');
  });
});

describe('the local runtimes on /local', () => {
  it('prints the addresses the scan probes', () => {
    const page = source('apps/web/app/local/page.tsx');
    const probes = source('apps/cli/src/local_models.rs');
    const defaults = [...probes.matchAll(/const \w+_DEFAULT_BASE_URL: &str = "([^"]+)"/gu)];
    expect(defaults).toHaveLength(2);
    for (const [, url] of defaults) expect(page).toContain(`'${url}'`);
  });
});

describe('the hooks and events in the boxes', () => {
  it('names only hooks and events the command line has', () => {
    const page = `${source('apps/web/app/cli/page.tsx')}${source('apps/web/app/agi-code/page.tsx')}`;
    const hooks = /pub enum HookEvent \{([\s\S]*?)\n\}/u.exec(
      source('apps/cli/src/features/hooks/hooks.rs'),
    )![1]!;
    const events = source('apps/cli/src/agent_events.rs');
    for (const name of new Set(
      page
        .match(/'(?:Session|User|Pre|Post|Subagent)[A-Z]\w+'/gu)
        ?.map((word) => word.slice(1, -1)),
    )) {
      expect(hooks, name).toMatch(new RegExp(`\\b${name}\\b`, 'u'));
    }
    const shown = [...page.matchAll(/event="([a-z_]+)"/gu)].map((entry) => entry[1]!);
    expect(shown.length).toBeGreaterThan(3);
    for (const name of shown) {
      const variant = name.replace(/(^|_)([a-z])/gu, (_, __, letter: string) =>
        letter.toUpperCase(),
      );
      expect(events, name).toMatch(new RegExp(`\\b${variant} \\{`, 'u'));
    }
  });
});

describe('the start command on /agi-code', () => {
  it('uses flags and values the binary accepts', () => {
    const page = source('apps/web/app/agi-code/page.tsx');
    const modes = source('apps/cli/src/cli_options.rs');
    expect(page).toContain("flags: '--permission-mode plan'");
    expect(page).toContain("flags: '--permission-mode auto'");
    expect(modes).toMatch(/\bPlan,/u);
    expect(modes).toContain('name = "auto"');
    expect(LIB).toMatch(/#\[arg\(long, value_name = "MODE", value_enum\)\]\s*permission_mode:/u);
    expect(LIB).toContain('long = "worktree"');
    expect(LIB).toMatch(/#\[arg\(short, long, value_name = "PROVIDER"\)\]/u);
  });
});
