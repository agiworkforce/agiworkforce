// Reads the controls a person can press, type in or choose out of a source file:
// JSX elements, imperative DOM (`el('button')`, `createElement('button')`) and
// HTML in template strings. Labels are the visible words, resolved through the
// string catalogs; a label built at run time is counted, never guessed.
import ts from 'typescript';

const INTRINSIC = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary']);
const ROLES = new Set([
  'button',
  'checkbox',
  'combobox',
  'link',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'searchbox',
  'slider',
  'switch',
  'tab',
  'textbox',
]);
const HANDLERS = new Set([
  'action',
  'href',
  'onChange',
  'onChangeText',
  'onCheckedChange',
  'onClick',
  'onLongPress',
  'onPress',
  'onSelect',
  'onSubmit',
  'onToggle',
  'onValueChange',
]);
const LABEL_ATTRIBUTES = [
  'aria-label',
  'accessibilityLabel',
  'label',
  'title',
  'placeholder',
  'tooltip',
  'alt',
  'actionLabel',
  'confirmLabel',
  'cancelLabel',
];
const TRANSLATORS = new Set(['t', 'gt', 'msg', 'm', '$t', 'translate', 'i18nT', 'tr']);

// A shared control drawn without words of its own is still one to press; any other
// component with a handler and no words is listed where its own file draws it.
const PRIMITIVE =
  /^([a-z]\w*|Animated\.\w+|(Icon)?Button|Pressable|Touchable\w*|Switch|Input|SearchInput|TextInput|Textarea|TextArea|Checkbox|Radio\w*|Slider|Select|Tab|TabsTrigger|Link|\w*(Menu|Select|Command|Accordion)\w*(Item|Trigger))$/;

const CHOICE_KEYS = new Set([
  'label',
  'ariaLabel',
  'shortLabel',
  'buttonLabel',
  'actionLabel',
  'cta',
]);

const OVERLAY_TAG = /(Dialog|Modal|Sheet|Drawer|Popover|Menu|Dropdown|Tooltip|Lightbox)/;

export const MAX_LABEL = 80;

const ENTITIES = {
  amp: '&',
  apos: '’',
  check: '✓',
  copy: '©',
  gt: '>',
  hellip: '…',
  larr: '←',
  ldquo: '“',
  lsquo: '‘',
  lt: '<',
  middot: '·',
  nbsp: ' ',
  ndash: '–',
  quot: '"',
  rarr: '→',
  rdquo: '”',
  rsquo: '’',
  times: '×',
};

// What decorates a word is not one: an arrow before "Back", or the quote mark
// before a name that is only known at run time.
const DECORATION = /^[\s←→"“”·✓]+|[\s←→"“”·✓]+$/gu;

// `label: 'text-primary'` names the style of a label.
const STYLE_CLASSES =
  /^(?:(?:[\w-]+:)*-?(?:text|bg|border|ring|fill|stroke|font|rounded|shadow|opacity|gap|size)-(?!only\b|to-)[\w/[\].%()-]+(?:\s+|$))+$/;

// `useAtomCommand(command, { label: 'project unarchive' })` names a command for the log.
const REPORTING_HOOK = /^use\w*(Command|Mutation|Query|QueryRunner)$/;

