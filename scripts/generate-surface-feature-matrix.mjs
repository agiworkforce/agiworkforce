#!/usr/bin/env node

// Writes docs/product/surface-feature-matrix.json and .md from the capability
// ledger directory, which is the one capability and verification registry
// (docs/decisions/2026-11-28-founder-decisions.md, D-2026-11-28-22). Nothing
// in the two outputs is hand-edited; scripts/check-surface-feature-matrix.mjs
// fails when either differs from a fresh render.
//
// Inputs, all under audit/ledger/:
//   feature-surface-map.json              what only the matrix knew: the rows,
//                                         which ledger items each row answers
//                                         for, and the code evidence per surface
//   ecosystem-capability-ledger.jsonl     per-item, per-surface criterion status
//   verification-records.jsonl            what was actually run, and its outcome
//
// How each cell is derived, in one place:
//
//   state        From the map's evidence for that feature and surface, never
//                from ledger counts. The ledger answers "does this criterion
//                hold on this surface" and the matrix answers "where is the code
//                and does anything reach it"; the first does not settle the
//                second (an API route serves a feature whose UI criteria are
//                all n/a, and a mobile screen can exist while its criterion is
//                missing). The evidence decides:
//                  reach { via, entry, mount }              -> present
//                  reach { via, entry, mount, missing }     -> partial
//                  reach { ..., switch, offAs }             -> switched_off
//                  reach inside the surface's internalRoots -> internal_only
//                  planned { document, names, why }         -> planned
//                  notApplicable "<why>"                    -> not_applicable
//                  absent "<why>"                           -> absent
//                  settledBy "<what would settle it>"       -> unverified
//                The guard proves every reach pair against the two files, that
//                the switch still reads off, and that a planned cell's document
//                names the work. One state also uses the ledger: an absent cell
//                whose every mapped criterion is n/a on that surface reads
//                not_applicable, because the ledger already holds that judgement.
//                Work on an unmerged branch is never a cell: the tree cannot
//                prove it. The map's branchWork names the dated document.
//   ledger       Counts of the status of the row's ledger items on this
//                surface (done, partial, missing, n/a, unverified). Criteria
//                status, not a maturity: the guard rejects a cell that states
//                one. The guard also fails any cell whose state the ledger
//                contradicts unless the map acknowledges it with a reason.
//   verification The newest verification record whose id is one of the row's
//                ledger items and whose surface is this one, or null. Test
//                records (test:<path>) join a row only through a ledger item;
//                the generator never guesses one.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { loadRecords } from './lib/verification-records.mjs';

export const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export const MAP_PATH = 'audit/ledger/feature-surface-map.json';
export const LEDGER_PATH = 'audit/ledger/ecosystem-capability-ledger.jsonl';
export const MATRIX_PATH = 'docs/product/surface-feature-matrix.json';
export const RENDERED_PATH = 'docs/product/surface-feature-matrix.md';
export const CONCEPT_REGISTRY_PATH = 'packages/contracts/types/src/concept-registry.json';
export const FEATURE_REGISTRY_PATH = 'packages/contracts/types/src/feature-registry.json';
export const GENERATOR_PATH = 'scripts/generate-surface-feature-matrix.mjs';

export const STATE_LABELS = Object.freeze({
  present: 'Present',
  partial: 'Partial',
  switched_off: 'Switched off',
  internal_only: 'Internal only',
  planned: 'Planned',
  not_applicable: 'Not applicable',
  absent: 'Absent',
  unverified: 'Unverified',
});

/** The states that claim code on the surface, and those that say it has none. */
export const CODE_STATES = Object.freeze(['present', 'partial', 'switched_off', 'internal_only']);
export const NO_CODE_STATES = Object.freeze(['planned', 'not_applicable', 'absent']);

export const NOT_IN_REGISTRY = 'not in the feature registry';

export const LEDGER_STATUSES = Object.freeze(['done', 'partial', 'missing', 'n/a', 'unverified']);

