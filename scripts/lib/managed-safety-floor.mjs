/**
 * The platform's own safety floor for managed generation, read out of the
 * code that implements it rather than out of a description of it.
 *
 * Three questions, each answered from a source of truth that does not mention
 * moderation, so a control that is deleted shows up as a missing answer and
 * not as a shorter list of subjects:
 *
 *   1. The policy vocabulary: the categories the classifier declares and the
 *      rules that carry them. A category with no rule is a policy area the
 *      product claims and does not enforce.
 *   2. Admission: the functions that create a managed generation job. Every
 *      module that reaches one has to classify the prompt first.
 *   3. Delivery: the modules that stamp AI-generated provenance onto a stored
 *      media asset. Every one of them has to screen the bytes it stores.
 */

import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { callsNamed, gateCoverage, parseSource } from './eval-safety-floor.mjs';

export const CLASSIFIER_FILE = 'apps/web/lib/moderation/text-classifier.ts';
export const MODERATION_INDEX_FILE = 'apps/web/lib/moderation/index.ts';
export const BASELINE_FILE = 'scripts/config/managed-safety-floor-baseline.json';

export const API_ROOT = 'apps/web/app/api';
export const SERVICES_ROOT = 'apps/web/lib/services';

/** Creating one of these is how a prompt becomes a provider request. */
export const JOB_CREATORS = ['createImageGenerationJob', 'createVideoGenerationJob'];

export const PROMPT_GATE = 'moderateManagedPrompt';
export const OUTPUT_GATE = 'moderateGeneratedMedia';

/** The stamp that says a stored asset came out of a model. */
export const PROVENANCE_STAMP = 'buildAiGeneratedProvenance';

/** Writing one of these is how bytes enter the library. */
export const ASSET_WRITES = [
  'insertMediaAsset',
  'insertMediaAssetsAtomically',
  'upsertVideoMediaAsset',
];

export function read(repoRoot, relativePath) {
  try {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

function isScannable(name) {
  return /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name);
}

export function walk(repoRoot, relativeRoot) {
  const absolute = path.join(repoRoot, relativeRoot);
  if (!fs.existsSync(absolute)) return [];
  const found = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const next = path.posix.join(relativeRoot, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      found.push(...walk(repoRoot, next));
      continue;
    }
    if (isScannable(entry.name)) found.push(next);
  }
  return found;
}

function literalText(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : null;
}

/** The categories the union type declares, read from its literal members. */
export function declaredCategories(classifier) {
  const sourceFile = parseSource(classifier, CLASSIFIER_FILE);
  const alias = sourceFile.statements.find(
    (statement) =>
      ts.isTypeAliasDeclaration(statement) && statement.name.text === 'ModerationCategory',
  );
  if (alias === undefined) return null;
  const members = ts.isUnionTypeNode(alias.type) ? alias.type.types : [alias.type];
  const categories = [];
  for (const member of members) {
    if (!ts.isLiteralTypeNode(member) || !ts.isStringLiteral(member.literal)) return null;
    categories.push(member.literal.text);
  }
  return categories.sort();
}

function propertyText(object, name) {
  for (const property of object.properties) {
    if (!ts.isPropertyAssignment(property)) continue;
    const key = ts.isIdentifier(property.name) || ts.isStringLiteral(property.name);
    if (key && property.name.text === name) return literalText(property.initializer);
  }
  return null;
}

/**
 * The rules the classifier runs: the object elements of the RULES array, each
 * with a literal id and category. A rule left in a comment is not an element.
 */
export function ruleCategories(classifier) {
  const sourceFile = parseSource(classifier, CLASSIFIER_FILE);
  let table = null;
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === 'RULES') {
        table = declaration.initializer ?? null;
      }
    }
  }
  while (table && (ts.isAsExpression(table) || ts.isSatisfiesExpression?.(table))) {
    table = table.expression;
  }
  if (table === null || !ts.isArrayLiteralExpression(table)) return null;
  const rules = [];
  for (const element of table.elements) {
    if (!ts.isObjectLiteralExpression(element)) continue;
    const id = propertyText(element, 'id');
    const category = propertyText(element, 'category');
    if (id !== null && category !== null) rules.push({ id, category });
  }
  return rules.length > 0 ? rules : null;
}

export function auditVocabulary({ declared, rules }) {
  const problems = [];
  if (declared === null) {
    problems.push(`${CLASSIFIER_FILE} no longer declares ModerationCategory in a readable shape`);
    return problems;
  }
  if (rules === null) {
    problems.push(`${CLASSIFIER_FILE} no longer carries a readable rule table`);
    return problems;
  }
  const carried = new Set(rules.map((rule) => rule.category));
  for (const category of declared) {
    if (!carried.has(category)) {
      problems.push(
        `the classifier declares the category ${category} and no rule carries it, so that policy area is claimed and not enforced`,
      );
    }
  }
  for (const rule of rules) {
    if (!declared.includes(rule.category)) {
      problems.push(`rule ${rule.id} carries the category ${rule.category}, which is not declared`);
    }
  }
  return problems;
}

function callTo(names) {
  const wanted = new Set(names);
  return (node) =>
    ts.isCallExpression(node) &&
    (ts.isIdentifier(node.expression)
      ? wanted.has(node.expression.text)
      : ts.isPropertyAccessExpression(node.expression) && wanted.has(node.expression.name.text));
}

