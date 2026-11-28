#!/usr/bin/env node

// Where each feature's code is, per surface. The capability ledger directory
// is the one registry (D-2026-11-28-22): audit/ledger/feature-surface-map.json
// holds the rows and the code evidence, and scripts/generate-surface-feature-matrix.mjs
// derives docs/product/surface-feature-matrix.json and .md from it, the ledger
// and the verification records. This guard fails when either committed file
// differs from a fresh render, and proves the code evidence itself: a cell that
// claims a feature is present names two files, the entry point and the file
// that mounts or routes to it, and the guard checks that relationship
// literally, so "present" cannot be claimed from a file that nothing reaches.
// It also fails any cell whose state the ledger contradicts, unless the map
// acknowledges the disagreement with a reason, so none is silent.
//
// A cell says nothing about whether a user can get the feature. Maturity is a
// property of the feature, read from the feature registry once per row, and a
// cell that carries a maturity word fails: a surface column is not the place
// to declare how finished something is, and release state is not in this tree
// at all.

import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  CONCEPT_REGISTRY_PATH,
  FEATURE_REGISTRY_PATH,
  LEDGER_PATH,
  MAP_PATH,
  MATRIX_PATH,
  RENDERED_PATH,
  REPO_ROOT,
  STATE_LABELS,
  declaredMaturity,
  deriveCell,
  deriveMatrix,
  generate,
  ledgerContradiction,
  read,
  readFeatureRegistry,
  readJson,
  readLedger,
  readRecords,
  readSurfaces,
  renderMatrix,
} from './generate-surface-feature-matrix.mjs';

export {
  CONCEPT_REGISTRY_PATH,
  FEATURE_REGISTRY_PATH,
  MAP_PATH,
  MATRIX_PATH,
  RENDERED_PATH,
  REPO_ROOT,
  STATE_LABELS,
  declaredMaturity,
  readSurfaces,
  renderMatrix,
};

export const MODEL_CATALOG_PATH = 'packages/contracts/types/src/model-catalog.ts';

/** What a cell may say about code, and what each owes beside the state. */
export const CELL_STATES = Object.freeze({
  present: ['entry', 'mount', 'via'],
  partial: ['entry', 'mount', 'via', 'missing'],
  absent: ['why'],
  unverified: ['settledBy'],
});

/** How a mount may reach an entry, each checkable against the two files. */
export const MOUNT_RELATIONS = Object.freeze(['import', 'module', 'route']);

function isFile(repoRoot, relativePath) {
  const absolute = path.join(repoRoot, relativePath);
  return existsSync(absolute) && statSync(absolute).isFile();
}

