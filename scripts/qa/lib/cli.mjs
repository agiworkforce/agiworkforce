// The `agi` command: its subcommands and flags from the clap declarations, its
// slash commands from the shared registry, and its keys.
import fs from 'node:fs';
import path from 'node:path';

const LIB = 'apps/cli/src/lib.rs';
const REGISTRY = 'crates/agiworkforce-command-registry/src/lib.rs';
const KEYS = 'apps/cli/src/keybindings.rs';

function kebab(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/_/g, '-')
    .toLowerCase();
}

/** The body between the braces that open at or after `from`. */
function braced(text, from) {
  const open = text.indexOf('{', from);
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    else if (text[index] === '}' && (depth -= 1) === 0)
      return { body: text.slice(open + 1, index), end: index };
  }
  throw new Error(`${LIB}: an opening brace at ${open} is never closed`);
}

/** Drops comments and string contents that hold braces, keeping `///` help text. */
function withoutNoise(text) {
  return text
    .replace(/^\s*\/\/(?!\/).*$/gm, '')
    .replace(/(\/\/\/.*)/g, (help) => help.replace(/[{}]/g, ' '));
}

function flagsOf(body) {
  const flags = [];
  for (const match of body.matchAll(
    /((?:^\s*\/\/\/.*\n)*)((?:^\s*#\[[^\n]*\n(?:[^\n]*\n)*?)?)^\s*(?:pub\s+)?(r#)?(\w+):\s*([^\n]+),\s*$/gm,
  )) {
    const [, help, attribute, , field, type] = match;
    const attributes = attribute.replace(/\s+/g, ' ');
    if (/hide = true|command\(subcommand\)|cfg\(debug_assertions\)/.test(attributes)) continue;
    const about = help
      .replace(/^\s*\/\/\/ ?/gm, '')
      .split('\n\n')[0]
      .replace(/\s+/g, ' ')
      .trim();
    if (!/#\[arg\([^)]*\b(long|short)\b/.test(attributes)) {
      flags.push({ name: `<${kebab(field)}>`, type, about });
      continue;
    }
    const long =
      attributes.match(/\blong = "([^"]+)"/)?.[1] ??
      (/\blong\b/.test(attributes) ? kebab(field) : undefined);
    const short =
      attributes.match(/\bshort = '(.)'/)?.[1] ??
      (/\bshort\b/.test(attributes) ? field[0] : undefined);
    flags.push({
      name: long ? `--${long}` : `-${short}`,
      ...(long && short ? { short: `-${short}` } : {}),
      type,
      about,
    });
  }
  return flags;
}

function subcommandsOf(text, enumName) {
  const start = text.search(new RegExp(`enum ${enumName}\\s*\\{`));
  if (start < 0) throw new Error(`${LIB}: enum ${enumName} was not found`);
  const { body } = braced(text, start);
  const commands = [];
  const variant = /((?:^ {4}\/\/\/.*\n)*)((?:^ {4}#\[.*\n)*)^ {4}([A-Z]\w*)( \{|,|\()/gm;
  for (let match = variant.exec(body); match; match = variant.exec(body)) {
    const [, help, attributes, name, opener] = match;
    let inner = '';
    if (opener === ' {') {
      const block = braced(body, match.index + match[0].length - 1);
      inner = block.body;
      variant.lastIndex = block.end;
    }
    if (/hide = true/.test(attributes)) continue;
    const child = inner.match(/#\[command\(subcommand\)\]\s*\w+:\s*(?:Option<)?(\w+)/)?.[1];
    commands.push({
      name: attributes.match(/name = "([^"]+)"/)?.[1] ?? kebab(name),
      alias: attributes.match(/alias = "([^"]+)"/)?.[1],
      about: help
        .replace(/^\s*\/\/\/ ?/gm, '')
        .split('\n\n')[0]
        .replace(/\s+/g, ' ')
        .trim(),
      flags: flagsOf(inner),
      child,
    });
  }
  return commands;
}

const entry = (kind, name, source, labels, extra) => ({
  id: `${kind}:cli/${name}`,
  surface: 'cli',
  kind,
  source,
  controls: Math.max(labels.length, 1),
  unlabelled: [],
  labels,
  ...extra,
});

export function collectCli(root) {
  const text = withoutNoise(fs.readFileSync(path.join(root, LIB), 'utf8'));
  const entries = [];
  const walk = (enumName, parents) => {
    for (const command of subcommandsOf(text, enumName)) {
      const words = [...parents, command.name];
      entries.push(
        entry(
          'command',
          words.join('-'),
          LIB,
          command.flags.map((flag) => flag.name),
          {
            typed: `agi ${words.join(' ')}`,
            about: command.about,
            ...(command.alias ? { alias: command.alias } : {}),
          },
        ),
      );
      if (command.child) walk(command.child, words);
    }
  };
  walk('Command', []);
  const root_ = braced(text, text.indexOf('pub struct Cli {')).body;
  for (const flag of flagsOf(root_)) {
    entries.push(
      entry('flag', flag.name.replace(/^-+|[<>]/g, ''), LIB, [flag.name], {
        typed: flag.name.startsWith('<') ? `agi "${flag.name}"` : `agi ${flag.name}`,
        about: flag.about,
        ...(flag.short ? { alias: flag.short } : {}),
      }),
    );
  }
  for (const name of ['--help', '--version']) {
    entries.push(
      entry('flag', name.slice(2), LIB, [name], {
        typed: `agi ${name}`,
        about: 'made by the argument parser',
      }),
    );
  }
  const registry = fs.readFileSync(path.join(root, REGISTRY), 'utf8').split('#[cfg(test)]')[0];
  for (const [, name, about] of registry.matchAll(
    /builtin_slash\(\s*"([\w-]+)",\s*"((?:[^"\\]|\\.)*)"/g,
  )) {
    entries.push(entry('slash', name, REGISTRY, [`/${name}`], { typed: `/${name}`, about }));
  }
  const keys = fs.readFileSync(path.join(root, KEYS), 'utf8');
  const bindings = new Map(
    [...keys.matchAll(/Self::(\w+) => Some\("([^"]+)"\)/g)].map(([, a, b]) => [a, b]),
  );
  const labels = keys.slice(keys.indexOf('fn label('), keys.indexOf('fn from_config_key'));
  for (const [, action, label] of labels.matchAll(/Self::(\w+) => "([^"]+)"/g)) {
    entries.push(
      entry('shortcut', kebab(action), KEYS, [label], {
        keys: bindings.get(action) ?? 'not set until the person sets one',
      }),
    );
  }
  for (const kind of ['command', 'flag', 'slash', 'shortcut']) {
    if (!entries.some((item) => item.kind === kind))
      throw new Error(`the CLI ${kind} list was not found`);
  }
  return { entries };
}
