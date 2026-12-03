// A GitHub Actions expression evaluator, enough for this repository's
// workflows: literals, context paths (`a.b`, `a['b']`, `a.*.b`), `!`, the
// comparison and logical operators with GitHub's loose, case-insensitive
// equality, and the documented functions. Anything else throws
// UnsupportedExpression, which the lane translator turns into an unsupported
// lane instead of a guess.

export class UnsupportedExpression extends Error {}

const TOKEN =
  /\s*(?:(\d+\.\d+(?:e[+-]?\d+)?|0x[0-9a-f]+|\d+(?:e[+-]?\d+)?)|('(?:[^']|'')*')|(&&|\|\||==|!=|<=|>=|[<>!()[\].,*])|([A-Za-z_][A-Za-z0-9_-]*))/iy;

function tokenize(source) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  let index = 0;
  while (index < source.length) {
    if (/^\s*$/.test(source.slice(index))) break;
    TOKEN.lastIndex = index;
    const match = TOKEN.exec(source);
    if (!match)
      throw new UnsupportedExpression(
        `Cannot parse expression near "${source.slice(index, index + 20)}"`,
      );
    index = TOKEN.lastIndex;
    if (match[1] !== undefined) tokens.push({ type: 'number', value: Number(match[1]) });
    else if (match[2] !== undefined)
      tokens.push({ type: 'string', value: match[2].slice(1, -1).replace(/''/g, "'") });
    else if (match[3] !== undefined) tokens.push({ type: 'op', value: match[3] });
    else tokens.push({ type: 'ident', value: match[4] });
  }
  return tokens;
}

function parse(source) {
  const tokens = tokenize(source);
  let position = 0;
  const peek = () => tokens[position];
  const isOp = (value) => peek()?.type === 'op' && peek().value === value;
  const expectOp = (value) => {
    if (!isOp(value)) throw new UnsupportedExpression(`Expected "${value}" in ${source}`);
    position += 1;
  };

  const parseOr = () => {
    let left = parseAnd();
    while (isOp('||')) {
      position += 1;
      left = { kind: 'or', left, right: parseAnd() };
    }
    return left;
  };
  const parseAnd = () => {
    let left = parseEquality();
    while (isOp('&&')) {
      position += 1;
      left = { kind: 'and', left, right: parseEquality() };
    }
    return left;
  };
  const parseEquality = () => {
    let left = parseRelational();
    while (isOp('==') || isOp('!=')) {
      const op = tokens[position++].value;
      left = { kind: 'compare', op, left, right: parseRelational() };
    }
    return left;
  };
  const parseRelational = () => {
    let left = parseUnary();
    while (isOp('<') || isOp('<=') || isOp('>') || isOp('>=')) {
      const op = tokens[position++].value;
      left = { kind: 'compare', op, left, right: parseUnary() };
    }
    return left;
  };
  const parseUnary = () => {
    if (isOp('!')) {
      position += 1;
      return { kind: 'not', operand: parseUnary() };
    }
    return parsePostfix(parsePrimary());
  };
  const parsePrimary = () => {
    const token = tokens[position++];
    if (!token) throw new UnsupportedExpression(`Unexpected end of expression ${source}`);
    if (token.type === 'number' || token.type === 'string')
      return { kind: 'literal', value: token.value };
    if (token.type === 'op' && token.value === '(') {
      const inner = parseOr();
      expectOp(')');
      return inner;
    }
    if (token.type === 'ident') {
      const word = token.value;
      if (word === 'true' || word === 'false') return { kind: 'literal', value: word === 'true' };
      if (word === 'null') return { kind: 'literal', value: null };
      if (isOp('(')) {
        position += 1;
        const args = [];
        if (!isOp(')')) {
          args.push(parseOr());
          while (isOp(',')) {
            position += 1;
            args.push(parseOr());
          }
        }
        expectOp(')');
        return { kind: 'call', name: word, args };
      }
      return { kind: 'context', name: word };
    }
    throw new UnsupportedExpression(`Unexpected token "${token.value}" in ${source}`);
  };
  const parsePostfix = (node) => {
    for (;;) {
      if (isOp('.')) {
        position += 1;
        const next = tokens[position++];
        if (next?.type === 'op' && next.value === '*') node = { kind: 'star', object: node };
        else if (next?.type === 'ident')
          node = { kind: 'member', object: node, key: { kind: 'literal', value: next.value } };
        else throw new UnsupportedExpression(`Bad property access in ${source}`);
      } else if (isOp('[')) {
        position += 1;
        if (isOp('*')) {
          position += 1;
          expectOp(']');
          node = { kind: 'star', object: node };
        } else {
          const key = parseOr();
          expectOp(']');
          node = { kind: 'member', object: node, key };
        }
      } else {
        return node;
      }
    }
  };

  const tree = parseOr();
  if (position !== tokens.length) throw new UnsupportedExpression(`Trailing tokens in ${source}`);
  return tree;
}

