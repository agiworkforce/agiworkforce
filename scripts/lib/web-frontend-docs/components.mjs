/** Exported React components of the web app and of the packages it shares, read from their syntax. */
import path from 'node:path';

import ts from 'typescript';

import { collapse, isTestPath, leadingSentence, propertyName } from './source.mjs';

const MAX_DEPTH = 8;
const LONGEST_TYPE = 110;
const LONGEST_DEFAULT = 60;
const USERS_SHOWN = 4;
const PAGES_SHOWN = 4;
const PARTS_SHOWN = 8;
const HOOKS_SHOWN = 6;
const OUTSIDE_SHOWN = 4;
const HAND_WRITTEN = 'docs/architecture/web-frontend/';

/**
 * Lines that change with the code around a component and not with the component. The check does
 * not compare them, so they are as old as the last render; the index of the lists says so.
 */
export const NEIGHBOUR_LINES = ['Used in: ', 'Shown on: ', 'Built from: ', 'Described in: '];

function isComponentName(name) {
  return /^[A-Z][a-zA-Z0-9]*$/.test(name) && /[a-z]/.test(name);
}

function unwrap(node) {
  let value = node;
  while (
    value &&
    (ts.isParenthesizedExpression(value) ||
      ts.isAsExpression(value) ||
      ts.isSatisfiesExpression(value))
  ) {
    value = value.expression;
  }
  return value;
}

function isFunction(node) {
  return (
    ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node)
  );
}

/** Finds the function a component is made of, through lazy loading and calls such as memo(). */
function componentParts(workspace, file, node, hops = 0) {
  const tree = workspace.tree(file);
  const value = unwrap(ts.isVariableDeclaration(node) ? node.initializer : node);
  if (!value || hops > MAX_DEPTH) return null;
  if (isFunction(value)) {
    const typed = ts.isVariableDeclaration(node) ? node.type : null;
    const given = typed && ts.isTypeReferenceNode(typed) ? typed.typeArguments?.[0] : null;
    return { file, fn: value, props: given ?? value.parameters[0]?.type ?? null };
  }
  if (ts.isClassDeclaration(value) || ts.isClassExpression(value)) {
    const base = value.heritageClauses?.[0]?.types[0];
    if (!base || !/(?:^|\.)(?:Pure)?Component$/.test(base.expression.getText(tree))) return null;
    return { file, fn: null, props: base.typeArguments?.[0] ?? null };
  }
  if (ts.isCallExpression(value)) {
    const callee = value.expression.getText(tree);
    if (/lazy$|^dynamic$/.test(callee)) {
      const target = lazyTarget(workspace, file, value.arguments[0]);
      const found = target ? workspace.declaration(target.file, target.name) : null;
      const inner = found ? componentParts(workspace, target.file, found, hops + 1) : null;
      return inner
        ? { ...inner, wrapper: 'loaded when it is first needed' }
        : {
            file,
            fn: null,
            props: value.typeArguments?.[0] ?? null,
            wrapper: 'loaded when it is first needed',
          };
    }
    const argument = value.arguments[0];
    if (!argument) return null;
    let inner = null;
    if (ts.isIdentifier(argument)) {
      const found = workspace.lookup(file, argument.text);
      inner = found?.node ? componentParts(workspace, found.file, found.node, hops + 1) : null;
    } else {
      inner = componentParts(workspace, file, argument, hops + 1);
    }
    if (!inner) return null;
    const types = value.typeArguments;
    if (/forwardRef$/.test(callee) && types?.[1]) return { ...inner, file, props: types[1] };
    return inner;
  }
  if (
    ts.isPropertyAccessExpression(value) &&
    /Primitive\b|^[A-Z]\w*\.[A-Z]/.test(value.getText(tree))
  ) {
    return { file, fn: null, props: null, alias: value.getText(tree) };
  }
  if (ts.isIdentifier(value) && isComponentName(value.text)) {
    const found = workspace.lookup(file, value.text);
    if (found?.node) return componentParts(workspace, found.file, found.node, hops + 1);
  }
  return null;
}

/** The file and name behind `() => import('./x').then((module) => ({ default: module.Y }))`. */
function lazyTarget(workspace, file, loader) {
  if (!loader) return null;
  const text = loader.getText(workspace.tree(file));
  const specifier = /import\(\s*['"]([^'"]+)['"]\s*\)/.exec(text)?.[1];
  if (!specifier) return null;
  const name =
    /default:\s*\w+\.(\w+)/.exec(text)?.[1] ??
    /\{\s*default:\s*(\w+)\s*\}/.exec(text)?.[1] ??
    /=>\s*\w+\.([A-Z]\w*)/.exec(text)?.[1] ??
    'default';
  return workspace.origin(workspace.resolve(file, specifier), name);
}

