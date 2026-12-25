// The phone app: Expo Router screens from the file system, and what they reach.
import fs from 'node:fs';
import path from 'node:path';

import {
  collectWorkspacePackageAliases,
  createResolver,
  listSourceFiles,
  toRepoRelative,
} from '../../lib/module-graph.mjs';
import { collectComponents, distancesFrom, flattenControls, kebab } from './components.mjs';
import { createGraph } from './imports.mjs';
import { englishMessages } from './messages.mjs';
import { readControls } from './source-controls.mjs';

const MOBILE = 'apps/mobile';
const FRAME = /^(_layout|error|\+\w[\w-]*)\.tsx$/;

export function mobileRoute(relativeToApp) {
  const segments = relativeToApp
    .replace(/\.tsx$/, '')
    .split('/')
    .filter((segment) => !/^\(.*\)$/.test(segment) && segment !== 'index');
  return `/${segments.join('/')}`;
}

export function collectMobile(root) {
  const app = path.join(root, MOBILE, 'app');
  const relative = (file) => path.relative(app, file).split(path.sep).join('/');
  const files = listSourceFiles(app).filter((file) => file.endsWith('.tsx'));
  const frames = files.filter((file) => FRAME.test(path.basename(file)));
  const screenFiles = files.filter((file) => !frames.includes(file));
  const dependencies = createGraph(
    createResolver({ ...collectWorkspacePackageAliases(root), '@/*': path.join(root, MOBILE) }),
  );
  // Several groups hold an index: the group's name keeps their ids apart.
  const seen = new Set();
  const screens = screenFiles.map((file) => {
    let name = mobileRoute(relative(file));
    if (seen.has(name))
      name = `/${relative(file)
        .replace(/\.tsx$/, '')
        .replace(/[()]/g, '')}`;
    seen.add(name);
    return { file, name };
  });
  const { components, strings, texts } = collectComponents({
    root,
    surface: 'mobile',
    screens,
    frames,
    dependencies,
    include: (source) => source.startsWith(`${MOBILE}/`),
    resolveMessage: englishMessages(root),
  });
  const entries = screens.map(({ file, name }) => {
    // A route file is often one line that names its screen, so the screen's own file is named beside it.
    const flat = flattenControls(readControls(file, texts.get(file), strings));
    const screenFile = [...distancesFrom(file, dependencies).keys()].find(
      (target) => target !== file && target.endsWith('.tsx'),
    );
    return {
      id: `mobile:${name}`,
      surface: 'mobile',
      kind: 'screen',
      source: toRepoRelative(root, file),
      ...(flat.controls === 0 && screenFile
        ? { screenSource: toRepoRelative(root, screenFile) }
        : {}),
      ...flat,
    };
  });
  return { entries: [...entries, ...components, ...nativeParts(root)] };
}

/** What the phone itself draws for the app: Siri and Shortcuts actions, home screen shortcuts, the widget and the share sheet. */
function nativeParts(root) {
  const part = (kind, name, source, labels) => ({
    id: `${kind}:mobile/${name}`,
    surface: 'mobile',
    kind,
    source,
    controls: 1,
    unlabelled: [],
    labels,
  });
  const read = (source) => fs.readFileSync(path.join(root, source), 'utf8');
  const intents = `${MOBILE}/native/ios/AGIAppIntents`;
  const found = fs
    .readdirSync(path.join(root, intents))
    .filter((file) => file.endsWith('Intent.swift'))
    .map((file) => {
      const [, title] =
        read(`${intents}/${file}`).match(/static var title: LocalizedStringResource = "([^"]+)"/) ??
        [];
      return part(
        'siri-shortcut',
        kebab(file.replace(/(Intent)?\.swift$/, '')),
        `${intents}/${file}`,
        [title].filter(Boolean),
      );
    });
  const shortcuts = `${MOBILE}/native/android/shortcuts/agi_shortcut_values.xml`;
  for (const [, name, label] of read(shortcuts).matchAll(
    /name="agi_shortcut_(\w+?)_long">([^<]+)</g,
  )) {
    found.push(part('home-screen-shortcut', kebab(name), shortcuts, [label]));
  }
  found.push(
    part('widget', 'quick-actions', `${MOBILE}/native/android/widget/AGIQuickActionsWidget.kt`, []),
    part(
      'share-sheet',
      'ios',
      `${MOBILE}/native/ios/AGIShareExtension/ShareViewController.swift`,
      [],
    ),
    part('share-sheet', 'android', `${MOBILE}/native/android/withAGIShareIntent.cjs`, []),
    part('shortcut', 'hardware-keyboard', `${MOBILE}/native/ios/AGIKeyCommands.swift`, []),
  );
  if (found.length < 10) throw new Error(`${intents}: the phone's own actions were not found`);
  return found;
}
