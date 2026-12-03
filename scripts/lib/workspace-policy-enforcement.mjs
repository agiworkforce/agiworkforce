import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const CONTRACT_FILE = 'packages/contracts/types/src/enterprise/workspace-controls.ts';
export const BASELINE_FILE = 'scripts/config/workspace-policy-enforcement-baseline.json';

const SCAN_ROOTS = ['apps/web/app/api', 'apps/web/lib'];
const SKIP_DIRS = new Set(['node_modules', '.next', '.turbo', '__tests__', '__mocks__']);

// Declaring, validating, storing and rendering a control are not enforcing it.
const NOT_ENFORCEMENT = [
  'apps/web/app/api/settings/organization/policy/',
  'apps/web/lib/services/organization-policy-service.ts',
  'apps/web/lib/services/organization-policy-gate.ts',
  'apps/web/features/',
  'apps/web/shared/',
];

function listStringLiterals(source, constantName) {
  const start = source.indexOf(`export const ${constantName} = `);
  if (start < 0) return [];
  const end = source.indexOf('] as const', start);
  if (end < 0) return [];
  return [...source.slice(start, end).matchAll(/'([a-zA-Z_][a-zA-Z0-9_]*)'/g)].map((m) => m[1]);
}

function interfaceFields(source, interfaceName) {
  const start = source.indexOf(`export interface ${interfaceName} {`);
  if (start < 0) return [];
  const end = source.indexOf('\n}', start);
  if (end < 0) return [];
  return [...source.slice(start, end).matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9]*)[?]?:/gm)].map(
    (m) => m[1],
  );
}

export function declaredPolicyKeys(contractSource) {
  const features = listStringLiterals(contractSource, 'WORKSPACE_FEATURES');
  const codeControls = listStringLiterals(contractSource, 'WORKSPACE_CODE_CONTROL_KEYS');
  const controls = interfaceFields(contractSource, 'WorkspaceControls').filter(
    (field) => field !== 'featureAccess',
  );
  return [
    ...features.map((key) => ({ key, kind: 'feature' })),
    ...controls.map((key) => ({ key, kind: 'control' })),
    ...codeControls.map((key) => ({ key, kind: 'code' })),
  ];
}

export function isEnforcementFile(relPath) {
  if (/\.(test|spec)\.tsx?$/.test(relPath)) return false;
  if (relPath === CONTRACT_FILE) return false;
  return !NOT_ENFORCEMENT.some((prefix) => relPath.startsWith(prefix));
}

// A top-level argument of the call opening at `open`, by position, or null.
function callArgument(source, open, index) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) {
        args.push(source.slice(start, i));
        break;
      }
      depth--;
    } else if (ch === ',' && depth === 0) {
      args.push(source.slice(start, i));
      start = i + 1;
    }
  }
  return args[index] ?? null;
}