/** Collapses white space, and writes a run-time value as `{…}` so the words around it still match. */
export function normalizeLabel(text) {
  return text
    .replace(/\{\{[^}]*\}\}|\$\{[^}]*\}|\$\{\}/g, '{…}')
    .replace(/&#39;/g, '’')
    .replace(/&#\d+;/g, '')
    .replace(/&([a-z]+);/g, (whole, name) => ENTITIES[name] ?? whole)
    .replace(/\s+/g, ' ')
    .trim();
}

const labelOf = (text) => normalizeLabel(text).replace(DECORATION, '');

/** Whether an object is the options of a hook that only reports under this name. */
function namesACommand(object) {
  const call = object.parent;
  return (
    ts.isCallExpression(call) &&
    ts.isIdentifier(call.expression) &&
    REPORTING_HOOK.test(call.expression.text)
  );
}

function usable(label) {
  return (
    label.length > 0 &&
    label.length <= MAX_LABEL &&
    /[\p{L}\p{N}]/u.test(label.replaceAll('{…}', ''))
  );
}

function tagName(node) {
  return node.tagName.getText();
}

function attributes(node) {
  const found = new Map();
  for (const property of node.attributes.properties) {
    if (ts.isJsxAttribute(property)) found.set(property.name.getText(), property.initializer);
  }
  return found;
}

function makeReader({ sourceFile, resolveMessage, constants }) {
  /** The words of `COPY.send`, where `COPY` may be another file's constant under a shorter name. */
  function named(node) {
    const name = node.getText();
    if (constants.has(name)) return constants.get(name);
    const [head, ...rest] = name.split('.');
    const alias = constants.get(`alias:${head}`);
    return alias ? constants.get([alias, ...rest].join('.')) : undefined;
  }

  /** Every string an expression can show; `dynamic` is set when part of it is only known at run time. */
  function read(node, state) {
    if (!node) return [];
    if (ts.isJsxExpression(node)) return node.expression ? read(node.expression, state) : [];
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node)
    ) {
      return read(node.expression, state);
    }
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isTemplateExpression(node)) {
      return [
        node.head.text + node.templateSpans.map((span) => '{…}' + span.literal.text).join(''),
      ];
    }
    if (ts.isConditionalExpression(node)) {
      return [...read(node.whenTrue, state), ...read(node.whenFalse, state)];
    }
    if (ts.isBinaryExpression(node)) {
      const kind = node.operatorToken.kind;
      if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return read(node.right, state);
      if (kind === ts.SyntaxKind.BarBarToken || kind === ts.SyntaxKind.QuestionQuestionToken) {
        return [...read(node.left, state), ...read(node.right, state)];
      }
      if (kind === ts.SyntaxKind.PlusToken) {
        const left = read(node.left, state);
        const right = read(node.right, state);
        return [`${left[0] ?? '{…}'}${right[0] ?? '{…}'}`];
      }
      state.dynamic = true;
      return [];
    }
    if (ts.isCallExpression(node)) {
      const callee = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : node.expression.getText();
      if (callee === 'translateUi' && node.arguments[2]) return read(node.arguments[2], state);
      const [first, second] = node.arguments;
      if (TRANSLATORS.has(callee) && first) {
        if (second && ts.isStringLiteralLike(second)) return [second.text];
        if (second && ts.isObjectLiteralExpression(second)) {
          const fallback = second.properties.find(
            (property) =>
              ts.isPropertyAssignment(property) && property.name.getText() === 'defaultValue',
          );
          if (fallback) return read(fallback.initializer, state);
        }
        const texts = read(first, state).map((key) => resolveMessage(key));
        if (texts.every((text) => text !== undefined)) return texts;
      }
      // `COPY.removeFile(name)`: a copy constant that takes the name it shows.
      const copy = named(node.expression);
      if (copy) return copy;
      state.dynamic = true;
      return [];
    }
    // gt({ context: '…' })`Send`
    if (ts.isTaggedTemplateExpression(node) && /^(gt|msg)\b/.test(node.tag.getText())) {
      return read(node.template, state);
    }
    if (ts.isIdentifier(node) && constants.has(node.text)) return constants.get(node.text);
    if (ts.isPropertyAccessExpression(node) && named(node)) return named(node);
    if (ts.isNonNullExpression(node)) return read(node.expression, state);
    if (ts.isJsxElement(node) || ts.isJsxFragment(node) || ts.isJsxSelfClosingElement(node)) {
      return readChildren(node, state);
    }
    if (
      node.kind === ts.SyntaxKind.NullKeyword ||
      node.kind === ts.SyntaxKind.FalseKeyword ||
      node.kind === ts.SyntaxKind.TrueKeyword ||
      (ts.isIdentifier(node) && node.text === 'undefined')
    ) {
      return [];
    }
    state.dynamic = true;
    return [];
  }

  function readChildren(node, state) {
    if (ts.isJsxSelfClosingElement(node)) return [];
    const texts = [];
    let run = '';
    const flush = () => {
      if (run.trim()) texts.push(run);
      run = '';
    };
    for (const child of node.children) {
      if (ts.isJsxText(child)) run += child.text;
      else if (ts.isJsxExpression(child) && child.expression) {
        if (ts.isStringLiteralLike(child.expression)) run += child.expression.text;
        else {
          const local = { dynamic: false };
          const inner = read(child.expression, local);
          if (local.dynamic) state.dynamic = true;
          if (inner.length === 1 && !local.dynamic) run += inner[0];
          else if (inner.length === 0 && local.dynamic) run += '{…}';
          else {
            flush();
            texts.push(...inner);
          }
        }
      } else if (ts.isJsxElement(child) || ts.isJsxFragment(child)) {
        flush();
        texts.push(...readChildren(child, state));
      }
    }
    flush();
    return texts;
  }

  return { read, readChildren, sourceFile };
}

