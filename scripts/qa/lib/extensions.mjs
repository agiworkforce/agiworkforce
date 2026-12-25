// Chrome and VS Code. Both declare their commands in a manifest and draw their
// panels with plain DOM or HTML strings, so both are read the same way.
import fs from 'node:fs';
import path from 'node:path';

import { isTestPath, listSourceFiles, toRepoRelative } from '../../lib/module-graph.mjs';
import { flattenControls, kebab } from './components.mjs';
import { chromeMessages, englishMessages } from './messages.mjs';
import { normalizeLabel, readControls, sharedConstants } from './source-controls.mjs';

const CHROME = 'apps/extension';
const VSCODE = 'apps/extension-vscode';

function drawnParts({ root, folder, surface, resolveMessage, kindOf }) {
  const files = listSourceFiles(path.join(root, folder, 'src')).filter(
    (file) => /\.tsx?$/.test(file) && !isTestPath(toRepoRelative(root, file)),
  );
  const texts = new Map(files.map((file) => [file, fs.readFileSync(file, 'utf8')]));
  const shared = sharedConstants(texts, resolveMessage);
  const entries = [];
  for (const [file, text] of texts) {
    const source = toRepoRelative(root, file);
    const { units, choices } = readControls(file, text, { resolveMessage, shared, nested: true });
    const base = kebab(path.basename(source).replace(/\.tsx?$/, ''));
    for (const [unit, controls] of units) {
      const own = units.size === 1 ? base : `${base}-${kebab(unit)}`;
      const flat = flattenControls({
        units: new Map([[unit, controls]]),
        choices: new Map([[unit, choices.get(unit) ?? new Set()]]),
      });
      entries.push({
        id: `${kindOf(source, unit)}:${surface}/${own}`,
        surface,
        kind: kindOf(source, unit),
        source,
        unit,
        ...flat,
      });
    }
  }
  return entries;
}

const plain = (text) => normalizeLabel(text).replace(/\.$/, '');
const single = (surface, kind, name, source, labels, extra = {}) => ({
  id: `${kind}:${surface}/${name}`,
  surface,
  kind,
  source,
  controls: 1,
  unlabelled: [],
  labels: labels.filter(Boolean).map(plain),
  ...extra,
});

export function collectChrome(root) {
  const source = `${CHROME}/manifest.json`;
  const manifest = JSON.parse(fs.readFileSync(path.join(root, source), 'utf8'));
  const message = chromeMessages(root);
  const words = (value) => value?.replace(/__MSG_(\w+)__/g, (_, key) => message(key) ?? key);
  const commands = Object.entries(manifest.commands).map(([name, command]) =>
    single('chrome', 'shortcut', kebab(name), source, [words(command.description)], {
      keys:
        command.suggested_key?.mac ??
        command.suggested_key?.default ??
        'not set until the person sets one',
    }),
  );
  const background = `${CHROME}/src/background.ts`;
  const text = fs.readFileSync(path.join(root, background), 'utf8');
  const menu = [
    ...text.matchAll(/\{ id: '([\w-]+)', title: t\('(\w+)'\), contexts: \['(\w+)'\]/g),
  ].map(([, id, key, context]) =>
    single('chrome', 'context-menu', id, background, [message(key)?.replace('%s', '{…}')], {
      on: context,
    }),
  );
  if (menu.length === 0) throw new Error(`${background}: the context menu list was not found`);
  const screens = [
    single('chrome', 'window', 'toolbar-icon', source, [manifest.action.default_title]),
    single('chrome', 'window', 'side-panel', `${CHROME}/src/side_panel.html`, []),
    single('chrome', 'window', 'options', `${CHROME}/src/options.html`, []),
    single('chrome', 'window', 'first-run', `${CHROME}/src/first_run.html`, []),
    single('chrome', 'window', 'managed-site-policy', `${CHROME}/managed-schema.json`, []),
  ];
  const kindOf = (file) =>
    /Sheet\.ts$/.test(file) ? 'sheet' : /[mM]enu\.ts$|commandPalette/.test(file) ? 'menu' : 'panel';
  return {
    entries: [
      ...screens,
      ...commands,
      ...menu,
      ...drawnParts({ root, folder: CHROME, surface: 'chrome', resolveMessage: message, kindOf }),
    ],
  };
}

export function collectVsCode(root) {
  const source = `${VSCODE}/package.json`;
  const { contributes } = JSON.parse(fs.readFileSync(path.join(root, source), 'utf8'));
  const short = (command) => kebab(command.replace(/^agi-workforce\./, ''));
  const hidden = new Set(
    (contributes.menus.commandPalette ?? [])
      .filter((item) => item.when === 'false')
      .map((item) => item.command),
  );
  const keys = new Map(
    contributes.keybindings.map((binding) => [binding.command, binding.mac ?? binding.key]),
  );
  const places = new Map();
  for (const [place, items] of Object.entries(contributes.menus)) {
    if (place === 'commandPalette') continue;
    for (const item of items)
      places.set(item.command, [...(places.get(item.command) ?? []), place]);
  }
  const commands = contributes.commands.map((command) =>
    single('vscode', 'command', short(command.command), source, [command.title], {
      inPalette: !hidden.has(command.command),
      ...(keys.has(command.command) ? { keys: keys.get(command.command) } : {}),
      ...(places.has(command.command) ? { menus: places.get(command.command) } : {}),
    }),
  );
  const groups = Array.isArray(contributes.configuration)
    ? contributes.configuration
    : [contributes.configuration];
  const settings = groups.flatMap((group) =>
    Object.entries(group.properties).map(([key, setting]) =>
      single('vscode', 'setting', kebab(key.replace(/^agiWorkforce\./, '')), source, [], {
        setting: key,
        type: setting.type,
        default: setting.default,
        ...(setting.enum ? { options: setting.enum } : {}),
      }),
    ),
  );
  const steps = contributes.walkthroughs.flatMap((walkthrough) =>
    walkthrough.steps.map((step) =>
      single('vscode', 'walkthrough', kebab(step.id), source, [
        step.title,
        ...[...step.description.matchAll(/\[([^\]]+)\]\(command:/g)].map(([, text]) => text),
      ]),
    ),
  );
  const participant = contributes.chatParticipants.flatMap((entry) =>
    entry.commands.map((command) =>
      single('vscode', 'chat-command', command.name, source, [], {
        typed: `@${entry.name} /${command.name}`,
      }),
    ),
  );
  const views = Object.values(contributes.views)
    .flat()
    .map((view) =>
      single('vscode', 'view', kebab(view.id.replace(/^agi-workforce\./, '')), source, [view.name]),
    );
  const entries = [
    ...views,
    ...commands,
    ...settings,
    ...steps,
    ...participant,
    ...drawnParts({
      root,
      folder: VSCODE,
      surface: 'vscode',
      resolveMessage: englishMessages(root),
      kindOf: () => 'panel',
    }),
  ];
  const bound = contributes.keybindings.filter(
    (b) => !contributes.commands.some((c) => c.command === b.command),
  );
  for (const binding of bound) {
    entries.push(
      single('vscode', 'shortcut', short(binding.command), source, [], {
        keys: binding.mac ?? binding.key,
      }),
    );
  }
  return { entries };
}
