import ts from 'typescript';

// Every answer here is read from the syntax tree, so a comment, a string or a
// neighbouring object never names a channel or stands in for policy behaviour.

function parse(source) {
  return ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function walk(node, visit) {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function propertyName(name) {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : null;
}

/** The outbound channels the inspection declares, read from its own source. */
export function declaredChannels(source) {
  let channels = null;
  walk(parse(source), (node) => {
    if (channels !== null || !ts.isTypeAliasDeclaration(node)) return;
    if (node.name.text !== 'OutboundChannel') return;
    const members = ts.isUnionTypeNode(node.type) ? node.type.types : [node.type];
    channels = members
      .filter((member) => ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal))
      .map((member) => member.literal.text);
  });
  return channels;
}

function unwrap(node) {
  let current = node;
  while (
    current.parent &&
    (ts.isAwaitExpression(current.parent) ||
      ts.isParenthesizedExpression(current.parent) ||
      ts.isAsExpression(current.parent) ||
      ts.isNonNullExpression(current.parent))
  ) {
    current = current.parent;
  }
  return current;
}

const LOG_METHODS = new Set(['log', 'info', 'warn', 'error', 'debug', 'trace', 'fatal']);
const LOG_OWNERS = /^(?:console|logger|log|pino|winston|telemetry)$/i;
// Methods that run a callback with the answer and hand back a promise nobody
// reads: `.catch(() => {})` swallows a refusal exactly as `void` does.
const DETACHING_METHODS = new Set(['catch', 'then', 'finally']);

function isLoggingCall(call) {
  const callee = call.expression;
  if (ts.isPropertyAccessExpression(callee)) {
    const owner = ts.isIdentifier(callee.expression) ? callee.expression.text : '';
    return LOG_OWNERS.test(owner) || (LOG_METHODS.has(callee.name.text) && /log/i.test(owner));
  }
  return ts.isIdentifier(callee) && /^log[A-Z_]/.test(callee.text);
}

const CONVERTER_OWNERS = new Set(['JSON', 'Number', 'Math', 'Object', 'Array']);
const CONVERTER_FUNCTIONS = new Set(['String', 'Number', 'Boolean', 'BigInt']);

function isConverterCall(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return CONVERTER_FUNCTIONS.has(callee.text);
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    CONVERTER_OWNERS.has(callee.expression.text)
  );
}

function boundNames(name, out = []) {
  if (ts.isIdentifier(name)) out.push(name);
  else {
    for (const element of name.elements) {
      if (ts.isBindingElement(element)) boundNames(element.name, out);
    }
  }
  return out;
}

/**
 * Whether a branch does something about the answer: leaves, assigns, or calls
 * something that is not a logger. `if (blocked) console.warn()` acts on nothing.
 */
function branchActs(statement) {
  let acts = false;
  walk(statement, (node) => {
    if (acts) return;
    if (
      ts.isThrowStatement(node) ||
      ts.isReturnStatement(node) ||
      ts.isBreakStatement(node) ||
      ts.isContinueStatement(node) ||
      (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) ||
      (ts.isCallExpression(node) && !isLoggingCall(node))
    ) {
      acts = true;
    }
  });
  return acts;
}

/**
 * Whether the value of an expression reaches a decision: a branch, a return, a
 * throw, a call that is not a logger, or a name some later code reads in one of
 * those ways. A dropped result, `void`, a logged verdict and a detached
 * `.catch(() => {})` reach none.
 */
function reachesDecision(expression, seen) {
  const outer = unwrap(expression);
  const parent = outer.parent;
  if (!parent) return false;
  if (ts.isExpressionStatement(parent) || ts.isVoidExpression(parent)) return false;
  if (ts.isVariableDeclaration(parent) && parent.initializer === outer) {
    return boundNames(parent.name).some((name) => nameReachesDecision(name, parent, seen));
  }
  if (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    parent.right === outer
  ) {
    return ts.isIdentifier(parent.left)
      ? nameReachesDecision(parent.left, parent, seen)
      : reachesDecision(parent, seen);
  }
  if (
    (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) &&
    parent.expression === outer
  ) {
    if (ts.isPropertyAccessExpression(parent) && DETACHING_METHODS.has(parent.name.text)) {
      // `.then(verdict => { if (verdict.blocked) throw ... })` acts in its callback;
      // `.catch` and `.finally` carry no verdict to act on.
      const chained = parent.parent;
      if (
        parent.name.text === 'then' &&
        ts.isCallExpression(chained) &&
        chained.expression === parent
      ) {
        const [callback] = chained.arguments;
        if (callback && branchActs(callback)) return true;
        return reachesDecision(chained, seen);
      }
      return false;
    }
    return reachesDecision(parent, seen);
  }
  if (ts.isCallExpression(parent) && parent.expression === outer) {
    return reachesDecision(parent, seen);
  }
  if (ts.isCallExpression(parent)) {
    // A converter only reshapes the verdict: what it returns must reach a decision.
    if (isLoggingCall(parent)) return false;
    return isConverterCall(parent) ? reachesDecision(parent, seen) : true;
  }
  if (ts.isNewExpression(parent)) return true;
  if (ts.isTemplateSpan(parent)) return false;
  if (ts.isIfStatement(parent) && parent.expression === outer) {
    return (
      branchActs(parent.thenStatement) ||
      (parent.elseStatement !== undefined && branchActs(parent.elseStatement))
    );
  }
  if (ts.isConditionalExpression(parent) && parent.condition === outer) return true;
  if (
    ts.isShorthandPropertyAssignment(parent) ||
    ts.isPropertyAssignment(parent) ||
    ts.isObjectLiteralExpression(parent) ||
    ts.isArrayLiteralExpression(parent) ||
    ts.isSpreadElement(parent) ||
    ts.isSpreadAssignment(parent) ||
    ts.isConditionalExpression(parent)
  ) {
    return reachesDecision(parent, seen);
  }
  if (ts.isPrefixUnaryExpression(parent) || ts.isTypeOfExpression(parent)) {
    return reachesDecision(parent, seen);
  }
  if (ts.isBinaryExpression(parent)) {
    const kind = parent.operatorToken.kind;
    if (
      kind === ts.SyntaxKind.AmpersandAmpersandToken ||
      kind === ts.SyntaxKind.BarBarToken ||
      kind === ts.SyntaxKind.QuestionQuestionToken
    ) {
      // `verdict.blocked && console.warn()` decides only what the right side does.
      return parent.left === outer ? branchActs(parent.right) : reachesDecision(parent, seen);
    }
    return reachesDecision(parent, seen);
  }
  return true;
}

