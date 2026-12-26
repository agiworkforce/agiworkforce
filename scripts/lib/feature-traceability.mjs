import fs from 'node:fs';
import path from 'node:path';

import { readArticleFeatures } from '../check-help-feature-map.mjs';

export const DOCUMENTS = 'docs/agent-context/feature-documents.json';
const FEATURE_MAP = 'audit/ledger/feature-surface-map.json';
const LEDGER = 'audit/ledger/ecosystem-capability-ledger.jsonl';
const RECORDS = 'audit/ledger/verification-records.jsonl';
const CATALOG = 'knowledge-base/20-features/catalog.json';
const GRAPH = 'knowledge-base/graph/edges.jsonl';
const ARTICLES = 'apps/web/lib/support/doc-metadata.ts';
const EVENTS = 'packages/contracts/types/src/product-analytics.ts';

// The steps a person writes down for each feature. The rest of the chain is read from
// the ledger, the catalog, the evidence records and the help articles.
export const WRITTEN_STEPS = [
  ['requirements', 'Product requirement'],
  ['architecture', 'Architecture'],
  ['contracts', 'Contract'],
  ['security', 'Security'],
  ['qa', 'QA steps'],
  ['runbooks', 'Runbook'],
];

const jsonLines = (text) =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));

function eventNames(source) {
  const list = source.match(/PRODUCT_ANALYTICS_EVENT_NAMES\s*=\s*\[([^\]]*)\]/);
  if (!list)
    throw new Error(`${EVENTS} no longer declares PRODUCT_ANALYTICS_EVENT_NAMES as a list`);
  return new Set([...list[1].matchAll(/'([^']+)'/g)].map((match) => match[1]));
}

/** What the repository says about each mapped feature, before anything is judged. */
export function readSources(root) {
  const text = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const itemsWithCriterion = new Set(
    jsonLines(text(LEDGER))
      .filter((item) => item.criterion)
      .map((item) => item.id),
  );
  const passed = new Set(
    jsonLines(text(RECORDS))
      .filter((record) => record.outcome === 'pass')
      .map((record) => record.id),
  );
  const edges = { implemented_by: new Set(), tested_by: new Set() };
  for (const edge of jsonLines(text(GRAPH))) edges[edge.rel]?.add(edge.from);
  return {
    features: JSON.parse(text(FEATURE_MAP)).features,
    documents: JSON.parse(text(DOCUMENTS)),
    catalog: JSON.parse(text(CATALOG)).features,
    articles: readArticleFeatures(text(ARTICLES)),
    events: eventNames(text(EVENTS)),
    itemsWithCriterion,
    passed,
    edges,
    exists: (file) => fs.existsSync(path.join(root, file)),
  };
}

/** Every reason the written file cannot be trusted; empty when it can. */
export function documentErrors({ features, documents, events, exists }) {
  const errors = [];
  const known = new Set(features.map((feature) => feature.id));
  for (const id of Object.keys(documents.features)) {
    if (!known.has(id)) errors.push(`${id} is not a feature of ${FEATURE_MAP}`);
  }
  for (const id of known) {
    const entry = documents.features[id];
    if (!entry) {
      errors.push(`${id} has no entry in ${DOCUMENTS}`);
      continue;
    }
    if (!documents.objectives[entry.objective]) errors.push(`${id}: unknown objective`);
    for (const key of [...WRITTEN_STEPS.map(([step]) => step), 'events']) {
      const value = entry[key];
      if (value && !Array.isArray(value)) {
        if (typeof value.notNeeded !== 'string' || value.notNeeded.trim() === '') {
          errors.push(`${id}.${key}: say in notNeeded why the feature needs none`);
        }
        continue;
      }
      if (!Array.isArray(value)) {
        errors.push(`${id}.${key}: missing; use [] for a gap`);
        continue;
      }
      for (const item of value) {
        if (key === 'events' ? !events.has(item) : !exists(item.split('#')[0])) {
          errors.push(`${id}.${key}: ${item} does not exist`);
        }
      }
    }
  }
  return errors;
}

export function traceFeatures(sources) {
  const itemFeatures = new Map();
  for (const feature of sources.catalog) {
    for (const item of feature.requirement_items) itemFeatures.set(item, feature.id);
  }
  return sources.features.map((feature) => {
    const entry = sources.documents.features[feature.id];
    const pages = new Set(
      feature.ledgerItems.map((item) => itemFeatures.get(item)).filter(Boolean),
    );
    const articles = [...(sources.articles ?? [])]
      .filter(([, ids]) => ids.some((id) => pages.has(id)))
      .map(([article]) => article)
      .sort();
    const steps = {};
    for (const [step] of WRITTEN_STEPS) {
      steps[step] = Array.isArray(entry[step]) ? entry[step].length > 0 : null;
    }
    steps.criteria = feature.ledgerItems.some((item) => sources.itemsWithCriterion.has(item));
    steps.code = [...pages].some((id) => sources.edges.implemented_by.has(id));
    steps.tests = [...pages].some((id) => sources.edges.tested_by.has(id));
    steps.evidence = feature.ledgerItems.some((item) => sources.passed.has(item));
    steps.help = articles.length > 0;
    steps.events = Array.isArray(entry.events) ? entry.events.length > 0 : null;
    return { feature, entry, articles, pages: [...pages].sort(), steps };
  });
}

