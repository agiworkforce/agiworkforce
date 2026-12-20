/**
 * Every place a surface embeds a document it did not write. The existing
 * regression test asks whether a sandbox attribute is dangerous; this asks
 * whether there is one at all, which is the question an `<iframe src={url} />`
 * with no attributes answers wrongly.
 */

import ts from 'typescript';

const OPEN = '<iframe';

/** Whether `node` is a child of a JSX element or fragment, so text may follow it. */
function isJsxChild(node) {
  const parent = node.parent;
  return Boolean(parent) && (ts.isJsxElement(parent) || ts.isJsxFragment(parent))
    ? parent.children.includes(node)
    : false;
}

/** The `>` or `}` that closes a tag or an expression written among JSX children, which JSX text follows. */
function endsBeforeJsxText(token) {
  const parent = token.parent;
  if (!parent) return false;
  if (token.kind === ts.SyntaxKind.GreaterThanToken) {
    if (ts.isJsxOpeningElement(parent) || ts.isJsxOpeningFragment(parent)) return true;
    if (ts.isJsxSelfClosingElement(parent)) return isJsxChild(parent);
    if (ts.isJsxClosingElement(parent) || ts.isJsxClosingFragment(parent)) {
      return isJsxChild(parent.parent);
    }
    return false;
  }
  return token.kind === ts.SyntaxKind.CloseBraceToken && ts.isJsxExpression(parent)
    ? isJsxChild(parent)
    : false;
}

/**
 * The source with every comment blanked out and everything else, offsets and
 * newlines included, left where it was. A frame, a sandbox write or a binding
 * that only a comment spells is not one, and the regexes below read text.
 */