export function truthy(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  if (typeof value === 'string') return value !== '';
  return true;
}

function toNumber(value) {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    if (value.trim() === '') return 0;
    const parsed = Number(value.trim());
    return Number.isNaN(parsed) ? Number.NaN : parsed;
  }
  return Number.NaN;
}

function looseCompare(op, left, right) {
  const bothStrings = typeof left === 'string' && typeof right === 'string';
  if (bothStrings) {
    const a = left.toLowerCase();
    const b = right.toLowerCase();
    switch (op) {
      case '==':
        return a === b;
      case '!=':
        return a !== b;
      case '<':
        return a < b;
      case '<=':
        return a <= b;
      case '>':
        return a > b;
      default:
        return a >= b;
    }
  }
  const objectLike = (value) => value !== null && typeof value === 'object';
  if (objectLike(left) || objectLike(right)) {
    const same = left === right;
    if (op === '==') return same;
    if (op === '!=') return !same;
    return false;
  }
  if (left === null && right === null) return op === '==' || op === '<=' || op === '>=';
  const a = toNumber(left);
  const b = toNumber(right);
  switch (op) {
    case '==':
      return a === b;
    case '!=':
      return a !== b;
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    default:
      return a >= b;
  }
}

export function stringify(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  return JSON.stringify(value, null, 2);
}

function formatString(template, args) {
  return template.replace(/\{\{|\}\}|\{(\d+)\}/g, (whole, index) => {
    if (whole === '{{') return '{';
    if (whole === '}}') return '}';
    return stringify(args[Number(index)]);
  });
}

function evaluateNode(node, context) {
  switch (node.kind) {
    case 'literal':
      return node.value;
    case 'context': {
      if (!Object.prototype.hasOwnProperty.call(context.values, node.name)) {
        throw new UnsupportedExpression(`Unknown context "${node.name}"`);
      }
      return context.values[node.name];
    }
    case 'member': {
      const object = evaluateNode(node.object, context);
      const key = evaluateNode(node.key, context);
      if (object?.[STAR]) {
        return withStar(
          object.items.map((item) =>
            item && typeof item === 'object' ? (item[stringify(key)] ?? null) : null,
          ),
        );
      }
      if (object === null || typeof object !== 'object') return null;
      if (Array.isArray(object)) return object[toNumber(key)] ?? null;
      const name = stringify(key);
      if (Object.prototype.hasOwnProperty.call(object, name)) return object[name];
      const folded = Object.keys(object).find(
        (candidate) => candidate.toLowerCase() === name.toLowerCase(),
      );
      return folded === undefined ? null : object[folded];
    }
    case 'star': {
      const object = evaluateNode(node.object, context);
      if (object === null || typeof object !== 'object') return withStar([]);
      return withStar(Array.isArray(object) ? object : Object.values(object));
    }
    case 'not':
      return !truthy(evaluateNode(node.operand, context));
    case 'and': {
      const left = evaluateNode(node.left, context);
      return truthy(left) ? evaluateNode(node.right, context) : left;
    }
    case 'or': {
      const left = evaluateNode(node.left, context);
      return truthy(left) ? left : evaluateNode(node.right, context);
    }
    case 'compare':
      return looseCompare(
        node.op,
        unstar(evaluateNode(node.left, context)),
        unstar(evaluateNode(node.right, context)),
      );
    case 'call':
      return callFunction(node, context);
    default:
      throw new UnsupportedExpression(`Unknown node ${node.kind}`);
  }
}

const STAR = Symbol('star');
function withStar(items) {
  return { [STAR]: true, items };
}
function unstar(value) {
  return value?.[STAR] ? value.items : value;
}