/** The maturity vocabulary as the catalogue declares it, never a copy of it. */
export function readMaturities(repoRoot = REPO_ROOT) {
  const source = read(repoRoot, MODEL_CATALOG_PATH);
  if (source === null) return [];
  const block = /export const FEATURE_MATURITIES = \[([\s\S]*?)\] as const;/.exec(source);
  if (block === null) return [];
  return [...block[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
}

/** Every module specifier the file names, import or dynamic import alike. */
function importSpecifiers(source) {
  return [...source.matchAll(/from\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]/g)].map(
    (match) => match[1] ?? match[2],
  );
}

/**
 * Whether the mount reaches the entry, by the relation the cell claims. Each
 * one is decided from the two files, never from a naming convention.
 */
export function mountReachesEntry({ repoRoot, entry, mount, via }) {
  const source = read(repoRoot, mount);
  if (source === null) return false;

  if (via === 'module') {
    const base = path.basename(entry).replace(/\.rs$/, '');
    const declared = new RegExp(`^\\s*(?:pub\\s+)?mod\\s+${base}\\s*;`, 'm').test(source);
    return declared && path.dirname(mount) === path.dirname(entry);
  }

  if (via === 'route') {
    // A route mount renders everything beneath it, so containment is the
    // relationship, and the mount has to be a layout rather than any ancestor.
    const isLayout = /(^|\/)_?layout\.tsx$/.test(mount);
    const within = `${entry}/`.startsWith(`${path.dirname(mount)}/`);
    // Two filesystem conventions, each of which mounts by containment: an app
    // router page or route handler, and an expo screen, which is any module in
    // the screen tree that is not itself a layout.
    const isAppRouterRoute =
      entry.startsWith(`apps/web/app/`) && /(^|\/)(page|route)\.tsx?$/.test(entry);
    const isExpoScreen =
      entry.startsWith(`apps/mobile/app/`) &&
      /\.tsx$/.test(entry) &&
      !/(^|\/)_layout\.tsx$/.test(entry);
    return isLayout && within && (isAppRouterRoute || isExpoScreen);
  }

  const stem = entry.replace(/\.[tj]sx?$/, '');
  for (const specifier of importSpecifiers(source)) {
    if (specifier.startsWith('.')) {
      const resolved = path.posix.normalize(path.posix.join(path.dirname(mount), specifier));
      if (resolved === stem || resolved === `${stem}/index` || resolved === entry) return true;
      continue;
    }
    const tail = specifier.replace(/^@\//, '').replace(/^@[^/]+\//, '');
    if (tail.length > 0 && (stem.endsWith(`/${tail}`) || stem.endsWith(`/${tail}/index`))) {
      return true;
    }
  }
  return false;
}

/** The only keys a surface's evidence may hold; the state is derived from which one it is. */
export const EVIDENCE_KEYS = Object.freeze(['reach', 'absent', 'settledBy']);

export function collectViolations(repoRoot = REPO_ROOT) {
  const violations = [];
  const fail = (message) => violations.push(message);

  const map = readJson(repoRoot, MAP_PATH);
  if (map === null) {
    fail(`${MAP_PATH} does not exist, so nothing records where each feature's code is.`);
    return violations;
  }

  const surfaces = readSurfaces(repoRoot);
  if (surfaces.length === 0) {
    fail(`${CONCEPT_REGISTRY_PATH} lists no originSurfaces; the matrix has no columns to check.`);
    return violations;
  }

  const maturities = readMaturities(repoRoot);
  if (maturities.length === 0) {
    fail(`${MODEL_CATALOG_PATH} no longer declares FEATURE_MATURITIES; nothing bounds the words.`);
    return violations;
  }

  const ledger = readLedger(repoRoot);
  if (ledger.size === 0) {
    fail(`${LEDGER_PATH} is missing or empty, so no row has a ledger to answer to.`);
    return violations;
  }

  for (const surface of surfaces) {
    if (typeof map.surfaceNotes?.[surface] !== 'string') {
      fail(`${MAP_PATH}: surface "${surface}" has no note saying what it is.`);
    }
    if (!Object.prototype.hasOwnProperty.call(map.releaseWorkflows ?? {}, surface)) {
      fail(
        `${MAP_PATH}: surface "${surface}" says nothing about a release workflow. Name the file ` +
          'in the tree, or null when none exists. Never whether it has run.',
      );
      continue;
    }
    const workflow = map.releaseWorkflows[surface];
    if (workflow !== null && !isFile(repoRoot, workflow)) {
      fail(
        `${MAP_PATH}: surface "${surface}" names release workflow "${workflow}", which is gone.`,
      );
    }
  }
  for (const surface of Object.keys(map.surfaceNotes ?? {})) {
    if (!surfaces.includes(surface)) {
      fail(`${MAP_PATH}: notes a surface "${surface}" that ${CONCEPT_REGISTRY_PATH} does not.`);
    }
  }

  const groupIds = new Set((map.groups ?? []).map((group) => group.id));
  const seenFeatureIds = new Set();
  const claimedRegistryIds = new Set();

  for (const feature of map.features ?? []) {
    const where = `${MAP_PATH}: feature "${feature.id}"`;
    if (seenFeatureIds.has(feature.id)) fail(`${where} appears twice.`);
    seenFeatureIds.add(feature.id);

    if (typeof feature.label !== 'string' || feature.label.trim().length === 0) {
      fail(`${where} has no label for a reader.`);
    }
    if (!groupIds.has(feature.group)) {
      fail(`${where} is in group "${feature.group}", which the matrix does not declare.`);
    }
    if (feature.featureId !== null && feature.featureId !== undefined) {
      claimedRegistryIds.add(feature.featureId);
    }
    if (feature.maturity !== undefined) {
      fail(
        `${where} declares a maturity of its own. Maturity comes from ${FEATURE_REGISTRY_PATH}, ` +
          'so a second copy here would answer differently the day the registry changed.',
      );
    }

    const items = feature.ledgerItems;
    if (!Array.isArray(items) || items.length === 0) {
      fail(`${where} names no ledger item, so nothing in ${LEDGER_PATH} answers for it.`);
    } else {
      if (new Set(items).size !== items.length) fail(`${where} names a ledger item twice.`);
      for (const id of items) {
        if (!ledger.has(id))
          fail(`${where} names ledger item "${id}", which ${LEDGER_PATH} lacks.`);
      }
    }

    const evidence = feature.surfaces ?? {};
    for (const surface of Object.keys(evidence)) {
      if (!surfaces.includes(surface)) {
        fail(`${where} has evidence for "${surface}", which is not a surface.`);
      }
    }

    for (const surface of surfaces) {
      const at = `${where} on ${surface}`;
      const entry = evidence[surface];
      if (entry === undefined) {
        fail(`${at}: no evidence. Every surface answers for every feature, even to say absent.`);
        continue;
      }

      const keys = Object.keys(entry);
      if (maturities.includes(entry.state)) {
        fail(
          `${at}: states "${entry.state}", a maturity word. A surface column says where the code is, ` +
            'not how finished it is, and it can never say whether a user can reach it.',
        );
        continue;
      }
      if (keys.length !== 1 || !EVIDENCE_KEYS.includes(keys[0])) {
        fail(
          `${at}: evidence holds ${JSON.stringify(keys)}; it holds exactly one of ` +
            `${EVIDENCE_KEYS.join(', ')}, and the state is derived from which one.`,
        );
        continue;
      }

      const cell = deriveCell(entry);
      const owed = CELL_STATES[cell.state];
      for (const field of owed) {
        if (typeof cell[field] !== 'string' || cell[field].trim().length === 0) {
          fail(`${at}: state "${cell.state}" carries no ${field}.`);
        }
      }
      if (owed.includes('entry') === false) continue;
      if (typeof cell.entry !== 'string' || typeof cell.mount !== 'string') continue;

      if (!isFile(repoRoot, cell.entry)) {
        fail(
          `${at}: entry "${cell.entry}" is not a file in the tree. A directory is not an entry ` +
            'point, and a path that is gone was never evidence.',
        );
        continue;
      }
      if (!isFile(repoRoot, cell.mount)) {
        fail(`${at}: mount "${cell.mount}" is not a file in the tree.`);
        continue;
      }
      if (cell.mount === cell.entry) {
        fail(`${at}: names the same file as entry and mount, which reaches nothing.`);
        continue;
      }
      if (!MOUNT_RELATIONS.includes(cell.via)) {
        fail(`${at}: via "${cell.via}" is not one of ${MOUNT_RELATIONS.join(', ')}.`);
        continue;
      }
      if (
        !mountReachesEntry({
          repoRoot,
          entry: cell.entry,
          mount: cell.mount,
          via: cell.via,
        })
      ) {
        fail(
          `${at}: "${cell.mount}" does not ${cell.via} "${cell.entry}". The cell claims the code is ` +
            'reachable on this surface and the two files do not show it.',
        );
      }
    }
  }

  const registry = readFeatureRegistry(repoRoot);
  for (const [id, definition] of Object.entries(registry)) {
    if (!claimedRegistryIds.has(id)) {
      fail(
        `${MAP_PATH}: the feature registry has "${id}" (${definition.label}) and no row names ` +
          'it. A feature nobody placed on a surface is a feature nobody can ship.',
      );
    }
  }
  for (const claimed of claimedRegistryIds) {
    if (registry[claimed] === undefined) {
      fail(`${MAP_PATH}: a row names registry feature "${claimed}", which does not exist.`);
    }
  }

  const derived = deriveMatrix({
    map,
    surfaces,
    ledger,
    records: readRecords(repoRoot),
  });
  for (const feature of derived.features) {
    const acknowledged =
      map.features.find((row) => row.id === feature.id)?.ledgerDisagreements ?? {};
    for (const surface of Object.keys(acknowledged)) {
      if (!surfaces.includes(surface)) {
        fail(`${MAP_PATH}: feature "${feature.id}" acknowledges a disagreement on "${surface}".`);
      }
    }
    for (const surface of surfaces) {
      const cell = feature.cells[surface];
      if (cell === undefined) continue;
      const kind = ledgerContradiction(cell.state, cell.ledger);
      const entry = acknowledged[surface];
      const at = `${MAP_PATH}: feature "${feature.id}" on ${surface}`;
      if (kind !== null && entry === undefined) {
        fail(
          `${at}: the cell reads ${cell.state} and the ledger contradicts it (${kind}). Resolve ` +
            'the cell from the code, or acknowledge it under ledgerDisagreements with a reason.',
        );
      } else if (entry !== undefined && entry.kind !== kind) {
        fail(
          `${at}: acknowledges a "${entry.kind}" disagreement and the ledger now gives ` +
            `${kind ?? 'none'}. Remove or update the acknowledgement.`,
        );
      } else if (
        entry !== undefined &&
        (typeof entry.reason !== 'string' || entry.reason.trim().length === 0)
      ) {
        fail(`${at}: acknowledges a disagreement without saying why.`);
      }
    }
  }

  const fresh = generate(repoRoot);
  for (const [file, expected] of [
    [MATRIX_PATH, fresh.json],
    [RENDERED_PATH, fresh.markdown],
  ]) {
    const committed = read(repoRoot, file);
    if (committed === null) {
      fail(`${file} does not exist. Run scripts/generate-surface-feature-matrix.mjs.`);
    } else if (committed !== expected) {
      fail(
        `${file} differs from a fresh render of ${MAP_PATH}, ${LEDGER_PATH} and the verification ` +
          'records. Run scripts/generate-surface-feature-matrix.mjs and commit the result.',
      );
    }
  }

  return violations;
}

function main() {
  const violations = collectViolations();
  if (violations.length > 0) {
    console.error('Surface feature matrix violations:');
    for (const violation of violations) console.error(`  - ${violation}`);
    console.error(`\n${violations.length} violation(s).`);
    process.exit(1);
  }
  console.log(
    'Surface feature matrix: generated from the ledger, and every present cell names a file that reaches its entry point.',
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