class Props {
  constructor(workspace) {
    this.workspace = workspace;
    this.members = new Map();
    this.rest = new Set();
  }

  add(member) {
    const known = this.members.get(member.name);
    if (!known) this.members.set(member.name, member);
    else if (!known.type.split(' | ').includes(member.type)) {
      known.type = `${known.type} | ${member.type}`;
      known.optional ||= member.optional;
    }
  }

  describe(file, node, depth = 0) {
    const { workspace } = this;
    const tree = workspace.tree(file);
    if (!node || depth > MAX_DEPTH) return;
    if (ts.isParenthesizedTypeNode(node)) {
      this.describe(file, node.type, depth + 1);
    } else if (ts.isTypeLiteralNode(node) || ts.isInterfaceDeclaration(node)) {
      this.literal(tree, node.members);
      for (const clause of node.heritageClauses ?? []) {
        for (const type of clause.types) this.reference(file, type, type.expression, depth + 1);
      }
    } else if (ts.isIntersectionTypeNode(node)) {
      for (const part of node.types) this.describe(file, part, depth + 1);
    } else if (ts.isUnionTypeNode(node)) {
      this.union(file, node, depth + 1);
    } else if (ts.isTypeReferenceNode(node)) {
      this.reference(file, node, node.typeName, depth + 1);
    } else {
      this.rest.add(collapse(node.getText(tree)));
    }
  }

  literal(tree, members) {
    for (const member of members) {
      const name = member.name ? (propertyName(member.name) ?? member.name.getText(tree)) : null;
      if (ts.isPropertySignature(member) && name) {
        this.add({
          name,
          type: member.type ? collapse(member.type.getText(tree)) : 'unknown',
          optional: Boolean(member.questionToken),
        });
      } else if (ts.isMethodSignature(member) && name) {
        const parameters = member.parameters.map((parameter) => parameter.getText(tree)).join(', ');
        this.add({
          name,
          type: collapse(`(${parameters}) => ${member.type?.getText(tree) ?? 'void'}`),
          optional: Boolean(member.questionToken),
        });
      }
    }
  }

  /** A union of shapes: a prop that only some shapes have is optional. */
  union(file, node, depth) {
    const shapes = node.types.map((type) => {
      const shape = new Props(this.workspace);
      shape.describe(file, type, depth);
      return shape;
    });
    if (shapes.some((shape) => shape.members.size === 0)) {
      this.rest.add(collapse(node.getText(this.workspace.tree(file))));
      return;
    }
    for (const shape of shapes) {
      for (const member of shape.members.values()) {
        const everywhere = shapes.every((other) => other.members.has(member.name));
        this.add({ ...member, optional: member.optional || !everywhere });
      }
      for (const words of shape.rest) this.rest.add(words);
    }
  }

  reference(file, node, target, depth) {
    const { workspace } = this;
    const tree = workspace.tree(file);
    const name = target.getText(tree);
    const [first, second] = node.typeArguments ?? [];
    if (name === 'VariantProps' && first && ts.isTypeQueryNode(first)) {
      this.variants(file, first.exprName.getText(tree));
      return;
    }
    if (/^(?:React\.)?PropsWithChildren$/.test(name)) {
      if (first) this.describe(file, first, depth);
      this.add({ name: 'children', type: 'ReactNode', optional: true });
      return;
    }
    if (/^(?:Readonly|Partial|Required|NonNullable)$/.test(name) && first) {
      const inner = new Props(workspace);
      inner.describe(file, first, depth);
      for (const member of inner.members.values()) {
        this.add({
          ...member,
          optional: name === 'Partial' ? true : name === 'Required' ? false : member.optional,
        });
      }
      for (const words of inner.rest) this.rest.add(words);
      return;
    }
    if (/^(?:Omit|Pick)$/.test(name) && first && second) {
      const inner = new Props(workspace);
      inner.describe(file, first, depth);
      const keys = (ts.isUnionTypeNode(second) ? second.types : [second]).map((key) =>
        ts.isLiteralTypeNode(key) && ts.isStringLiteral(key.literal) ? key.literal.text : null,
      );
      if (inner.members.size === 0 || inner.rest.size > 0 || keys.includes(null)) {
        this.rest.add(collapse(node.getText(tree)));
        if (keys.includes(null)) return;
      }
      for (const member of inner.members.values()) {
        if (keys.includes(member.name) === (name === 'Pick')) this.add(member);
      }
      return;
    }
    const found = /^\w+$/.test(name) ? workspace.lookup(file, name) : null;
    if (
      found?.node &&
      (ts.isInterfaceDeclaration(found.node) || ts.isTypeAliasDeclaration(found.node))
    ) {
      this.describe(
        found.file,
        ts.isTypeAliasDeclaration(found.node) ? found.node.type : found.node,
        depth,
      );
      return;
    }
    this.rest.add(collapse(node.getText(tree)));
  }

