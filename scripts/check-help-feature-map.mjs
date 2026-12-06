#!/usr/bin/env node
// A help article cannot describe a feature the feature catalog does not know,
// and every Free launch feature has at least one article that explains it.
// The mapping is the `featureIds` of each article in SUPPORT_DOC_METADATA; the
// catalog is knowledge-base/20-features/catalog.json. scripts/check-support-claims.mjs
// proves the sentences of an article, this proves which features it is about.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const CONTENT_DIR = 'apps/web/content/support';
export const METADATA = 'apps/web/lib/support/doc-metadata.ts';
export const CATALOG = 'knowledge-base/20-features/catalog.json';

// The catalog marks no feature as Free launch scope, so the scope is named here
// from docs/product/commercial.md "Free On Each Surface" (account, Auto and the
// picker, chat, web search and uploads, projects, memory and personalization,
// past-chat reference, skills, sync, usage as Upgrade only, Local and own-key
// routes, the CLI including `agi usage`, VS Code, Chrome side-panel chat and the
// on-device model). Each id must exist in the catalog. Desktop AGI Code on a Local
// model or an own key has no catalog id of its own, so it is not listed here; that
// is unknown, not absent.
export const FREE_LAUNCH_FEATURES = Object.freeze([
  'F003-01', // Sign in to your account
  'F003-02', // Create an account and confirm your email
  'F003-08', // Terms acceptance and age check
  'F004-01', // New chat and past chats
  'F014-01', // Pick files from the device
  'F015-04', // Auto and default for new chats
  'F015-11', // Local and own-key routes
  'F023-01', // Create and set up a project
  'F039-01', // Turn Memory on or off
  'F053-03', // Using a skill in chat
  'F057-01', // Web search and page reading
  'F064-05', // Side chat beside the page (Chrome)
  'F071-09', // Local models and device storage (mobile)
  'F072-10', // Sign-in, settings, folders and environment (CLI)
  'F073-01', // Chat in the sidebar and in an editor tab (VS Code)
  'F078-04', // Plan allowance shown to the user (Free sees only Upgrade; `agi usage`)
  'F079-01', // Auto picks the model
  'F082-09', // Limit warnings and blocked state
  'F085-02', // Custom instructions and reply style (Personalization)
  'F085-05', // Past-chat reference
  'F090-10', // Sync between devices
]);

// A Free launch feature no article explains yet, with why. A feature leaves the
// set in the change that documents it; the ceiling keeps the set from growing
// without that being a visible edit here.
export const UNDOCUMENTED_FREE_CEILING = 1;
export const UNDOCUMENTED_FREE_FEATURES = Object.freeze({
  'F085-02':
    'no article explains personalization (custom instructions and reply style); custom-instructions.md covers the CLI and VS Code instruction files only',
});

// An article that explains no catalog feature, so it names none. Each entry says
// why; an article that names ids may not be listed, and the list may not name a
// missing article.
export const ARTICLES_WITHOUT_FEATURES = Object.freeze({
  glossary: 'defines terms; it describes no catalog feature',
  'crisis-resources':
    'safety contacts and the stance on self-harm; F071-12 (mobile) is the only catalog row that mentions the sensitive-content switch, and it is app lock and privacy controls, not these contacts',
});