export function read(repoRoot, relativePath) {
  try {
    return readFileSync(path.join(repoRoot, relativePath), 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

export function readJson(repoRoot, relativePath) {
  const source = read(repoRoot, relativePath);
  return source === null ? null : JSON.parse(source);
}

export function readSurfaces(repoRoot = REPO_ROOT) {
  return readJson(repoRoot, CONCEPT_REGISTRY_PATH)?.originSurfaces ?? [];
}

export function readFeatureRegistry(repoRoot = REPO_ROOT) {
  return readJson(repoRoot, FEATURE_REGISTRY_PATH)?.features ?? {};
}

export function declaredMaturity(registry, featureId) {
  if (featureId === null || featureId === undefined) return NOT_IN_REGISTRY;
  return registry[featureId]?.maturity ?? NOT_IN_REGISTRY;
}

/** The ledger as a map from item id to item; empty when the file is absent. */
export function readLedger(repoRoot = REPO_ROOT) {
  const source = read(repoRoot, LEDGER_PATH);
  const items = new Map();
  if (source === null) return items;
  for (const line of source.split('\n')) {
    if (line.trim().length === 0) continue;
    const item = JSON.parse(line);
    items.set(item.id, item);
  }
  return items;
}

export function readRecords(repoRoot = REPO_ROOT) {
  return loadRecords(repoRoot).records;
}

/** Whether both files sit under roots the shipped surface never loads. */
function isInternal({ entry, mount }, internalRoots) {
  const inside = (file) => internalRoots.some((root) => String(file).startsWith(root));
  return inside(entry) && inside(mount);
}

/**
 * The cell's state and the evidence fields it owes, from the map's evidence
 * alone. Code nobody ships is internal before it is anything else, and a
 * switch that is off outranks a missing part, because neither reaches a user.
 */
export function deriveCell(evidence, internalRoots = []) {
  if (evidence?.reach !== undefined) {
    const { via, entry, mount, missing, switch: switchFile, offAs } = evidence.reach;
    const cell = { via, entry, mount, ...(missing === undefined ? {} : { missing }) };
    if (isInternal(evidence.reach, internalRoots)) return { state: 'internal_only', ...cell };
    if (switchFile !== undefined || offAs !== undefined) {
      return { state: 'switched_off', ...cell, switch: switchFile, offAs };
    }
    return { state: missing === undefined ? 'present' : 'partial', ...cell };
  }
  if (evidence?.planned !== undefined) {
    const { document, names, why } = evidence.planned;
    return { state: 'planned', document, names, why };
  }
  if (evidence?.notApplicable !== undefined) {
    return { state: 'not_applicable', why: evidence.notApplicable };
  }
  if (evidence?.absent !== undefined) return { state: 'absent', why: evidence.absent };
  if (evidence?.settledBy !== undefined) {
    return { state: 'unverified', settledBy: evidence.settledBy };
  }
  return {};
}

/** An absent cell whose every mapped criterion is n/a does not apply on the surface. */
export function withLedgerJudgement(cell, rollup) {
  const inapplicable = rollup.items > 0 && rollup['n/a'] === rollup.items;
  return cell.state === 'absent' && inapplicable ? { ...cell, state: 'not_applicable' } : cell;
}

/** Status counts of a row's ledger items that have a cell on the surface. */
export function ledgerRollup(itemIds, ledger, surface) {
  const rollup = { items: 0 };
  for (const status of LEDGER_STATUSES) rollup[status] = 0;
  for (const id of itemIds) {
    const status = ledger.get(id)?.cells?.[surface]?.s;
    if (status === undefined) continue;
    rollup.items += 1;
    if (status in rollup) rollup[status] += 1;
  }
  return rollup;
}

/**
 * Where the ledger contradicts a derived state. A code-bearing cell with every
 * mapped criterion missing or n/a has no support in the ledger; a cell that says
 * there is no code, with a mapped criterion done or partial, has a ledger claim
 * against it. An unverified cell is never contradicted, because nothing is claimed.
 */
export function ledgerContradiction(state, rollup) {
  if (rollup.items === 0) return null;
  const supported = rollup.done + rollup.partial;
  if (CODE_STATES.includes(state) && supported + rollup.unverified === 0) {
    return 'ledger-has-no-support';
  }
  if (NO_CODE_STATES.includes(state) && supported > 0) return 'ledger-says-present';
  return null;
}

export function verificationFor(itemIds, records, surface) {
  const ids = new Set(itemIds);
  const matching = records.filter((record) => ids.has(record.id) && record.surface === surface);
  if (matching.length === 0) return null;
  const latest = matching.reduce((best, record) =>
    String(record.tested_on) >= String(best.tested_on) ? record : best,
  );
  return {
    records: matching.length,
    latest: {
      outcome: latest.outcome,
      testedOn: latest.tested_on,
      buildTested: latest.build_tested,
    },
  };
}

export function deriveMatrix({ map, surfaces, ledger, records }) {
  const features = (map.features ?? []).map((feature) => {
    const cells = {};
    for (const surface of surfaces) {
      const evidence = feature.surfaces?.[surface];
      if (evidence === undefined) continue;
      const rollup = ledgerRollup(feature.ledgerItems ?? [], ledger, surface);
      cells[surface] = {
        ...withLedgerJudgement(deriveCell(evidence, map.internalRoots?.[surface]), rollup),
        ledger: rollup,
        verification: verificationFor(feature.ledgerItems ?? [], records, surface),
      };
    }
    return {
      id: feature.id,
      label: feature.label,
      group: feature.group,
      featureId: feature.featureId,
      ledgerItems: feature.ledgerItems ?? [],
      ...(feature.ledgerGap === undefined ? {} : { ledgerGap: feature.ledgerGap }),
      cells,
    };
  });
  return {
    why: map.why,
    reviewedOn: map.reviewedOn,
    branchWork: map.branchWork,
    generatedFrom: [MAP_PATH, LEDGER_PATH, 'audit/ledger/verification-records.jsonl'],
    surfacesFrom: map.surfacesFrom,
    statesFrom: map.statesFrom,
    featureRegistry: map.featureRegistry,
    surfaceNotes: map.surfaceNotes,
    internalRoots: map.internalRoots,
    releaseWorkflows: map.releaseWorkflows,
    groups: map.groups,
    features,
  };
}

/** How many cells each surface has in each state, in the order of STATE_LABELS. */
export function countStates(features, surfaces) {
  const counts = {};
  for (const state of Object.keys(STATE_LABELS)) {
    counts[state] = Object.fromEntries(
      surfaces.map((surface) => [
        surface,
        features.filter((feature) => feature.cells[surface]?.state === state).length,
      ]),
    );
  }
  return counts;
}

function reachSentence(cell) {
  return `\`${cell.entry}\`, reached by \`${cell.mount}\` (${cell.via}).`;
}

/** What a cell says before its ledger and verification lines. */
function evidenceSentence(cell) {
  const missing = cell.missing === undefined ? '' : ` Missing: ${cell.missing}`;
  switch (cell.state) {
    case 'switched_off':
      return `switched off. ${reachSentence(cell)} Off in \`${cell.switch}\`: \`${cell.offAs}\`.${missing}`;
    case 'internal_only':
      return `internal only. ${reachSentence(cell)} The shipped app never loads it.${missing}`;
    case 'planned':
      return `planned. ${cell.why} Named in \`${cell.document}\`.`;
    case 'not_applicable':
      return `not applicable. ${cell.why}`;
    case 'absent':
      return `absent. ${cell.why}`;
    case 'unverified':
      return `unverified. Settled by: ${cell.settledBy}`;
    default:
      return `${cell.state}. ${reachSentence(cell)}${missing}`;
  }
}

function ledgerSentence(ledgerCell) {
  if (ledgerCell === undefined || ledgerCell.items === 0) return 'Ledger: no mapped item.';
  const parts = LEDGER_STATUSES.filter((status) => ledgerCell[status] > 0).map(
    (status) => `${ledgerCell[status]} ${status}`,
  );
  return `Ledger: ${ledgerCell.items} mapped (${parts.join(', ')}).`;
}

function verificationSentence(verification) {
  if (verification === null || verification === undefined) return 'Verified: no record.';
  const { outcome, testedOn, buildTested } = verification.latest;
  return `Verified: ${outcome} on ${testedOn} at ${buildTested.slice(0, 10)}.`;
}

export function renderMatrix(matrix, surfaces, registry) {
  const lines = [
    '# Surface feature matrix',
    '',
    'Status: Current',
    'Owner: Cross-surface parity',
    `Last updated: ${matrix.reviewedOn}`,
    '',
    `Generated by \`${GENERATOR_PATH}\` from \`${MAP_PATH}\`, \`${LEDGER_PATH}\``,
    'and `audit/ledger/verification-records.jsonl`. Edit those, not this file.',
    '',
    '## What this matrix does not say',
    '',
    'Presence in the tree is not availability to a user: a `Present` cell means the code is in this',
    'repository and something reaches it, nothing more.',
    'Whether a surface has been released, to whom, and at what version is not derivable from this',
    'repository at all; the release process records that, and this document never claims it.',
    'A `Present` cell has been located, not exercised: only a verification record says',
    'a feature was run on that surface.',
    '',
    'Every cell is about this tree. Work on a branch that has not merged is in no cell. The branches open',
    `on one named day are listed in [${path.posix.basename(matrix.branchWork ?? '')}](${path.posix.relative(path.posix.dirname(RENDERED_PATH), matrix.branchWork ?? '')}).`,
    'What is merged, deployed and switched on in production is in `docs/architecture/release-architecture.md`.',
    '',
    matrix.why,
    '',
    '## Surfaces',
    '',
  ];

  for (const surface of surfaces) {
    const note = matrix.surfaceNotes[surface];
    const workflow = matrix.releaseWorkflows[surface];
    const shown =
      workflow === null
        ? 'no release workflow for this surface exists in the tree'
        : `a release workflow for this surface exists at \`${workflow}\``;
    lines.push(
      `- **${surface}**: ${note} Release: ${shown}. Whether it has ever run is not in this tree.`,
    );
  }

  lines.push(
    '',
    '## States',
    '',
    '`Present` means an entry point exists and a named file imports, declares or routes to it.',
    '`Partial` means the same, with a named part of the feature missing on that surface.',
    '`Switched off` means the code is there and reached, and a switch that is off by default keeps it',
    'from people. The cell names the file that owns the switch and the line that turns it off.',
    '`Internal only` means the code exists only where the shipped app never loads it: for Desktop, the',
    'retained Tauri code under ' +
      Object.values(matrix.internalRoots ?? {})
        .flat()
        .map((root) => `\`${root}\``)
        .join(' and ') +
      '.',
    '`Planned` means the surface does not have it, and a decision, spec or requirement in this tree names',
    'the work. It is not a promise of a date.',
    '`Not applicable` means the surface has no use for it: the platform cannot do it, or it belongs to',
    'another surface by design. An absent cell whose every ledger criterion is n/a reads this way.',
    '`Absent` means the surface does not have it, and says why.',
    '`Unverified` means the tree does not settle it, and says what would.',
    '',
    "`Declared maturity` is the feature registry's answer for the whole feature, not for one surface.",
    `Most rows read "${NOT_IN_REGISTRY}": the registry holds ${Object.keys(registry).length} features`,
    'and this matrix holds more, so there is no declared maturity to show for the rest.',
    '',
  );

  const counts = countStates(matrix.features, surfaces);
  lines.push(
    '## Cells by state',
    '',
    `| State | ${surfaces.join(' | ')} | All |`,
    `| --- | ${surfaces.map(() => '---').join(' | ')} | --- |`,
    ...Object.entries(counts).map(([state, bySurface]) => {
      const values = surfaces.map((surface) => bySurface[surface]);
      const total = values.reduce((sum, value) => sum + value, 0);
      return `| ${STATE_LABELS[state]} | ${values.join(' | ')} | ${total} |`;
    }),
    '',
  );

  const header = `| Feature | Declared maturity | ${surfaces.join(' | ')} |`;
  const divider = `| --- | --- | ${surfaces.map(() => '---').join(' | ')} |`;

  for (const group of matrix.groups) {
    const rows = matrix.features.filter((feature) => feature.group === group.id);
    if (rows.length === 0) continue;
    lines.push(`## ${group.title}`, '', header, divider);
    for (const feature of rows) {
      const cells = surfaces.map((surface) => STATE_LABELS[feature.cells[surface]?.state] ?? '?');
      const maturity = declaredMaturity(registry, feature.featureId);
      lines.push(`| ${feature.label} | ${maturity} | ${cells.join(' | ')} |`);
    }
    lines.push('');
  }

  const unregistered = matrix.features.filter((feature) => !feature.featureId);
  lines.push(
    '## Features with no declared maturity',
    '',
    `${unregistered.length} of ${matrix.features.length} rows name no feature in`,
    `\`${FEATURE_REGISTRY_PATH}\`, so nothing in the tree declares how finished they are, who owns`,
    'them, or what would take them out of an unfinished state. That is a gap in the registry, not in',
    'this document.',
    '',
    ...unregistered.map((feature) => `- ${feature.label}`),
    '',
    '## Evidence',
    '',
  );

  for (const feature of matrix.features) {
    lines.push(`### ${feature.label}`, '');
    if (feature.ledgerGap !== undefined) lines.push(feature.ledgerGap, '');
    for (const surface of surfaces) {
      const cell = feature.cells[surface] ?? {};
      const tail = `${ledgerSentence(cell.ledger)} ${verificationSentence(cell.verification)}`;
      lines.push(`- **${surface}**: ${evidenceSentence(cell)} ${tail}`);
    }
    lines.push('');
  }

  lines.push(
    '## How cells are derived',
    '',
    'A state is derived from the code evidence the ledger directory holds for that feature and surface,',
    'and the guard proves every entry and mount against the two files, every switch against the file that',
    'owns it, and every planned cell against the document that names it. The ledger line',
    'counts the status of the ledger items the row answers for on that surface: criteria status, not a',
    'maturity, and not a second opinion on where the code is. The guard fails a cell the ledger',
    'contradicts unless the map acknowledges it with a reason. The verification line is the newest',
    'verification record for one of those items on that surface. The id after "at" is the commit that was',
    'tested; history was rewritten on 2026-12-22, so an id recorded before that day is in no clone.',
    '',
  );

  return `${lines.join('\n').trimEnd()}\n`;
}

export function renderMatrixJson(matrix) {
  return `${JSON.stringify(matrix, null, 2)}\n`;
}

/** The two files as they should be on disk, from the ledger directory alone. */
export function generate(repoRoot = REPO_ROOT) {
  const map = readJson(repoRoot, MAP_PATH);
  if (map === null)
    throw new Error(`${MAP_PATH} does not exist; there is nothing to generate from.`);
  const surfaces = readSurfaces(repoRoot);
  const matrix = deriveMatrix({
    map,
    surfaces,
    ledger: readLedger(repoRoot),
    records: readRecords(repoRoot),
  });
  return {
    matrix,
    json: renderMatrixJson(matrix),
    markdown: renderMatrix(matrix, surfaces, readFeatureRegistry(repoRoot)),
  };
}

function main() {
  const { json, markdown } = generate(REPO_ROOT);
  writeFileSync(path.join(REPO_ROOT, MATRIX_PATH), json);
  writeFileSync(path.join(REPO_ROOT, RENDERED_PATH), markdown);
  console.log(`Wrote ${MATRIX_PATH} and ${RENDERED_PATH} from ${MAP_PATH}.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