  /** The variants a cva() call declares, with their names as the values of the prop. */
  variants(file, name) {
    const found = this.workspace.lookup(file, name);
    const call =
      found?.node && ts.isVariableDeclaration(found.node) ? unwrap(found.node.initializer) : null;
    const options = call && ts.isCallExpression(call) ? call.arguments[1] : null;
    if (!options || !ts.isObjectLiteralExpression(options)) {
      this.rest.add(`VariantProps<typeof ${name}>`);
      return;
    }
    const entries = (key) => {
      const property = options.properties.find((entry) => propertyName(entry.name) === key);
      const value =
        property && ts.isPropertyAssignment(property) ? unwrap(property.initializer) : null;
      return value && ts.isObjectLiteralExpression(value) ? value.properties : [];
    };
    const defaults = new Map(
      entries('defaultVariants').map((entry) => [
        propertyName(entry.name),
        ts.isPropertyAssignment(entry) ? collapse(entry.initializer.getText()) : null,
      ]),
    );
    for (const variant of entries('variants')) {
      const key = propertyName(variant.name);
      const value = ts.isPropertyAssignment(variant) ? unwrap(variant.initializer) : null;
      if (!key || !value || !ts.isObjectLiteralExpression(value)) continue;
      const names = value.properties.map((entry) => propertyName(entry.name)).filter(Boolean);
      const isSwitch = names.every((word) => word === 'true' || word === 'false');
      this.add({
        name: key,
        type: isSwitch ? 'boolean' : names.map((word) => `'${word}'`).join(' | '),
        optional: true,
        initial: defaults.get(key) ?? null,
        whole: true,
      });
    }
  }
}

/** Defaults written where the function takes its props apart. */
function defaultsOf(fn, tree) {
  const defaults = new Map();
  const read = (pattern) => {
    for (const element of pattern.elements) {
      const name = propertyName(element.propertyName ?? element.name);
      if (name && element.initializer)
        defaults.set(name, collapse(element.initializer.getText(tree)));
    }
  };
  const [first] = fn?.parameters ?? [];
  if (!first) return defaults;
  if (ts.isObjectBindingPattern(first.name)) read(first.name);
  else if (fn.body && ts.isBlock(fn.body)) {
    for (const statement of fn.body.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (
          ts.isObjectBindingPattern(declaration.name) &&
          declaration.initializer?.getText(tree) === first.name.getText(tree)
        ) {
          read(declaration.name);
        }
      }
    }
  }
  return defaults;
}

function propsOf(workspace, parts) {
  const props = new Props(workspace);
  if (parts.props) props.describe(parts.file, parts.props);
  const fnTree = parts.fn ? parts.fn.getSourceFile() : null;
  const defaults = defaultsOf(parts.fn, fnTree);
  const list = [...props.members.values()].map((member) => ({
    ...member,
    initial: defaults.get(member.name) ?? member.initial ?? null,
  }));
  const takesAny = !parts.props && parts.fn?.parameters.length > 0;
  const own = [...defaults].filter(([name]) => !props.members.has(name));
  return { list, rest: [...props.rest], own, untyped: takesAny };
}