export function withoutComments(source) {
  const parsed = ts.createSourceFile(
    'module.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const ranges = new Set();
  const note = (range) => {
    if (range) for (const { pos, end } of range) ranges.add(`${pos}:${end}`);
  };
  // A comment is leading trivia of the token after it or trailing trivia of the
  // token before it, a closing `}`, `)`, `/>` or the end of the file included,
  // so the walk takes each token, not only the nodes that begin a statement or
  // an expression. JSX text is text: a `//` there is shown to the user, never a
  // comment, so no comment is read from the edges of JSX text.
  const visit = (node) => {
    const children = node.getChildren(parsed);
    if (children.length === 0) {
      if (node.kind === ts.SyntaxKind.JsxText) return;
      note(ts.getLeadingCommentRanges(source, node.pos));
      if (!endsBeforeJsxText(node)) note(ts.getTrailingCommentRanges(source, node.end));
      return;
    }
    for (const child of children) visit(child);
  };
  visit(parsed);
  let masked = source;
  for (const range of ranges) {
    const [pos, end] = range.split(':').map(Number);
    masked =
      masked.slice(0, pos) + masked.slice(pos, end).replace(/[^\n]/g, ' ') + masked.slice(end);
  }
  return masked;
}

let lastModule = { source: null, bindings: null };

/**
 * Each initializer a module gives a name, read from the parse rather than from
 * the text: the declarations a module really makes, in any scope, and none that
 * a comment or a string spells out. Only a `const` is a fixed value. A name that
 * is also a `let`, a `var`, a parameter or part of a destructuring is written
 * somewhere this does not follow, so one such declaration makes it unreadable.
 */
function bindingsOf(source) {
  if (lastModule.source === source) return lastModule.bindings;
  const parsed = ts.createSourceFile(
    'module.tsx',
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const bindings = new Map();
  const add = (name, initializer) => {
    if (!bindings.has(name)) bindings.set(name, []);
    bindings.get(name).push(initializer);
  };
  const addAll = (name) => {
    if (ts.isIdentifier(name)) add(name.text, null);
    else
      for (const element of name.elements)
        if (!ts.isOmittedExpression(element)) addAll(element.name);
  };
  const visit = (node) => {
    if (ts.isVariableDeclaration(node)) {
      const isConst = ts.isIdentifier(node.name) && Boolean(node.parent.flags & ts.NodeFlags.Const);
      if (isConst) add(node.name.text, node.initializer ?? null);
      else addAll(node.name);
    } else if (ts.isParameter(node)) {
      addAll(node.name);
    }
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  lastModule = { source, bindings };
  return bindings;
}

/** Walks the JSX attribute block, respecting strings, braces and comments. */
function attributeBlock(source, start) {
  let depth = 0;
  let quote = null;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (character === '{') depth += 1;
    else if (character === '}') depth -= 1;
    else if (character === '>' && depth <= 0) return source.slice(start, index);
  }
  return null;
}

function lineOf(source, index) {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) if (source[cursor] === '\n') line += 1;
  return line;
}

/** Reads one quoted value or one balanced `{...}` expression starting at `at`. */
function readValue(block, at) {
  const open = block[at];
  if (open === '"' || open === "'") {
    const close = block.indexOf(open, at + 1);
    const end = close === -1 ? block.length : close;
    return { kind: 'string', value: block.slice(at + 1, end), end: end + 1 };
  }
  if (open === '{') {
    let depth = 0;
    let quote = null;
    for (let index = at; index < block.length; index += 1) {
      const character = block[index];
      if (quote) {
        if (character === '\\') index += 1;
        else if (character === quote) quote = null;
        continue;
      }
      if (character === '"' || character === "'" || character === '`') quote = character;
      else if (character === '{') depth += 1;
      else if (character === '}') {
        depth -= 1;
        if (depth === 0) {
          return { kind: 'expression', value: block.slice(at + 1, index).trim(), end: index + 1 };
        }
      }
    }
    return { kind: 'expression', value: block.slice(at + 1).trim(), end: block.length };
  }
  const bare = /^[^\s>]*/.exec(block.slice(at))[0];
  return { kind: 'string', value: bare, end: at + bare.length };
}

/**
 * The attributes of one tag, in order, each with its value as written. A name
 * that only appears inside another attribute's value, such as a title that
 * says `sandboxOrigin`, is not an attribute.
 */
export function frameAttributes(block) {
  const attributes = [];
  let at = 0;
  while (at < block.length) {
    const rest = block.slice(at);
    const space = /^[\s/]+/.exec(rest);
    if (space) {
      at += space[0].length;
      continue;
    }
    if (block[at] === '{') {
      const spread = readValue(block, at);
      attributes.push({ name: null, kind: 'spread', value: spread.value });
      at = spread.end;
      continue;
    }
    const name = /^[^\s=/>{]+/.exec(rest);
    if (!name) {
      at += 1;
      continue;
    }
    at += name[0].length;
    const equals = /^\s*=\s*/.exec(block.slice(at));
    if (!equals) {
      attributes.push({ name: name[0], kind: 'boolean', value: '' });
      continue;
    }
    at += equals[0].length;
    const value = readValue(block, at);
    attributes.push({ name: name[0], kind: value.kind, value: value.value });
    at = value.end;
  }
  return attributes;
}

/**
 * The sandbox text an expression can stand for. Each branch of a conditional
 * counts, so the result is every token any branch grants; a value read from
 * anywhere else is null.
 */
function literalText(expression, source, depth = 0) {
  if (depth > 3) return null;
  const parsed = ts.createSourceFile('value.ts', `(${expression});`, ts.ScriptTarget.Latest, true);
  const statement = parsed.statements[0];
  if (parsed.statements.length !== 1 || !statement || !ts.isExpressionStatement(statement)) {
    return null;
  }
  return readText(statement.expression, source, depth);
}

function readText(node, source, depth) {
  let current = node;
  while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current)) {
    current = current.expression;
  }
  if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
    return current.text;
  }
  if (ts.isConditionalExpression(current)) {
    const whenTrue = readText(current.whenTrue, source, depth);
    const whenFalse = readText(current.whenFalse, source, depth);
    return whenTrue === null || whenFalse === null ? null : `${whenTrue} ${whenFalse}`;
  }
  if (ts.isIdentifier(current) && source && depth < 3) {
    // Every declaration of the name counts, so a same-named binding in another
    // scope widens what the sandbox may grant and never narrows it.
    const initializers = bindingsOf(source).get(current.text);
    if (!initializers || initializers.length === 0) return null;
    const texts = initializers.map((initializer) =>
      initializer ? readText(initializer, source, depth + 1) : null,
    );
    return texts.some((text) => text === null) ? null : texts.join(' ');
  }
  return null;
}

function tokensOf(text) {
  return text.split(/\s+/).filter(Boolean);
}

/**
 * The tokens a frame's sandbox grants. A value that cannot be read statically
 * is `unresolved`, which is not the same as safe: the guard refuses it rather
 * than crediting a declaration it cannot measure.
 */
function sandboxOf(attributes, source) {
  let sandbox = null;
  let spreadAfter = false;
  for (const attribute of attributes) {
    if (attribute.kind === 'spread') {
      if (sandbox) spreadAfter = true;
      continue;
    }
    if (attribute.name !== 'sandbox') continue;
    sandbox = attribute;
    spreadAfter = false;
  }
  if (!sandbox) return { declared: false, tokens: null, unresolved: false };
  if (spreadAfter) return { declared: true, tokens: null, unresolved: true };
  if (sandbox.kind === 'boolean') return { declared: true, tokens: [], unresolved: false };
  if (sandbox.kind === 'string') {
    return { declared: true, tokens: tokensOf(sandbox.value), unresolved: false };
  }
  const text = literalText(sandbox.value, source);
  return text === null
    ? { declared: true, tokens: null, unresolved: true }
    : { declared: true, tokens: tokensOf(text), unresolved: false };
}

