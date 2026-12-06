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

function referencedAfter(name, declaration) {
  const scope =
    ts.findAncestor(declaration, (node) => ts.isBlock(node) || ts.isSourceFile(node)) ??
    declaration.getSourceFile();
  let found = false;
  walk(scope, (node) => {
    if (found || !ts.isIdentifier(node) || node.text !== name) return;
    if (node.getStart() <= declaration.name.getEnd()) return;
    if (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) return;
    found = true;
  });
  return found;
}

/**
 * Whether the caller keeps the verdict: a call whose result is dropped, or bound
 * to a name nothing reads, inspected the content and then ignored the answer.
 */
function verdictIsKept(call) {
  const outer = unwrap(call);
  const parent = outer.parent;
  if (!parent || ts.isExpressionStatement(parent)) return false;
  if (ts.isVariableDeclaration(parent) && parent.initializer === outer) {
    if (ts.isIdentifier(parent.name)) return referencedAfter(parent.name.text, parent);
    return true;
  }
  return true;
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
    if (channel !== null && verdictIsKept(call)) channels.add(channel);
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