// The order of the chain, from the reason a feature exists to what is learned after release.
const COLUMNS = [
  ['requirements', 'Requirement'],
  ['criteria', 'Criteria'],
  ['architecture', 'Architecture'],
  ['contracts', 'Contract'],
  ['code', 'Code'],
  ['security', 'Security'],
  ['qa', 'QA steps'],
  ['tests', 'Tests'],
  ['evidence', 'Passing run'],
  ['runbooks', 'Runbook'],
  ['help', 'Help article'],
  ['events', 'Analytics'],
];
const word = (value) => (value === null ? 'n/a' : value ? 'yes' : '**no**');

export function renderFeatureTraceability(sources) {
  const errors = documentErrors(sources);
  if (errors.length > 0) throw new Error(`${DOCUMENTS}:\n${errors.join('\n')}`);
  const traced = traceFeatures(sources);
  const objectives = Object.entries(sources.documents.objectives);
  const link = (file) => `\`${file}\``;
  const list = (value) =>
    Array.isArray(value)
      ? value.length > 0
        ? value.map(link).join(', ')
        : '**gap**'
      : `not needed: ${value.notNeeded}`;
  const gaps = COLUMNS.map(([step, title]) => [
    title,
    traced.filter((row) => row.steps[step] === false).map((row) => row.feature.label),
  ]);

  return [
    '<!-- GENERATED FILE, do not edit.',
    `     Source: ${DOCUMENTS} and the ledger, catalog, evidence and help files it is joined with`,
    '     Render: node scripts/generate-doc-matrices.mjs',
    '     Verify: pnpm check:doc-matrices -->',
    '',
    '# Feature traceability matrix',
    '',
    `Each of the ${traced.length} major features, followed from the objective it serves to what is measured`,
    'after release. A cell says whether that link exists, not whether the feature is finished: the',
    'state of each surface is in `docs/product/surface-feature-matrix.md`, open defects are in',
    '`audit/registers/known-flaws.md`, and whether a release may go out is decided by',
    '`scripts/check-audit-progress.mjs`, not here.',
    '',
    '- **Requirement, Architecture, Contract, Security, QA steps, Runbook** and **Analytics** are',
    `  written by hand in \`${DOCUMENTS}\`. n/a means the file says why none is needed.`,
    `- **Criteria** and **Passing run** come from \`${LEDGER}\` and`,
    `  \`${RECORDS}\`. A passing run is one recorded pass for at least one`,
    '  requirement item of the feature, on at least one surface; it may have gone out of date',
    '  (`pnpm evidence:affected`).',
    `- **Code** and **Tests** come from \`${GRAPH}\`, which was read from the code on`,
    '  the date in `knowledge-base/20-features/catalog.json` (`content_read_on`), so a later change is',
    '  not in it.',
    `- **Help article** joins \`${ARTICLES}\` through the feature catalog.`,
    '',
    '## Objectives',
    '',
    '| Objective | What it is | Owner |',
    '| --- | --- | --- |',
    ...objectives.map(([, value]) => `| ${value.label} | ${value.what} | \`${value.owner}\` |`),
    '',
    '## Links per feature',
    '',
    `| Feature | Objective | ${COLUMNS.map(([, title]) => title).join(' | ')} |`,
    `| --- | --- | ${COLUMNS.map(() => '---').join(' | ')} |`,
    ...traced.map(
      ({ feature, entry, steps }) =>
        `| ${feature.label} | ${sources.documents.objectives[entry.objective].label} | ${COLUMNS.map(([step]) => word(steps[step])).join(' | ')} |`,
    ),
    '',
    '## Missing links',
    '',
    '| Link | Features without it | Which |',
    '| --- | --- | --- |',
    ...gaps.map(
      ([title, names]) =>
        `| ${title} | ${names.length} | ${names.length > 0 ? names.join('; ') : 'none'} |`,
    ),
    '',
    '## Where each feature is written down',
    '',
    ...traced.flatMap(({ feature, entry, articles, pages }) => [
      `### ${feature.label}`,
      '',
      `Matrix id \`${feature.id}\`, ${feature.ledgerItems.length} requirement items in ${pages.length} catalog features.`,
      '',
      ...WRITTEN_STEPS.map(([step, title]) => `- ${title}: ${list(entry[step])}`),
      `- Help articles: ${articles.length > 0 ? articles.map(link).join(', ') : '**gap**'}`,
      `- Analytics events: ${list(entry.events)}`,
      '',
    ]),
  ].join('\n');
}