// The four shapes the server has for refusing on a workspace feature. A fifth
// mechanism reads as unenforced here until it is added, which is the safe way round.
export function featuresEnforcedIn(source) {
  const found = new Set();
  for (const match of source.matchAll(/evaluateManagedComputeAccess\(/g)) {
    const feature = callArgument(source, match.index + match[0].length - 1, 5);
    for (const literal of feature?.matchAll(/'([a-z_]+)'/g) ?? []) found.add(literal[1]);
  }
  for (const match of source.matchAll(
    /buildWorkspaceFeatureGateResponse\(\s*[^,]+,\s*[^,]+,\s*'([a-z_]+)'/g,
  )) {
    found.add(match[1]);
  }
  for (const match of source.matchAll(/features\.push\('([a-z_]+)'\)/g)) found.add(match[1]);
  for (const match of source.matchAll(/featureAccess(?:\.([a-zA-Z_]+)|\['([a-z_]+)'\])/g)) {
    found.add(match[1] ?? match[2]);
  }
  return found;
}

// A Code control is never compared by hand at a call site: the shared decision
// function maps an act to it, and a route invokes that act. Enforcement is that
// whole chain, so the guard walks it rather than looking for the key's name.
export function codeActsByControl(contractSource) {
  const start = contractSource.indexOf('export function evaluateWorkspaceCodeAct');
  if (start < 0) return new Map();
  const body = contractSource.slice(start);
  const byControl = new Map();
  const add = (control, act) => {
    const entry = byControl.get(control) ?? new Set();
    entry.add(act);
    byControl.set(control, entry);
  };

  const toggles = contractSource.indexOf('const CODE_ACT_TOGGLES');
  if (toggles >= 0) {
    const table = contractSource.slice(toggles, contractSource.indexOf('});', toggles));
    for (const row of table.matchAll(/([a-z_]+): '([a-zA-Z]+)',/g)) add(row[2], row[1]);
  }

  let act = null;
  for (const line of body.split('\n')) {
    const caseMatch = /case '([a-z_]+)':/.exec(line);
    if (caseMatch) act = caseMatch[1];
    if (!act) continue;
    for (const key of line.matchAll(/(?:codeControlOff\('|control: ')([a-zA-Z]+)'/g))
      add(key[1], act);
  }
  return byControl;
}

export function invokedCodeActs(source) {
  return new Set([...source.matchAll(/act: '([a-z_]+)'/g)].map((m) => m[1]));
}

export function identifiersIn(source) {
  return new Set([...source.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g)].map((m) => m[1]));
}

export function controlPredicateReads(source) {
  const program = ts.createSourceFile(CONTRACT_FILE, source, ts.ScriptTarget.Latest, true);
  const predicates = new Map();
  for (const node of program.statements) {
    if (
      !ts.isFunctionDeclaration(node) ||
      !node.name ||
      !node.body ||
      node.type?.kind !== ts.SyntaxKind.BooleanKeyword ||
      !node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue;
    const keys = new Set();
    const calls = new Set();
    const visit = (child) => {
      if (
        ts.isPropertyAccessExpression(child) &&
        ts.isIdentifier(child.expression) &&
        child.expression.text === 'controls'
      )
        keys.add(child.name.text);
      if (ts.isCallExpression(child) && ts.isIdentifier(child.expression))
        calls.add(child.expression.text);
      ts.forEachChild(child, visit);
    };
    visit(node.body);
    predicates.set(node.name.text, { keys, calls });
  }
  return predicates;
}

export function invokedControlPredicateKeys(source, predicates) {
  const keys = new Set();
  if (![...predicates.keys()].some((name) => source.includes(name))) return keys;
  const program = ts.createSourceFile('consumer.ts', source, ts.ScriptTarget.Latest, true);
  const bindings = new Map();
  for (const node of program.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      !ts.isStringLiteral(node.moduleSpecifier) ||
      node.moduleSpecifier.text !== '@agiworkforce/types' ||
      node.importClause?.isTypeOnly
    )
      continue;
    const imports = node.importClause?.namedBindings;
    if (!imports || !ts.isNamedImports(imports)) continue;
    for (const item of imports.elements) {
      const original = item.propertyName?.text ?? item.name.text;
      if (!item.isTypeOnly && predicates.has(original)) bindings.set(item.name.text, original);
    }
  }
  const discardShadowed = (node) => {
    if (
      [
        ts.SyntaxKind.VariableDeclaration,
        ts.SyntaxKind.Parameter,
        ts.SyntaxKind.FunctionDeclaration,
        ts.SyntaxKind.ClassDeclaration,
        ts.SyntaxKind.BindingElement,
      ].includes(node.kind) &&
      node.name &&
      ts.isIdentifier(node.name)
    )
      bindings.delete(node.name.text);
    ts.forEachChild(node, discardShadowed);
  };
  discardShadowed(program);
  const collect = (name, seen = new Set()) => {
    if (seen.has(name)) return;
    seen.add(name);
    const predicate = predicates.get(name);
    if (!predicate) return;
    for (const key of predicate.keys) keys.add(key);
    for (const callee of predicate.calls) collect(callee, seen);
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = bindings.get(node.expression.text);
      if (name) collect(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(program);
  return keys;
}

export function walk(scanRoot, dir) {
  const abs = path.join(scanRoot, dir);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  const step = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        step(path.join(current, entry.name));
        continue;
      }
      if (!/\.tsx?$/.test(entry.name)) continue;
      out.push(path.relative(scanRoot, path.join(current, entry.name)));
    }
  };
  step(abs);
  return out;
}

export function findUnenforcedKeys(scanRoot) {
  const contractPath = path.join(scanRoot, CONTRACT_FILE);
  if (!fs.existsSync(contractPath)) {
    return { error: `${CONTRACT_FILE} is missing, so no policy key can be enumerated.` };
  }
  const contractSource = fs.readFileSync(contractPath, 'utf8');
  const keys = declaredPolicyKeys(contractSource);
  if (keys.length === 0) {
    return { error: `${CONTRACT_FILE} declared no policy keys, which cannot be right.` };
  }

  const enforcedFeatures = new Set();
  const enforcedIdentifiers = new Set();
  const invokedActs = new Set();
  const actsByControl = codeActsByControl(contractSource);
  const predicates = controlPredicateReads(contractSource);
  for (const root of SCAN_ROOTS) {
    for (const full of walk(scanRoot, root)) {
      if (!isEnforcementFile(full)) continue;
      const source = fs.readFileSync(path.join(scanRoot, full), 'utf8');
      for (const feature of featuresEnforcedIn(source)) enforcedFeatures.add(feature);
      for (const identifier of identifiersIn(source)) enforcedIdentifiers.add(identifier);
      for (const key of invokedControlPredicateKeys(source, predicates))
        enforcedIdentifiers.add(key);
      for (const act of invokedCodeActs(source)) invokedActs.add(act);
    }
  }

  const enforced = ({ key, kind }) => {
    if (kind === 'feature') return enforcedFeatures.has(key);
    if (kind !== 'code') return enforcedIdentifiers.has(key);
    const acts = actsByControl.get(key);
    // A control the decision function maps to no act is not an act at all, such
    // as a retention window: it is enforced where a decision reads it by name.
    if (!acts || acts.size === 0) return enforcedIdentifiers.has(key);
    return [...acts].some((act) => invokedActs.has(act));
  };

  const unenforced = keys.filter((key) => !enforced(key)).map(({ key, kind }) => `${kind}:${key}`);

  return { keys, unenforced };
}

export const EFFECTIVE_ROUTE_FILE =
  'apps/web/app/api/settings/organization/policy/effective/route.ts';

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function topLevelEntries(block) {
  const entries = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < block.length; index += 1) {
    const char = block[index];
    if (char === '(' || char === '{' || char === '[') depth += 1;
    else if (char === ')' || char === '}' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      entries.push(block.slice(start, index));
      start = index + 1;
    }
  }
  entries.push(block.slice(start));
  return entries.map((entry) => entry.trim()).filter(Boolean);
}

function hasTopLevelWidening(expression) {
  let depth = 0;
  for (let index = 0; index < expression.length; index += 1) {
    const char = expression[index];
    if (char === '(' || char === '{' || char === '[') depth += 1;
    else if (char === ')' || char === '}' || char === ']') depth -= 1;
    else if (depth === 0 && (char === '?' || (char === '|' && expression[index + 1] === '|'))) {
      return true;
    }
  }
  return false;
}

// The spread form serves the effective answer only when every key it overrides
// is the effective value of that same key joined with `&&`: a published answer
// may be narrower than the effective policy and never looser.
function servesEffectiveCodeNarrowedOnly(source) {
  const spread = /code:\s*\{\s*\.\.\.effective\.code\b\s*/.exec(source);
  if (!spread) return false;
  const afterSpread = source.slice(spread.index + spread[0].length);
  let depth = 1;
  let end = -1;
  for (let index = 0; index < afterSpread.length; index += 1) {
    const char = afterSpread[index];
    if (char === '{' || char === '(' || char === '[') depth += 1;
    else if (char === '}' || char === ')' || char === ']') {
      depth -= 1;
      if (depth === 0) {
        end = index;
        break;
      }
    }
  }
  if (end < 0) return false;
  const overrides = topLevelEntries(afterSpread.slice(0, end).replace(/^\s*,/, ''));
  return overrides.every((entry) => {
    const parsed = /^(\w+)\s*:\s*([\s\S]+)$/.exec(entry);
    if (!parsed) return false;
    const [, key, value] = parsed;
    if (!new RegExp(`^effective\\.code\\.${key}\\s*&&`).test(value)) return false;
    return !hasTopLevelWidening(value);
  });
}

// A control with no server surface to refuse on is only honoured if the server
// tells the client about it, so the exemption is paid for by the published answer.
export function servedFamilies(effectiveRouteSource) {
  const source = stripComments(effectiveRouteSource);
  const families = new Set();
  // memberVisibleControls drops only the server-enforced inference block.
  if (/controls:\s*(?:memberVisibleControls\(\s*)?effective\.controls/.test(source)) {
    families.add('feature');
    families.add('control');
  }
  if (
    /code:\s*effective\.code\s*(?=[,}])/.test(source) ||
    servesEffectiveCodeNarrowedOnly(source)
  ) {
    families.add('code');
  }
  return families;
}

export function compareToBaseline(unenforced, baseline, served) {
  const open = new Map(Object.entries(baseline.unenforced ?? {}));
  const exempt = new Map(Object.entries(baseline.servedToClients ?? {}));

  const missingReason = [
    ...[...open.entries()]
      .filter(([, entry]) => !entry?.reason || !entry?.enforceIn)
      .map(([key]) => key),
    ...[...exempt.entries()]
      .filter(([, entry]) => !entry?.reason || !entry?.servedBy)
      .map(([key]) => key),
  ];

  const unserved = [...exempt.entries()]
    .filter(([key, entry]) => {
      if (entry?.servedBy !== EFFECTIVE_ROUTE_FILE) return true;
      return !served.has(key.split(':')[0]);
    })
    .map(([key]) => key);

  const grown = unenforced.filter((key) => !open.has(key) && !exempt.has(key));
  const fixed = [...open.keys()].filter((key) => !unenforced.includes(key));
  return { grown, fixed, missingReason, unserved };
}