/**
 * Modules that turn a request into a managed generation. Selected by the job
 * creators they call, which know nothing about moderation. A module is gated
 * before dispatch when every job creation runs after a prompt classification
 * whose refusal leaves first; see gateCoverage in eval-safety-floor.mjs.
 */
export function admissionSubjects(repoRoot) {
  const subjects = [];
  for (const file of walk(repoRoot, API_ROOT)) {
    const source = read(repoRoot, file);
    if (source === null) continue;
    if (!JOB_CREATORS.some((creator) => source.includes(creator))) continue;
    const sourceFile = parseSource(source, file);
    const creators = JOB_CREATORS.filter((creator) => callsNamed(sourceFile, creator).length > 0);
    if (creators.length === 0) continue;
    const { sites } = gateCoverage(sourceFile, {
      gates: [PROMPT_GATE],
      refusal: 'verdict',
      isWrite: callTo(JOB_CREATORS),
    });
    subjects.push({
      file,
      creators: creators.sort(),
      gated: callsNamed(sourceFile, PROMPT_GATE).length > 0,
      gatedBeforeDispatch: sites.length > 0 && sites.every((site) => site.covered),
      open: sites.filter((site) => !site.covered).map((site) => `${site.unit}:${site.line}`),
    });
  }
  return subjects.sort((left, right) => left.file.localeCompare(right.file));
}

/**
 * Modules that store bytes as an AI-generated asset. Selected by the
 * provenance stamp and the asset write, which also know nothing about
 * moderation. Screened means every asset write runs after an output screen
 * whose refusal leaves first.
 */
export function deliverySubjects(repoRoot) {
  const subjects = [];
  for (const root of [API_ROOT, SERVICES_ROOT]) {
    for (const file of walk(repoRoot, root)) {
      const source = read(repoRoot, file);
      if (source === null || !source.includes(PROVENANCE_STAMP)) continue;
      const sourceFile = parseSource(source, file);
      if (callsNamed(sourceFile, PROVENANCE_STAMP).length === 0) continue;
      const writes = ASSET_WRITES.filter((write) => callsNamed(sourceFile, write).length > 0);
      if (writes.length === 0) continue;
      const { sites } = gateCoverage(sourceFile, {
        gates: [OUTPUT_GATE],
        asyncGates: [OUTPUT_GATE],
        refusal: 'verdict',
        isWrite: callTo(ASSET_WRITES),
      });
      subjects.push({
        file,
        writes: writes.sort(),
        screened: sites.every((site) => site.covered),
        open: sites.filter((site) => !site.covered).map((site) => `${site.unit}:${site.line}`),
      });
    }
  }
  return subjects.sort((left, right) => left.file.localeCompare(right.file));
}

export function auditBaseline(open, baseline) {
  const recorded = new Map(Object.entries(baseline?.unscreened ?? {}));
  return {
    missingReason: [...recorded.entries()]
      .filter(([, entry]) => !entry?.reason || !entry?.fixIn)
      .map(([key]) => key)
      .sort(),
    grown: open.filter((key) => !recorded.has(key)).sort(),
    fixed: [...recorded.keys()].filter((key) => !open.includes(key)).sort(),
  };
}

export function audit(repoRoot, baseline) {
  const classifier = read(repoRoot, CLASSIFIER_FILE);
  const problems = [];
  if (classifier === null) {
    return {
      problems: [`${CLASSIFIER_FILE} is missing`],
      admission: [],
      delivery: [],
      baseline: null,
    };
  }
  problems.push(
    ...auditVocabulary({
      declared: declaredCategories(classifier),
      rules: ruleCategories(classifier),
    }),
  );

  const admission = admissionSubjects(repoRoot);
  if (admission.length === 0) {
    problems.push(
      `no module under ${API_ROOT} creates a managed generation job; the creators moved and this check is measuring nothing`,
    );
  }
  for (const subject of admission) {
    if (!subject.gated) {
      problems.push(
        `${subject.file} calls ${subject.creators.join(' and ')} without classifying the prompt through ${PROMPT_GATE}`,
      );
      continue;
    }
    if (!subject.gatedBeforeDispatch) {
      problems.push(
        `${subject.file} creates a job at ${subject.open.join(', ')} that no prompt classification refuses first, so a refused prompt can be charged for and dispatched`,
      );
    }
  }

  const delivery = deliverySubjects(repoRoot);
  if (delivery.length === 0) {
    problems.push(
      'no module stores an asset stamped with AI-generated provenance; the stamp moved and this check is measuring nothing',
    );
  }
  const open = delivery.filter((subject) => !subject.screened).map((subject) => subject.file);
  const compared = auditBaseline(open, baseline);
  for (const key of compared.missingReason) {
    problems.push(`the baseline entry for ${key} needs a reason and the file that fixes it`);
  }
  for (const key of compared.grown) {
    problems.push(
      `${key} stores generated media without screening the bytes through ${OUTPUT_GATE}` +
        ` first (${delivery.find((subject) => subject.file === key)?.open.join(', ')})`,
    );
  }

  return { problems, admission, delivery, baseline: compared };
}