/** `const LABEL = 'Send'` and `const COPY = { send: 'Send' }`, so a named string is not reported as run-time text. */
function collectConstants(sourceFile, resolveMessage) {
  const constants = new Map();
  const literal = (node) => {
    if (!node) return undefined;
    if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) return literal(node.body);
    if (ts.isParenthesizedExpression(node)) return literal(node.expression);
    if (ts.isTemplateExpression(node)) {
      return node.head.text + node.templateSpans.map((span) => `{…}${span.literal.text}`).join('');
    }
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return literal(node.expression);
    if (ts.isStringLiteralLike(node)) return node.text;
    if (
      ts.isCallExpression(node) &&
      TRANSLATORS.has(node.expression.getText()) &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      return resolveMessage(node.arguments[0].text);
    }
    return undefined;
  };
  const visit = (node) => {
    if (ts.isImportSpecifier(node) && node.propertyName) {
      constants.set(`alias:${node.name.text}`, node.propertyName.text);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const direct = literal(node.initializer);
      if (direct !== undefined) constants.set(node.name.text, [direct]);
      if (ts.isIdentifier(node.initializer) && /^[A-Z][A-Z0-9_]+$/.test(node.initializer.text)) {
        constants.set(`alias:${node.name.text}`, node.initializer.text);
      }
      let object = node.initializer;
      if (ts.isCallExpression(object) && object.expression.getText() === 'Object.freeze') {
        [object] = object.arguments;
      }
      while (ts.isAsExpression(object) || ts.isSatisfiesExpression(object))
        object = object.expression;
      if (object && ts.isObjectLiteralExpression(object)) {
        for (const property of object.properties) {
          if (!ts.isPropertyAssignment(property)) continue;
          const value = literal(property.initializer);
          if (value !== undefined) {
            constants.set(`${node.name.text}.${property.name.getText()}`, [value]);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return constants;
}

/**
 * Copy constants other files import (`CODE_COPY.shareTeam`). A name two files
 * define with different words is dropped, so no control is given wrong words.
 */
export function sharedConstants(files, resolveMessage) {
  const merged = new Map();
  const clash = new Set();
  for (const [file, text] of files) {
    if (!/export const [A-Z][A-Z0-9_]+/.test(text)) continue;
    const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    for (const [name, value] of collectConstants(sourceFile, resolveMessage)) {
      if (!/^[A-Z][A-Z0-9_]+(\.|$)/.test(name)) continue;
      if (merged.has(name) && merged.get(name)[0] !== value[0]) clash.add(name);
      merged.set(name, value);
    }
  }
  for (const name of clash) merged.delete(name);
  return merged;
}

function isInteractive(name, attrs) {
  if (name === 'input') {
    const type = attrs.get('type');
    return !(type && ts.isStringLiteral(type) && type.text === 'hidden');
  }
  if (INTRINSIC.has(name)) return true;
  const role = attrs.get('role') ?? attrs.get('accessibilityRole');
  if (role && ts.isStringLiteral(role) && ROLES.has(role.text)) return true;
  for (const handler of HANDLERS) {
    if (attrs.has(handler))
      return !/^(form|Form|Suspense|.*Provider)$/.test(name) || handler === 'onClick';
  }
  return false;
}

/** The name of the top-level declaration a node sits in, so a very large file can be split into parts. */
function enclosingUnit(node, sourceFile) {
  let current = node;
  while (current.parent && current.parent !== sourceFile) current = current.parent;
  if (ts.isFunctionDeclaration(current) && current.name) return current.name.text;
  if (ts.isClassDeclaration(current) && current.name) return current.name.text;
  if (ts.isVariableStatement(current)) {
    const [declaration] = current.declarationList.declarations;
    if (ts.isIdentifier(declaration.name)) return declaration.name.text;
  }
  return 'main';
}

/** The nearest named function, for a file that builds a whole surface in one declaration. */
function enclosingFunction(node, sourceFile) {
  for (let current = node.parent; current && current !== sourceFile; current = current.parent) {
    if (ts.isFunctionDeclaration(current) && current.name) return current.name.text;
    if (ts.isMethodDeclaration(current)) return current.name.getText();
  }
  return enclosingUnit(node, sourceFile);
}

function assignedKey(node, name, sourceFile) {
  return `${enclosingFunction(node, sourceFile)}:${name}`;
}

/** Words set on an element after it was made: `button.textContent = t('send')`, `setAttribute('aria-label', …)`. */
function collectAssignedLabels(sourceFile, reader) {
  const byName = new Map();
  // Two functions often both name their element `button`, so the name alone is not enough.
  const add = (target, node) => {
    const name = assignedKey(target, target.getText(), sourceFile);
    const texts = reader.read(node, { dynamic: false });
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(...texts);
  };
  const visit = (node) => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      ['textContent', 'title', 'placeholder', 'ariaLabel', 'innerText'].includes(
        node.left.name.text,
      )
    ) {
      add(node.left.expression, node.right);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'setAttribute' &&
      node.arguments.length === 2 &&
      ts.isStringLiteralLike(node.arguments[0]) &&
      ['aria-label', 'title', 'placeholder'].includes(node.arguments[0].text)
    ) {
      add(node.expression.expression, node.arguments[1]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return byName;
}

function expressionText(initializer) {
  return ts.isJsxExpression(initializer)
    ? initializer.expression?.getText()
    : initializer.getText();
}

/** `<label htmlFor="name">Name</label>`: the words that name a field drawn elsewhere. */
function collectFieldLabels(sourceFile, reader) {
  const byField = new Map();
  const visit = (node) => {
    if (ts.isJsxElement(node) && /label$/i.test(node.openingElement.tagName.getText())) {
      const target = attributes(node.openingElement).get('htmlFor');
      if (target)
        byField.set(expressionText(target), reader.readChildren(node, { dynamic: false }));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return byField;
}

function stringsInside(node, reader) {
  const texts = [];
  const state = { dynamic: false };
  const visit = (child) => {
    if (ts.isPropertyAssignment(child)) {
      const key = child.name.getText().replace(/['"]/g, '');
      if (
        [
          'text',
          'label',
          'title',
          'aria-label',
          'ariaLabel',
          'placeholder',
          'textContent',
        ].includes(key)
      ) {
        texts.push(...reader.read(child.initializer, state));
        return;
      }
      if (['class', 'className', 'type', 'id', 'href', 'role'].includes(key)) return;
    }
    if (ts.isCallExpression(child) && TRANSLATORS.has(child.expression.getText())) {
      texts.push(...reader.read(child, state));
      return;
    }
    ts.forEachChild(child, visit);
  };
  for (const argument of node.arguments.slice(1)) visit(argument);
  return { texts, dynamic: state.dynamic };
}

const HTML_CONTROL = /<(button|select|textarea|a)\b([^>]*)>([\s\S]*?)<\/\1>|<(input)\b([^>]*)>/g;

function htmlControls(text, resolveMessage) {
  const found = [];
  const resolve = (value) =>
    value.replace(
      /\$\{(?:escape\w*\()?t\(\s*'([^']+)'[^}]*\}/g,
      (_, key) => resolveMessage(key) ?? '{…}',
    );
  for (const match of text.matchAll(HTML_CONTROL)) {
    const element = match[1] ?? match[4];
    const rest = match[2] ?? match[5];
    // The words between the tags, without the icon and the tags around them.
    const inner = (element === 'select' ? '' : (match[3] ?? '')).replace(
      /<svg[\s\S]*?<\/svg>|<[^>]*>/g,
      ' ',
    );
    if (/type="hidden"/.test(rest)) continue;
    const labels = [];
    for (const name of ['aria-label', 'title', 'placeholder']) {
      const attribute = rest.match(new RegExp(`${name}="([^"]*)"`));
      if (attribute) labels.push(resolve(attribute[1]));
    }
    labels.push(resolve(inner));
    found.push({ element, labels, offset: match.index });
  }
  return found;
}

/**
 * The controls in one file. `resolveMessage(key)` turns a catalog key into its
 * English words. Returns `{ units, choices, overlays }`; a unit is the top-level
 * declaration that holds the control, and `choices` are the words of option lists.
 */
export function readControls(
  file,
  text,
  { resolveMessage = () => undefined, shared = new Map(), nested = false } = {},
) {
  const sourceFile = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const reader = makeReader({
    sourceFile,
    resolveMessage,
    constants: new Map([...shared, ...collectConstants(sourceFile, resolveMessage)]),
  });
  const assigned = collectAssignedLabels(sourceFile, reader);
  const fieldLabels = collectFieldLabels(sourceFile, reader);
  const units = new Map();
  const choices = new Map();
  const overlays = new Set();

  const add = (node, element, labels, dynamic, offset = 0) => {
    const unit = nested ? enclosingFunction(node, sourceFile) : enclosingUnit(node, sourceFile);
    if (!units.has(unit)) units.set(unit, []);
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart() + offset).line + 1;
    const clean = [...new Set(labels.map(labelOf).filter(usable))];
    units.get(unit).push({ element, line, labels: clean, dynamic: dynamic || clean.length === 0 });
  };

  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = tagName(node);
      const attrs = attributes(node);
      if (OVERLAY_TAG.test(name)) overlays.add(name);
      const role = attrs.get('role');
      if (
        role &&
        ts.isStringLiteral(role) &&
        ['dialog', 'alertdialog', 'menu', 'listbox'].includes(role.text)
      ) {
        overlays.add(`role:${role.text}`);
      }
      if (isInteractive(name, attrs)) {
        const state = { dynamic: false };
        const labels = [];
        for (const key of LABEL_ATTRIBUTES) {
          if (attrs.has(key)) labels.push(...reader.read(attrs.get(key), state));
        }
        if (
          ts.isJsxOpeningElement(node) &&
          !/^(Dialog|Sheet|Popover|DropdownMenu|Tabs|Select)$/.test(name)
        ) {
          labels.push(...reader.readChildren(node.parent, state));
        }
        const id = attrs.get('id');
        if (id) labels.push(...(fieldLabels.get(expressionText(id)) ?? []));
        if (labels.map(labelOf).some(usable) || PRIMITIVE.test(name))
          add(node, name, labels, state.dynamic);
      }
    }
    if (
      ts.isCallExpression(node) &&
      node.arguments[0] &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      const callee = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : node.expression.getText();
      if (['el', 'createElement', 'h'].includes(callee) && INTRINSIC.has(node.arguments[0].text)) {
        const { texts, dynamic } = stringsInside(node, reader);
        const owner = node.parent;
        if (ts.isVariableDeclaration(owner) && ts.isIdentifier(owner.name)) {
          texts.push(...(assigned.get(assignedKey(node, owner.name.text, sourceFile)) ?? []));
        }
        if (ts.isBinaryExpression(owner)) {
          texts.push(...(assigned.get(assignedKey(node, owner.left.getText(), sourceFile)) ?? []));
        }
        // A link made only to start a download is never on screen.
        if (texts.length === 0 && node.arguments[0].text === 'a') return;
        add(node, node.arguments[0].text, texts, dynamic);
      }
    }
    // `OPTIONS.map((option) => <button>{option.label}</button>)`: the control is
    // read above as run-time text, its words sit in the list it is drawn from.
    if (
      ts.isPropertyAssignment(node) &&
      CHOICE_KEYS.has(node.name.getText().replace(/['"]/g, '')) &&
      !namesACommand(node.parent)
    ) {
      const texts = reader
        .read(node.initializer, { dynamic: false })
        .map(labelOf)
        .filter((text) => usable(text) && !STYLE_CLASSES.test(text));
      if (texts.length > 0) {
        const unit = enclosingUnit(node, sourceFile);
        if (!choices.has(unit)) choices.set(unit, new Set());
        for (const text of texts) choices.get(unit).add(text);
      }
    }
    if (ts.isTemplateExpression(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const raw = node.getText();
      if (/<(button|input|select|textarea|a)\b/.test(raw)) {
        for (const control of htmlControls(raw, resolveMessage)) {
          add(node, control.element, control.labels, false, control.offset);
        }
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return { units, choices, overlays: [...overlays].sort() };
}