const FEATURE_ID = /^F\d{3}-\d{2}$/;

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Splits `text` at commas outside brackets, braces, parentheses and quotes. */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = null;
    } else if (char === "'" || char === '"' || char === '`') {
      quote = char;
    } else if (char === '(' || char === '[' || char === '{') {
      depth += 1;
    } else if (char === ')' || char === ']' || char === '}') {
      depth -= 1;
    } else if (char === ',' && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

const unreadable = (text) => `${text.replace(/\s+/g, ' ').slice(0, 60)} (not a plain list)`;

/**
 * The feature ids one `metadata(...)` call names. Anything the guard cannot read
 * as a literal is returned verbatim, so the id-shape check fails it: an options
 * argument that is not an object literal, a `featureIds` that is not a literal
 * array (a constant, a `.concat`), a spread after the list that may override it,
 * and a spread with no list beside it.
 */
function featureIdsOfCall(call) {
  const args = splitTopLevel(call);
  if (args.length <= 4) return [];
  if (args.length > 5) return [unreadable(args.slice(5).join(', '))];
  const options = args[4];
  if (!options.startsWith('{') || !options.endsWith('}')) return [unreadable(options)];
  const props = splitTopLevel(options.slice(1, -1));
  const listAt = props.findIndex((prop) => /^featureIds\b/.test(prop));
  const spreads = props.filter((prop) => prop.startsWith('...'));
  if (listAt < 0) return spreads.map(unreadable);
  const list = props[listAt].match(/^featureIds\s*:\s*\[([^\]]*)\]$/);
  if (!list) return [unreadable(props[listAt])];
  const problems = props.slice(listAt + 1).filter((prop) => prop.startsWith('...'));
  const ids = splitTopLevel(list[1]).map((item) => item.match(/^'([^']*)'$/)?.[1] ?? item);
  return [...ids, ...problems.map(unreadable)];
}

/**
 * The document ids `SUPPORT_DOC_METADATA` registers, with the feature ids each names.
 * Comments are ignored. An item the guard cannot read as a single-quoted literal is
 * kept verbatim so the id-shape check fails it (see featureIdsOfCall).
 */