function usedInOwnFile(workspace, file, name) {
  let count = 0;
  const visit = (node) => {
    if (ts.isExportDeclaration(node) || ts.isExportAssignment(node)) return;
    if (ts.isIdentifier(node) && node.text === name) {
      const isDisplayName =
        ts.isPropertyAccessExpression(node.parent) && node.parent.name.text === 'displayName';
      if (!isDisplayName) count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(workspace.tree(file));
  return count > 1;
}

/** Every exported component of one file, by the name it is exported under. */
export function componentsOf(workspace, file) {
  const tree = workspace.tree(file);
  const { declarations, named } = workspace.exportsOf(file);
  const found = [];
  for (const [exported, entry] of named) {
    if (entry.specifier) continue;
    const node = declarations.get(entry.local);
    if (!node) continue;
    const isDefault = exported === 'default';
    const fallback = path.posix.basename(file).replace(/\.tsx?$/, '');
    const name = isDefault ? (entry.local === 'default' ? fallback : entry.local) : exported;
    if (!isComponentName(name)) continue;
    if (isDefault && named.get(name)?.local === entry.local) continue;
    const parts = componentParts(workspace, file, node);
    if (!parts) continue;
    const statement = ts.isVariableDeclaration(node) ? node.parent.parent : node;
    found.push({
      name,
      file,
      exported,
      sentence: leadingSentence(tree, statement),
      usedAtHome: usedInOwnFile(workspace, file, entry.local),
      alias: parts.alias ?? null,
      wrapper: parts.wrapper ?? null,
      props: propsOf(workspace, parts),
      parts: builtFrom(workspace, parts),
    });
  }
  return found.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

const NO_PART = new Set(['react', 'next/link', '@agiworkforce/icons', 'lucide-react']);

/** What a component draws and which hooks it asks: names of this repository, and outside packages. */
function builtFrom(workspace, { file, fn }) {
  const found = { drawn: new Set(), hooks: new Set(), outside: new Set() };
  if (!fn) return found;
  const imports = workspace.imports(file);
  const { declarations } = workspace.exportsOf(file);
  const note = (name, kind) => {
    const imported = imports.get(name);
    if (!imported) {
      if (declarations.has(name)) found[kind].add(name);
      return;
    }
    if (NO_PART.has(imported.specifier)) return;
    if (/^(?:[./]|@\/|@features\/|@shared\/|@agiworkforce\/)/.test(imported.specifier)) {
      found[kind].add(imported.name === 'default' || imported.name === '*' ? name : imported.name);
    } else found.outside.add(imported.specifier);
  };
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const [name] = node.tagName.getText(workspace.tree(file)).split('.');
      if (/^[A-Z]/.test(name)) note(name, 'drawn');
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (/^use[A-Z]/.test(node.expression.text)) note(node.expression.text, 'hooks');
    }
    ts.forEachChild(node, visit);
  };
  visit(fn);
  return found;
}

const IMPORT = /(?:^|[\n;])\s*import\s+(?!type\s)([^'"();]*?)\s*from\s*['"]([^'"]+)['"]/g;
const LAZY_IMPORT = /import\(\s*['"]([^'"]+)['"]\s*\)/g;

function importedNames(clause) {
  const names = [];
  const braces = /\{([\s\S]*)\}/.exec(clause);
  const outside = clause
    .replace(/\{[\s\S]*\}/, '')
    .replace(/,/g, ' ')
    .trim();
  if (/^\*\s*as\s+\w+/.test(outside)) names.push({ star: /as\s+(\w+)/.exec(outside)[1] });
  else if (/^\w+/.test(outside)) names.push({ name: 'default' });
  for (const part of braces ? braces[1].split(',') : []) {
    const word = part.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').trim();
    if (word && !/^type\s/.test(word)) names.push({ name: word.split(/\s+as\s+/)[0] });
  }
  return names;
}

/** Finds, for each component, the files that import it: in the web app, elsewhere, and tests. */
export function countImporters(workspace, components) {
  const byOrigin = new Map();
  // Following a name through its re-exports costs a parse, so only names a component has are followed.
  const known = new Set(['default']);
  for (const component of components) {
    const local = workspace.exportsOf(component.file).named.get(component.exported).local;
    const key = `${component.file}#${local}`;
    known.add(component.exported).add(component.name).add(local);
    component.importers = { web: new Set(), elsewhere: new Set(), tests: new Set() };
    byOrigin.set(key, [...(byOrigin.get(key) ?? []), component]);
  }
  const files = [
    ...workspace.list('apps/', /\.tsx?$/),
    ...workspace.list('packages/', /\.tsx?$/),
  ].filter((file) => !file.endsWith('.d.ts'));
  for (const file of files) {
    for (const [, names] of workspace.read(file).matchAll(/export\s*\{([^}]*)\}/g)) {
      for (const [, from, to] of names.matchAll(/(\w+)\s+as\s+(\w+)/g)) {
        if (known.has(from)) known.add(to);
      }
    }
  }
  const note = (file, target, name) => {
    if (!known.has(name)) return;
    const origin = workspace.origin(target, name);
    for (const component of origin ? (byOrigin.get(`${origin.file}#${origin.name}`) ?? []) : []) {
      if (component.file === file) continue;
      const kind = isTestPath(file) ? 'tests' : file.startsWith('apps/web/') ? 'web' : 'elsewhere';
      component.importers[kind].add(file);
    }
  };
  for (const file of files) {
    const source = workspace.read(file);
    for (const [, clause, specifier] of source.matchAll(IMPORT)) {
      if (!/[A-Z*]|^\w+$/.test(clause)) continue;
      const target = workspace.resolve(file, specifier);
      if (!target) continue;
      for (const { name, star } of importedNames(clause)) {
        if (!star) note(file, target, name);
        else {
          for (const [, member] of source.matchAll(new RegExp(`\\b${star}\\.([A-Z]\\w*)`, 'g'))) {
            note(file, target, member);
          }
        }
      }
    }
    for (const match of source.matchAll(LAZY_IMPORT)) {
      const target = workspace.resolve(file, match[1]);
      if (!target || !/\.tsx?$/.test(target)) continue;
      const after = source.slice(match.index, match.index + 240);
      note(file, target, 'default');
      for (const [, word] of after.matchAll(/\b([A-Z]\w*)\b/g)) note(file, target, word);
    }
  }
}

/** For each page, the files its code reaches through imports: its own, its layouts' and its boundaries'. */
function reachOf(workspace, pages) {
  const edges = new Map();
  const follow = (file) => {
    if (edges.has(file)) return edges.get(file);
    const targets = new Set();
    edges.set(file, targets);
    if (!/\.tsx?$/.test(file)) return targets;
    const source = workspace.read(file);
    const add = (target, name) => {
      const origin = workspace.origin(target, name);
      if (origin) targets.add(origin.file);
    };
    for (const [, clause, specifier] of source.matchAll(IMPORT)) {
      const target = workspace.resolve(file, specifier);
      if (!target) continue;
      for (const { name, star } of importedNames(clause)) {
        if (star) targets.add(target);
        else add(target, name);
      }
    }
    for (const match of source.matchAll(LAZY_IMPORT)) {
      const target = workspace.resolve(file, match[1]);
      if (!target) continue;
      targets.add(target);
      const after = source.slice(match.index, match.index + 240);
      for (const [, word] of after.matchAll(/\b([A-Z]\w*)\b/g)) add(target, word);
    }
    return targets;
  };
  return pages.map((page) => {
    const around = [page.loading, page.error, page.notFound].filter(Boolean);
    const seen = new Set([...page.layouts, page.file, ...around]);
    for (const file of seen) for (const target of follow(file)) seen.add(target);
    return { route: page.route, area: page.area, files: seen };
  });
}

/** Pages whose code reaches a component: an upper bound, since a part may show only at times. */
function findPages(workspace, components, pages) {
  const reached = reachOf(workspace, pages);
  for (const component of components) {
    const users = [...component.importers.web, ...component.importers.elsewhere];
    component.pages = reached.filter(
      ({ files }) =>
        files.has(component.file) &&
        (component.usedAtHome || users.some((file) => files.has(file))),
    );
  }
}

/** The hand-written pages that name each component, by its name in a heading or as code. */
function findDescriptions(workspace, components) {
  const pages = workspace.list(HAND_WRITTEN, /^docs\/architecture\/web-frontend\/[^/]+\.md$/);
  const namedBy = new Map();
  for (const page of pages) {
    const text = workspace.read(page);
    const headings = [...text.matchAll(/^#+ (.*)$/gm)].map(([, words]) => words).join(' ');
    const code = [...text.matchAll(/`([^`\n]+)`/g)].map(([, words]) => words).join(' ');
    for (const [name] of `${headings} ${code}`.matchAll(/\b[A-Z]\w*[a-z]\w*\b/g)) {
      namedBy.set(name, (namedBy.get(name) ?? new Set()).add(path.posix.basename(page)));
    }
  }
  for (const component of components) {
    component.described = [...(namedBy.get(component.name) ?? [])].sort();
  }
}

/** The test files next to a component that name it. */
function testsOf(workspace, tests, component) {
  const pattern = new RegExp(`\\b${component.name}\\b`);
  const folder = path.posix.dirname(component.file);
  const near = tests.filter(
    (test) =>
      test.startsWith(`${folder}/`) &&
      !test
        .slice(folder.length + 1)
        .replace(/^__tests__\//, '')
        .includes('/'),
  );
  const own = near.filter((test) =>
    new RegExp(`^${component.name}\\.`).test(path.posix.basename(test)),
  );
  return own.length > 0 ? own : near.filter((test) => pattern.test(workspace.read(test)));
}

export const COMPONENT_SETS = [
  {
    name: 'components-ui.md',
    title: 'Components of the shared package ui',
    about:
      'Small parts with no knowledge of accounts or data, used by the web app and other surfaces, imported from `@agiworkforce/ui`.',
    roots: ['packages/ui/ui/src/'],
  },
  {
    name: 'components-unified-chat.md',
    title: 'Components of the shared package unified-chat',
    about:
      'The chat as every surface shows it, imported from `@agiworkforce/unified-chat`. They get their data and actions from the surface that uses them.',
    roots: ['packages/ui/unified-chat/src/'],
  },
  {
    name: 'components-web-shared.md',
    title: 'Shared components of the web app',
    about: 'Used by more than one area of the web app, imported from `@shared/components`.',
    roots: ['apps/web/shared/components/'],
  },
  {
    name: 'components-web-site.md',
    title: 'Components of the public site',
    about: 'The public pages, their parts and their scenes.',
    roots: ['apps/web/features/site/', 'apps/web/features/marketing/', 'apps/web/features/docs/'],
  },
  {
    name: 'components-web-chat.md',
    title: 'Components of the chat feature',
    about: 'What the web app adds around the shared chat.',
    roots: ['apps/web/features/chat/'],
  },
  {
    name: 'components-web-features.md',
    title: 'Components of the other features',
    about:
      'Accounts, settings, Code, projects, schedules, the workspace console and the rest, by folder.',
    roots: ['apps/web/features/'],
  },
  {
    name: 'components-web-app.md',
    title: 'Components beside a page',
    about:
      'Parts that stand in the folder of the page they were made for, under `apps/web/app`, and the providers around the pages. Pages, layouts and loading, error and not-found screens are in the lists of pages.',
    roots: ['apps/web/app/'],
  },
];

/** Files Next.js gives a meaning by their name. */
const ROUTE_FILE =
  /^apps\/web\/app\/(?:.*\/)?(?:page|layout|template|default|loading|error|global-error|not-found|route|icon|apple-icon|opengraph-image|twitter-image)\.tsx$/;

export function readComponents(workspace, pages = []) {
  const taken = new Set();
  const sets = COMPONENT_SETS.map((set) => {
    const files = set.roots
      .flatMap((root) => workspace.list(root, /\.tsx$/))
      .filter((file) => !isTestPath(file) && !ROUTE_FILE.test(file) && !taken.has(file));
    for (const file of files) taken.add(file);
    return { ...set, components: files.flatMap((file) => componentsOf(workspace, file)) };
  });
  const all = sets.flatMap((set) => set.components);
  countImporters(workspace, all);
  findPages(workspace, all, pages);
  findDescriptions(workspace, all);
  const roots = [...new Set(COMPONENT_SETS.flatMap((set) => set.roots))];
  const tests = [
    ...new Set(roots.flatMap((root) => workspace.list(root, /\.(?:test|spec)\.tsx?$/))),
  ];
  const byFolder = new Map();
  for (const test of tests) {
    const folder = path.posix.dirname(test).replace(/\/__tests__$/, '');
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), test]);
  }
  for (const component of all) {
    component.tests = testsOf(
      workspace,
      byFolder.get(path.posix.dirname(component.file)) ?? [],
      component,
    );
  }
  return sets;
}

function code(text) {
  const words = collapse(text).replace(/\|/g, '\\|');
  return words.includes('`') ? `\`\` ${words} \`\`` : `\`${words}\``;
}

function typeWords(text) {
  return text
    .replace(/<\s+/g, '<')
    .replace(/\s+>/g, '>')
    .replace(/,\s*([>)])/g, '$1');
}

function cut(text, longest) {
  return text.length > longest ? `${text.slice(0, longest).trimEnd()}...` : text;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function importerWords({ web, elsewhere }) {
  if (web.size + elsewhere.size === 0) return 'Imported by no other file.';
  const parts = [`${plural(web.size, 'file')} of the web app`];
  if (elsewhere.size > 0) parts.push(`${plural(elsewhere.size, 'file')} elsewhere`);
  return `Imported by ${parts.join(' and ')}.`;
}

const TESTS_SHOWN = 3;

function testWords(component) {
  const folder = path.posix.dirname(component.file);
  if (component.tests.length > 0) {
    return `Tested in ${component.tests.map((test) => `\`${test.slice(folder.length + 1)}\``).join(', ')}.`;
  }
  const elsewhere = [...component.importers.tests].sort();
  if (elsewhere.length === 0) return 'No test imports it.';
  const more = elsewhere.length - TESTS_SHOWN;
  return `Tested in ${elsewhere
    .slice(0, TESTS_SHOWN)
    .map((test) => `\`${test}\``)
    .join(', ')}${more > 0 ? ' and more' : ''}.`;
}

function shortList(names, shown) {
  const more = names.length - shown;
  const words = names.slice(0, shown).map((name) => `\`${name}\``);
  return `${words.join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}

function pageWords(pages, total) {
  if (pages.length === total) return 'every page';
  if (pages.length <= PAGES_SHOWN)
    return shortList(pages.map(({ route }) => route).sort(), PAGES_SHOWN);
  const areas = new Map();
  for (const { area } of pages) areas.set(area, (areas.get(area) ?? 0) + 1);
  const parts = [...areas].sort(([a], [b]) => (a < b ? -1 : 1)).map(([area, n]) => `${n} ${area}`);
  return parts.length === 1
    ? `${pages.length} ${pages[0].area} pages, such as ${shortList(
        [...pages]
          .map(({ route }) => route)
          .sort()
          .slice(0, 2),
        2,
      )}`
    : `${pages.length} pages (${parts.join(', ')})`;
}

/** Who uses a component, on which pages, and what it is made of. */
function neighbourLines(component, totalPages) {
  const lines = [];
  const web = [...component.importers.web].map((file) => file.slice('apps/web/'.length)).sort();
  const elsewhere = [...component.importers.elsewhere].sort();
  const users = [...web, ...elsewhere];
  const [usedIn, shownOn, builtOf, describedIn] = NEIGHBOUR_LINES;
  if (users.length > 0) lines.push(`${usedIn}${shortList(users, USERS_SHOWN)}.`, '');
  if (users.length > 0) {
    const pages =
      component.pages.length > 0
        ? pageWords(component.pages, totalPages)
        : 'no page of the web app';
    lines.push(`${shownOn}${pages}.`, '');
  }
  const { drawn, hooks, outside } = component.parts;
  const made = [
    drawn.size > 0 ? shortList([...drawn].sort(), PARTS_SHOWN) : null,
    hooks.size > 0
      ? `${hooks.size === 1 ? 'the hook' : 'the hooks'} ${shortList([...hooks].sort(), HOOKS_SHOWN)}`
      : null,
    outside.size > 0
      ? `${outside.size === 1 ? 'the package' : 'the packages'} ${shortList([...outside].sort(), OUTSIDE_SHOWN)}`
      : null,
  ].filter(Boolean);
  if (made.length > 0) lines.push(`${builtOf}${made.join('; ')}.`, '');
  if (component.described.length > 0) {
    const links = component.described.map((name) => `[${name}](../../../${HAND_WRITTEN}${name})`);
    lines.push(`${describedIn}${links.join(', ')}.`, '');
  }
  return lines;
}

function componentBlock(component, totalPages) {
  const base = path.posix.basename(component.file);
  const lines = [`### ${component.name}`, ''];
  if (component.sentence) lines.push(component.sentence.replace(/([<>])/g, '\\$1'), '');
  const facts = [
    `File: [\`${base}\`](../../../${component.file}).`,
    component.exported === 'default' ? 'The default export.' : null,
    component.wrapper ? 'Loaded when it is first needed.' : null,
    importerWords(component.importers),
    testWords(component),
  ];
  lines.push(facts.filter(Boolean).join(' '), '', ...neighbourLines(component, totalPages));
  const { list, rest, own, untyped } = component.props;
  if (component.alias) {
    lines.push(`Props: those of ${code(component.alias)}.`, '');
    return lines;
  }
  if (list.length > 0) {
    lines.push('| Prop | Type | Default |', '| --- | --- | --- |');
    for (const prop of list) {
      const type = prop.whole ? prop.type : cut(typeWords(prop.type), LONGEST_TYPE);
      const initial = prop.initial
        ? code(cut(prop.initial, LONGEST_DEFAULT))
        : prop.optional
          ? ''
          : 'required';
      lines.push(`| \`${prop.name}\` | ${code(type)} | ${initial} |`);
    }
    lines.push('');
  }
  if (rest.length > 0) {
    lines.push(
      `${list.length > 0 ? 'Also takes' : 'Props'}: ${rest.map((words) => code(cut(typeWords(words), LONGEST_TYPE * 2))).join(', ')}.`,
      '',
    );
  }
  if (own.length > 0) {
    lines.push(
      `Set when you leave it out: ${own.map(([name, value]) => `\`${name}\` to ${code(cut(value, LONGEST_DEFAULT))}`).join(', ')}.`,
      '',
    );
  }
  if (list.length === 0 && rest.length === 0) {
    lines.push(untyped ? 'Props: taken without a written type.' : 'No props.', '');
  }
  return lines;
}

export function renderComponentSet(set, header, totalPages = 0) {
  const folders = new Map();
  for (const component of set.components) {
    const folder = path.posix.dirname(component.file);
    folders.set(folder, [...(folders.get(folder) ?? []), component]);
  }
  const lines = [
    ...header,
    `# ${set.title}`,
    '',
    `${set.about} How to read an entry, and the other lists, are in [components.md](components.md).`,
    '',
  ];
  for (const folder of [...folders.keys()].sort()) {
    lines.push(`## \`${folder}\``, '');
    for (const component of folders.get(folder))
      lines.push(...componentBlock(component, totalPages));
  }
  return lines.join('\n');
}

export function renderComponentIndex(sets, header) {
  const idle = sets
    .flatMap((set) => set.components)
    .filter(({ importers }) => importers.web.size + importers.elsewhere.size === 0);
  const lines = [
    ...header,
    '# Components',
    '',
    'Every exported React component of the web app and of the two packages it shares with other surfaces, except the pages themselves. This is a list to look things up in. Which component to use for what, with its states and behaviour, is in `docs/architecture/web-frontend/components.md`.',
    '',
    '| List | Holds | Components | With a sentence of purpose |',
    '| --- | --- | --- | --- |',
    ...sets.map(
      (set) =>
        `| [${set.title}](${set.name}) | ${set.about} | ${set.components.length} | ${set.components.filter(({ sentence }) => sentence).length} |`,
    ),
    '',
    '## How to read an entry',
    '',
    '- **Props** are read from the type the component declares, through types it takes from other files of the repository. A long type is cut at three dots; the file has the whole of it.',
    '- **Default** is the value written where the component takes its props apart, or the default of its variant. An empty cell is an optional prop without one.',
    '- **Also takes** names a type from an outside package, such as every attribute of a `button`. **Set when you leave it out** gives the defaults of those.',
    '- **Imported by** counts files, without tests. The check compares only whether anything imports a component, not how many files do.',
    '- **Used in** names the first of those files. A path without `apps` or `packages` at its front starts at `apps/web`.',
    '- **Shown on** names the pages whose code reaches the component through imports, their layouts and their loading, error and not-found screens included. It is the widest answer: a part may appear only for some people, after a press or while something runs.',
    '- **Built from** names what the component draws, the hooks it asks and the outside packages it uses. Icons, React and links are left out.',
    '- **Described in** names the hand-written pages that speak of a component with this name. Where two components share a name, the page says which one it means.',
    '- The number of files and these four lines are those of the last render: they change with the code around a component, so the check lets them age. Render again to be sure.',
    '- **Tested in** names the test files beside the component, or, where there are none, tests elsewhere that import it. A test of a larger part may cover it too.',
    '- The sentence under a name says what the component is for. It is the first one of the comment above it. Most components have no such comment. Then follow **Described in**, or read **Shown on** and the name of the folder.',
    '- Left out: components that are not exported, those in tests, fixtures and stories, and a context provider that is exported from a file without markup.',
    '',
    '## Components that no other file imports',
    '',
    'Where the last column says `Yes`, the component is a part of another one in the same file. Where it says `No`, nothing in the repository shows it: it is left over, or offered to an app that does not take it yet. Check before you remove one.',
    '',
  ];
  lines.push('| Component | File | Its own file uses it |', '| --- | --- | --- |');
  for (const component of idle) {
    lines.push(
      `| \`${component.name}\` | \`${component.file}\` | ${component.usedAtHome ? 'Yes' : 'No'} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}