function callFunction(node, context) {
  const name = node.name.toLowerCase();
  const status = context.status ?? 'success';
  if (name === 'success') return status === 'success';
  if (name === 'failure') return status === 'failure';
  if (name === 'always') return true;
  if (name === 'cancelled') return status === 'cancelled';
  const args = node.args.map((arg) => unstar(evaluateNode(arg, context)));
  switch (name) {
    case 'contains': {
      const [haystack, needle] = args;
      if (Array.isArray(haystack)) return haystack.some((item) => looseCompare('==', item, needle));
      return stringify(haystack).toLowerCase().includes(stringify(needle).toLowerCase());
    }
    case 'startswith':
      return stringify(args[0]).toLowerCase().startsWith(stringify(args[1]).toLowerCase());
    case 'endswith':
      return stringify(args[0]).toLowerCase().endsWith(stringify(args[1]).toLowerCase());
    case 'format':
      return formatString(stringify(args[0]), args.slice(1));
    case 'join': {
      const separator = args.length > 1 ? stringify(args[1]) : ',';
      return Array.isArray(args[0]) ? args[0].map(stringify).join(separator) : stringify(args[0]);
    }
    case 'tojson':
      return JSON.stringify(args[0] ?? null, null, 2);
    case 'fromjson':
      try {
        return JSON.parse(stringify(args[0]));
      } catch {
        throw new UnsupportedExpression(
          `fromJSON could not parse ${JSON.stringify(stringify(args[0]).slice(0, 80))}`,
        );
      }
    case 'hashfiles':
      if (typeof context.hashFiles === 'function') return context.hashFiles(args.map(stringify));
      throw new UnsupportedExpression('hashFiles() needs the workspace');
    default:
      throw new UnsupportedExpression(`Unsupported function ${node.name}()`);
  }
}

const STATUS_FUNCTION = /\b(success|failure|always|cancelled)\s*\(/i;

/** Evaluate one bare expression (no `${{ }}`). */
export function evaluate(source, context) {
  return unstar(evaluateNode(parse(source), context));
}

/** Names of the contexts an expression reads, for static classification. */
export function contextsRead(source) {
  const found = new Set();
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.kind === 'context') found.add(node.name);
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') walk(value);
    }
  };
  walk(parse(source));
  return found;
}

/**
 * Evaluate a step or job `if:`. A condition without a status function is
 * implicitly `success() && (...)`, as on GitHub.
 */
export function evaluateCondition(raw, context) {
  if (raw === undefined || raw === null || raw === '')
    return context.status === undefined || context.status === 'success';
  if (typeof raw === 'boolean') return raw && (context.status ?? 'success') === 'success';
  let source = String(raw).trim();
  const wrapped = source.match(/^\$\{\{([\s\S]*)\}\}$/);
  if (wrapped && !wrapped[1].includes('${{')) source = wrapped[1].trim();
  else if (source.includes('${{')) source = interpolate(source, context);
  const value = truthy(evaluate(source, context));
  if (STATUS_FUNCTION.test(source)) return value;
  return (context.status ?? 'success') === 'success' && value;
}

/** Replace every `${{ expr }}` in a string. */
export function interpolate(text, context) {
  if (typeof text !== 'string' || !text.includes('${{')) return text;
  let output = '';
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf('${{', index);
    if (start === -1) {
      output += text.slice(index);
      break;
    }
    output += text.slice(index, start);
    const end = findClose(text, start + 3);
    if (end === -1)
      throw new UnsupportedExpression(`Unclosed \${{ in ${text.slice(start, start + 40)}`);
    output += stringify(evaluate(text.slice(start + 3, end).trim(), context));
    index = end + 2;
  }
  return output;
}

function findClose(text, from) {
  let quoted = false;
  for (let index = from; index < text.length - 1; index += 1) {
    const char = text[index];
    if (char === "'") quoted = !quoted;
    else if (!quoted && char === '}' && text[index + 1] === '}') return index;
  }
  return -1;
}

/** Every `${{ expr }}` body in a string, for static scans. */
export function expressionsIn(text) {
  if (typeof text !== 'string') return [];
  const found = [];
  let index = 0;
  for (;;) {
    const start = text.indexOf('${{', index);
    if (start === -1) return found;
    const end = findClose(text, start + 3);
    if (end === -1) return found;
    found.push(text.slice(start + 3, end).trim());
    index = end + 2;
  }
}