/** The identifier a frame's `src` takes its origin from, when the src starts with one. */
function srcOriginOf(attributes) {
  const src = attributes.find((attribute) => attribute.name === 'src');
  if (!src || src.kind !== 'expression') return null;
  const text = src.value.trim();
  const leading =
    /^`\$\{\s*([A-Za-z_$][\w$]*)\s*\}/.exec(text) ?? /^([A-Za-z_$][\w$]*)$/.exec(text);
  return leading ? leading[1] : null;
}

function referenceName(attributes) {
  const ref = attributes.find((attribute) => attribute.name === 'ref');
  if (!ref || ref.kind !== 'expression') return null;
  return /^[A-Za-z_$][\w$]*$/.test(ref.value) ? ref.value : null;
}

/**
 * The first imperative sandbox write in `source`, with the expression it
 * writes read by balancing parentheses so a conditional value stays whole.
 */
function sandboxAssignment(source, reference) {
  const call = /setAttribute\(\s*['"`]sandbox['"`]\s*,/.exec(source);
  const property = new RegExp(
    `${reference ? `\\b${reference}\\w*(?:\\.current)?` : ''}\\.sandbox\\s*=(?!=)\\s*([^;\\n]+)`,
  ).exec(source);
  const first = [call, property].filter(Boolean).sort((a, b) => a.index - b.index)[0];
  if (!first) return null;
  if (first === property) return { index: property.index, value: property[1] };
  let depth = 1;
  let end = call.index + call[0].length;
  for (; end < source.length && depth > 0; end += 1) {
    if (source[end] === '(') depth += 1;
    else if (source[end] === ')') depth -= 1;
  }
  const value = source.slice(call.index + call[0].length, end - 1).replace(/,\s*$/, '');
  return { index: call.index, value };
}

/**
 * A frame whose sandbox is assigned on its ref counts as declared only when the
 * assignment precedes the src: a src set first loads before the sandbox lands.
 */
function assignedSandbox(source, reference) {
  const assignment = sandboxAssignment(source, reference);
  if (!assignment) return null;
  const srcAt = source.search(/\.src\s*=|setAttribute\(\s*['"`]src['"`]/);
  if (srcAt >= 0 && assignment.index > srcAt) return null;
  const text = literalText(assignment.value, source);
  return text === null
    ? { tokens: null, unresolved: true }
    : { tokens: tokensOf(text), unresolved: false };
}

export function findEmbeddedFrames(rawSource) {
  const source = withoutComments(rawSource);
  const frames = [];
  let cursor = source.indexOf(OPEN);
  while (cursor >= 0) {
    const next = source[cursor + OPEN.length];
    // A regex or string that merely names the tag is a detector, not a frame.
    const quoted = cursor > 0 && /["'`/]/.test(source[cursor - 1]);
    if (!quoted && (next === undefined || /[\s/>]/.test(next))) {
      const block = attributeBlock(source, cursor + OPEN.length);
      if (block !== null) {
        const attributes = frameAttributes(block);
        let sandbox = sandboxOf(attributes, source);
        const reference = referenceName(attributes);
        if (!sandbox.declared && reference !== null) {
          const assigned = assignedSandbox(source, reference);
          if (assigned) sandbox = { declared: true, ...assigned };
        }
        frames.push({
          line: lineOf(source, cursor),
          tokens: sandbox.tokens,
          dynamicSandbox: sandbox.unresolved,
          declared: sandbox.declared,
          srcOrigin: srcOriginOf(attributes),
        });
      }
    }
    cursor = source.indexOf(OPEN, cursor + OPEN.length);
  }
  return frames;
}

/** Frames built imperatively, which carry no JSX attributes to read. */
export function findCreatedFrames(rawSource) {
  const source = withoutComments(rawSource);
  const frames = [];
  for (const match of source.matchAll(/createElement\(\s*['"`]iframe['"`]\s*\)/g)) {
    const window = source.slice(match.index, match.index + 600);
    const assignment = sandboxAssignment(window, null);
    const text = assignment ? literalText(assignment.value, source) : null;
    frames.push({
      line: lineOf(source, match.index),
      declared: assignment !== null,
      tokens: text === null ? null : tokensOf(text),
      dynamicSandbox: assignment !== null && text === null,
      srcOrigin: null,
    });
  }
  return frames;
}

/**
 * Scripts and same-origin together let the framed document reach out of its
 * frame, so the pair is only ever safe on an origin that holds nothing.
 */
export function escapesItsSandbox(tokens) {
  if (!tokens) return false;
  return tokens.includes('allow-scripts') && tokens.includes('allow-same-origin');
}
