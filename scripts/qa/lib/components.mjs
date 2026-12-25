// What the web app, the phone app and AGI Code share: a component file is on
// screen when a page reaches it through imports, and it is listed when it holds a
// control. Nothing is picked by hand, so nothing can be forgotten by hand.
import fs from 'node:fs';
import path from 'node:path';

import { isTestPath, toRepoRelative } from '../../lib/module-graph.mjs';
import { readControls, sharedConstants } from './source-controls.mjs';

const KIND_BY_NAME = [
  [/(Dialog|Modal|Lightbox)$/i, 'dialog'],
  [/(Sheet|Drawer)$/i, 'sheet'],
  [/(Menu|Dropdown|Popover|Picker|Selector|Palette)$/i, 'menu'],
];
const DROPPED_SUFFIX = {
  dialog: /(Dialog|Modal)$/,
  sheet: /(Sheet|Drawer)$/,
  menu: /(Menu|Dropdown)$/,
};
const PASS_THROUGH_FOLDERS = new Set(['src', 'components', 'apps', 'packages', 'features', 'lib']);

export function kebab(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

/** What a component file is on screen: its own name says it first, then what it opens. */
export function componentKind(baseName, overlays) {
  for (const [pattern, kind] of KIND_BY_NAME) if (pattern.test(baseName)) return kind;
  const opens = (pattern) => overlays.some((name) => pattern.test(name));
  if (opens(/^((Alert)?Dialog(Content|Popup)|ModalContent|Modal|role:(alert)?dialog)$/))
    return 'dialog';
  if (opens(/^(SheetContent|DrawerContent|BottomSheet\w*|AppSheet)$/)) return 'sheet';
  if (opens(/^(DropdownMenuContent|PopoverContent|MenuPopup|role:menu)$/)) return 'menu';
  return 'panel';
}

export function componentSlug(baseName, kind) {
  const short = DROPPED_SUFFIX[kind] ? baseName.replace(DROPPED_SUFFIX[kind], '') : baseName;
  return kebab(short || baseName);
}

export function flattenControls({ units, choices }) {
  const controls = [...units.values()].flat();
  const labels = new Set(controls.flatMap((control) => control.labels));
  // A list of words belongs to a control only where a control shows run-time text.
  if (controls.some((control) => control.dynamic)) {
    for (const list of choices.values()) for (const text of list) labels.add(text);
  }
  return {
    controls: controls.length,
    unlabelled: controls
      .filter((control) => control.labels.length === 0)
      .map((control) => control.line),
    labels: [...labels],
  };
}

/** Two files that would share an id each get the name of the folder they sit in. */
export function assignIds(entries) {
  const byId = new Map();
  for (const entry of entries) byId.set(entry.id, [...(byId.get(entry.id) ?? []), entry]);
  for (const [id, list] of byId) {
    if (list.length === 1) continue;
    const folders = list.map((entry) =>
      entry.source
        .split('/')
        .slice(0, -1)
        .filter((segment) => !PASS_THROUGH_FOLDERS.has(segment)),
    );
    let depth = 1;
    const names = (levels) => folders.map((segments) => kebab(segments.slice(-levels).join('-')));
    while (depth < 6 && new Set(names(depth)).size < list.length) depth += 1;
    const [prefix, slug] = id.split('/');
    names(depth).forEach((name, index) => {
      const unique = names(depth).indexOf(name) === index;
      const fallback = kebab(path.basename(list[index].source));
      list[index].id = `${prefix}/${unique ? `${name}-${slug}` : `${name}-${fallback}`}`;
    });
  }
  return entries;
}

export function distancesFrom(entry, dependencies) {
  const seen = new Map([[entry, 0]]);
  for (const [file, distance] of seen) {
    for (const child of dependencies(file)) if (!seen.has(child)) seen.set(child, distance + 1);
  }
  return seen;
}

/**
 * Every component file with a control that `screens` or `frames` reach.
 * `screens` is `[{ file, name }]`; a frame (a layout, an error page) is on
 * screen without being an address of its own.
 */
export function collectComponents({
  root,
  surface,
  screens,
  frames = [],
  dependencies,
  include,
  resolveMessage,
}) {
  const nearest = new Map();
  const reachable = new Set();
  for (const { file, name } of screens) {
    for (const [target, distance] of distancesFrom(file, dependencies)) {
      reachable.add(target);
      if (!nearest.has(target)) nearest.set(target, []);
      nearest.get(target).push([distance, name]);
    }
  }
  for (const file of frames)
    for (const target of distancesFrom(file, dependencies).keys()) reachable.add(target);

  const texts = new Map(
    [...reachable]
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => [file, fs.readFileSync(file, 'utf8')]),
  );
  const strings = { resolveMessage, shared: sharedConstants(texts, resolveMessage) };
  const isScreen = new Set(screens.map(({ file }) => file));
  const components = [];
  for (const [file, text] of texts) {
    const source = toRepoRelative(root, file);
    if (!source.endsWith('.tsx') || isTestPath(source) || isScreen.has(file) || !include(source))
      continue;
    const read = readControls(file, text, strings);
    const flat = flattenControls(read);
    if (flat.controls === 0) continue;
    // A shared building block without words of its own is met wherever it is used.
    if (
      /^packages\/ui\/ui\/|\/components\/ui\/|\/src\/ui\//.test(source) &&
      flat.labels.length === 0
    )
      continue;
    const baseName = path.basename(source, '.tsx');
    const isFrame = frames.includes(file);
    const kind = isFrame ? 'panel' : componentKind(baseName, read.overlays);
    const seen = (nearest.get(file) ?? []).sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
    components.push({
      id: isFrame
        ? `panel:${surface}/frame-${kebab(path.dirname(source).split('/app').at(-1) || 'root')}-${kebab(baseName)}`
        : `${kind}:${surface}/${componentSlug(baseName, kind)}`,
      surface,
      kind,
      source,
      seenOn: seen.slice(0, 3).map(([, name]) => name),
      seenOnCount: seen.length,
      ...flat,
    });
  }
  return { components: assignIds(components), reachable, strings, texts };
}