export function readArticleFeatures(source) {
  const start = source.indexOf('SUPPORT_DOC_METADATA');
  if (start < 0) return null;
  const open = source.indexOf('({', start);
  if (open < 0) return null;
  const end = source.indexOf('\n});', open);
  if (end < 0) return null;
  const body = stripComments(source.slice(open, end));
  const map = new Map();
  for (const match of body.matchAll(/^ {2}'?([a-z0-9][a-z0-9-]*)'?:\s*metadata\(/gm)) {
    let depth = 1;
    let index = match.index + match[0].length;
    while (depth > 0 && index < body.length) {
      const char = body[index++];
      if (char === '(') depth += 1;
      else if (char === ')') depth -= 1;
    }
    map.set(match[1], featureIdsOfCall(body.slice(match.index + match[0].length, index - 1)));
  }
  return map;
}

export function runHelpFeatureMapCheck(
  root = repoRoot,
  {
    free = FREE_LAUNCH_FEATURES,
    owed = UNDOCUMENTED_FREE_FEATURES,
    owedCeiling = UNDOCUMENTED_FREE_CEILING,
  } = {},
) {
  const failures = [];
  const metadataPath = path.join(root, METADATA);
  const catalogPath = path.join(root, CATALOG);
  const contentDir = path.join(root, CONTENT_DIR);

  if (!fs.existsSync(metadataPath)) return [`${METADATA} does not exist`];
  if (!fs.existsSync(catalogPath)) return [`${CATALOG} does not exist`];
  if (!fs.existsSync(contentDir)) return [`${CONTENT_DIR} does not exist`];

  const mapped = readArticleFeatures(fs.readFileSync(metadataPath, 'utf8'));
  if (mapped === null) return [`${METADATA}: SUPPORT_DOC_METADATA could not be read`];

  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  if (!Array.isArray(catalog.features)) return [`${CATALOG}: "features" is not a list`];
  const known = new Set(catalog.features.map((feature) => feature.id));
  // A feature exists if some surface has it built or partial. A row that is n/a on
  // every surface is a component row and may be named; anything else (missing
  // everywhere, no `implementation`, or states the catalog does not use) is absent.
  const absent = new Set(
    catalog.features
      .filter((feature) => {
        const states =
          feature.implementation && typeof feature.implementation === 'object'
            ? Object.values(feature.implementation)
            : [];
        if (states.some((state) => state === 'built' || state === 'partial')) return false;
        return !(states.length > 0 && states.every((state) => state === 'n/a'));
      })
      .map((feature) => feature.id),
  );

  const entries = fs.readdirSync(contentDir, { withFileTypes: true });
  // The corpus builder reads this directory flat, so a nested article would be
  // neither published nor checked.
  for (const entry of entries) {
    if (entry.isDirectory()) {
      failures.push(`${CONTENT_DIR}/${entry.name}: articles live directly in ${CONTENT_DIR}`);
    }
  }
  const articles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name.slice(0, -3))
    .sort();

  for (const docId of articles) {
    const ids = mapped.get(docId);
    if (ids === undefined) {
      failures.push(`${CONTENT_DIR}/${docId}.md: not registered in ${METADATA}`);
    } else if (ids.length === 0 && !Object.hasOwn(ARTICLES_WITHOUT_FEATURES, docId)) {
      failures.push(
        `${METADATA}: "${docId}" names no featureIds; map it to the catalog features it describes`,
      );
    }
  }
  for (const docId of mapped.keys()) {
    if (!articles.includes(docId)) {
      failures.push(`${METADATA}: "${docId}" has no article in ${CONTENT_DIR}`);
    }
  }

  for (const docId of Object.keys(ARTICLES_WITHOUT_FEATURES)) {
    if (!articles.includes(docId)) {
      failures.push(`ARTICLES_WITHOUT_FEATURES names "${docId}", which has no article`);
    } else if ((mapped.get(docId) ?? []).length > 0) {
      failures.push(`"${docId}" names featureIds; remove it from ARTICLES_WITHOUT_FEATURES`);
    }
  }

  const documented = new Set();
  for (const [docId, ids] of mapped) {
    const seen = new Set();
    for (const id of ids) {
      if (!FEATURE_ID.test(id)) {
        failures.push(`${METADATA}: "${docId}" names "${id}", which is not a feature id`);
      } else if (!known.has(id)) {
        failures.push(
          `${METADATA}: "${docId}" names ${id}, which ${CATALOG} does not know (retired or mistyped)`,
        );
      }
      if (known.has(id) && absent.has(id)) {
        failures.push(
          `${METADATA}: "${docId}" names ${id}, which ${CATALOG} records as built or partial on no surface`,
        );
      }
      if (seen.has(id)) failures.push(`${METADATA}: "${docId}" names ${id} twice`);
      seen.add(id);
      documented.add(id);
    }
  }

  for (const id of free) {
    if (!known.has(id)) {
      failures.push(`FREE_LAUNCH_FEATURES names ${id}, which ${CATALOG} does not know`);
      continue;
    }
    const isOwed = Object.hasOwn(owed, id);
    if (!documented.has(id) && !isOwed) {
      failures.push(`Free launch feature ${id} has no help article; map one to it in ${METADATA}`);
    }
    if (documented.has(id) && isOwed) {
      failures.push(`${id} is documented now; remove it from UNDOCUMENTED_FREE_FEATURES`);
    }
  }
  for (const id of Object.keys(owed)) {
    if (!free.includes(id)) {
      failures.push(`UNDOCUMENTED_FREE_FEATURES names ${id}, which is not a Free launch feature`);
    }
  }
  if (Object.keys(owed).length > owedCeiling) {
    failures.push(
      `UNDOCUMENTED_FREE_FEATURES holds ${Object.keys(owed).length} features, over its ceiling of ${owedCeiling}; document one instead of adding another`,
    );
  }

  return failures;
}

function main() {
  const flag = process.argv.indexOf('--root');
  const root = flag >= 0 ? path.resolve(process.argv[flag + 1]) : repoRoot;
  const failures = runHelpFeatureMapCheck(root);
  if (failures.length > 0) {
    console.error('Help articles and the feature catalog disagree:\n');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(`\n${failures.length} problem(s).`);
    process.exit(1);
  }
  const owed = Object.keys(UNDOCUMENTED_FREE_FEATURES).length;
  console.log(
    `check-help-feature-map: every help article maps to known catalog features; ${FREE_LAUNCH_FEATURES.length - owed} of ${FREE_LAUNCH_FEATURES.length} Free launch features documented, ${owed} owed.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