function nameReachesDecision(nameNode, declaration, seen) {
  if (seen.has(declaration)) return false;
  seen.add(declaration);
  const name = nameNode.text;
  const scope =
    ts.findAncestor(declaration, (node) => ts.isBlock(node) || ts.isSourceFile(node)) ??
    declaration.getSourceFile();
  let decides = false;
  walk(scope, (node) => {
    if (decides || !ts.isIdentifier(node) || node.text !== name || node === nameNode) return;
    if (node.getStart() <= nameNode.getEnd()) return;
    if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) return;
    if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) return;
    if (reachesDecision(node, seen)) decides = true;
  });
  return decides;
}

/**
 * Whether the caller acts on the verdict. A call whose result is dropped,
 * voided, logged or detached from its refusal by `.catch(() => {})`, or bound
 * to a name nothing branches on, inspected the content and then ignored the
 * answer.
 */
export function verdictDecides(call) {
  return reachesDecision(call, new Set());
}

function inspectionCalls(sourceFile) {
  const calls = [];
  walk(sourceFile, (node) => {
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    const name = ts.isIdentifier(callee)
      ? callee.text
      : ts.isPropertyAccessExpression(callee)
        ? callee.name.text
        : null;
    if (name === 'inspectOutboundContent') calls.push(node);
  });
  return calls;
}

/** The channel a call names in its own argument, or null when it is not a literal. */
function callChannel(call) {
  const [input] = call.arguments;
  if (!input || !ts.isObjectLiteralExpression(input)) return null;
  for (const property of input.properties) {
    if (!ts.isPropertyAssignment(property) || propertyName(property.name) !== 'channel') continue;
    const value = property.initializer;
    return ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)
      ? value.text
      : null;
  }
  return null;
}

/** The channels a module actually asks the inspection to run and acts on. */
export function wiredChannels(source) {
  const channels = new Set();
  for (const call of inspectionCalls(parse(source))) {
    const channel = callChannel(call);
    if (channel !== null && verdictDecides(call)) channels.add(channel);
  }
  return channels;
}

/** The channels the registered scanners claim to cover. */
export function scannerChannels(source) {
  const channels = new Set();
  walk(parse(source), (node) => {
    if (!ts.isPropertyAssignment(node) || propertyName(node.name) !== 'channels') return;
    if (!ts.isArrayLiteralExpression(node.initializer)) return;
    for (const element of node.initializer.elements) {
      if (ts.isStringLiteral(element)) channels.add(element.text);
    }
  });
  return channels;
}

function assignsMode(target) {
  return (
    (ts.isIdentifier(target) && target.text === 'mode') ||
    (ts.isPropertyAccessExpression(target) && target.name.text === 'mode')
  );
}

function isBlockMode(node) {
  if (ts.isStringLiteral(node)) return node.text === 'block';
  if (!ts.isObjectLiteralExpression(node)) return false;
  return node.properties.some(
    (property) =>
      ts.isPropertyAssignment(property) &&
      propertyName(property.name) === 'mode' &&
      ts.isStringLiteral(property.initializer) &&
      property.initializer.text === 'block',
  );
}

/**
 * What the inspection's own body does, so the guard can require it: read the
 * workspace policy, fall back to block when that read fails, record the result
 * and name a block in the trail. Null when there is no such function.
 */
export function inspectionBehaviour(source) {
  let body = null;
  walk(parse(source), (node) => {
    if (
      body === null &&
      ts.isFunctionDeclaration(node) &&
      node.name?.text === 'inspectOutboundContent' &&
      node.body
    ) {
      body = node.body;
    }
  });
  if (body === null) return null;
  const behaviour = {
    readsPolicy: false,
    fallsBackToBlock: false,
    recordsAudit: false,
    namesBlock: false,
  };
  walk(body, (node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'resolveMode') {
        behaviour.readsPolicy = true;
      }
      if (ts.isIdentifier(callee) && callee.text === 'recordAuditEvent') {
        behaviour.recordsAudit = true;
      }
    }
    if (ts.isStringLiteral(node) && node.text === 'dlp_content_blocked') {
      behaviour.namesBlock = true;
    }
    if (ts.isCatchClause(node)) {
      walk(node.block, (inner) => {
        if (
          ts.isBinaryExpression(inner) &&
          inner.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          isBlockMode(inner.right) &&
          (ts.isObjectLiteralExpression(inner.right) || assignsMode(inner.left))
        ) {
          behaviour.fallsBackToBlock = true;
        }
      });
    }
  });
  return behaviour;
}
