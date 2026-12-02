#!/usr/bin/env node
// Purpose: render knowledge-base/index.json and index.md from the pages; --check fails on drift.
// Cost: static
// Reads: every knowledge-base/**/*.md git lists (tracked or untracked, not ignored), except
// data/, tools/ and lists-to-read/, and knowledge-base/data/authored.json for the content date.
//
// This replaces the index step of knowledge-base/tools/04_build_indexes.py with output that
// depends only on the pages, so a byte check can hold it. Two differences are deliberate:
// front-matter values are unquoted the way YAML reads them (the Python step kept the quotes, so
// 11 pages were indexed as "'REF-...'" and an exact id lookup missed them), and the index does not
// list itself, because its own word count would change with every render.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import {
  KNOWLEDGE_BASE_AUTHORED,
  KNOWLEDGE_BASE_DIR,
  KNOWLEDGE_BASE_INDEX_JSON,
  KNOWLEDGE_BASE_INDEX_MD,
} from './lib/repo-paths.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GENERATED_BY =
  'Generated from the knowledge-base pages by scripts/generate-knowledge-base-index.mjs ' +
  '(pnpm generate:knowledge-base-index); pnpm check:knowledge-base-index compares the bytes.';
const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;
// The characters Python's str.split() treats as whitespace, so word counts match the pages'
// own build.
const WHITESPACE =
  /[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/;
const LISTED_LIMIT = 120;

function slugify(text, limit) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, limit)
    .replace(/^-+|-+$/g, '');
}

function oneLine(text) {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function countWords(text) {
  return text.split(WHITESPACE).filter((word) => word.length > 0).length;
}

/** A YAML plain, single-quoted or double-quoted scalar, read the way YAML reads it. */
export function unquote(raw) {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
    }
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}

export function parsePage(relative, source) {
  const text = source.replace(/\r\n?/g, '\n');
  const match = FRONT_MATTER.exec(text);
  const meta = {};
  if (match !== null) {
    for (const line of match[1].split('\n')) {
      const separator = line.indexOf(': ');
      const key = (separator === -1 ? line : line.slice(0, separator)).trim();
      meta[key] = separator === -1 ? '' : unquote(line.slice(separator + 2));
    }
  }
  const heading = /^# (.+)$/m.exec(text);
  return {
    id: meta.id || `DOC-${slugify(relative, 90)}`,
    type: 'type' in meta ? meta.type : 'page',
    title: oneLine(meta.title || (heading === null ? relative : heading[1])),
    path: relative,
    words: countWords(text),
    has_metadata: match !== null,
    last_reviewed: meta.last_reviewed ?? '',
    revision: meta.revision ?? '',
  };
}

/** Folder by folder, the way the pages' own build ordered them (a/x.md before a-b/x.md). */
function byPathParts(left, right) {
  const a = left.split('/');
  const b = right.split('/');
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return a.length - b.length;
}

export function listPages(root) {
  const result = spawnSync(
    'git',
    ['ls-files', '-co', '--exclude-standard', '-z', '--', KNOWLEDGE_BASE_DIR],
    { cwd: root, encoding: 'utf8', maxBuffer: GIT_MAX_BUFFER },
  );
  if (result.status !== 0) {
    throw new Error(
      `git ls-files failed: ${(result.stderr || result.error?.message || `exit ${result.status}`).trim()}`,
    );
  }
  const prefix = `${KNOWLEDGE_BASE_DIR}/`;
  const ownOutput = KNOWLEDGE_BASE_INDEX_MD.slice(prefix.length);
  return [...new Set(result.stdout.split('\0'))]
    .filter((file) => file.startsWith(prefix) && file.endsWith('.md'))
    .map((file) => file.slice(prefix.length))
    .filter(
      (relative) =>
        relative !== ownOutput &&
        !relative.startsWith('data/') &&
        !relative.startsWith('tools/') &&
        !relative.includes('/lists-to-read/'),
    )
    .filter((relative) => {
      try {
        return fs.lstatSync(path.join(root, prefix, relative)).isFile();
      } catch {
        return false;
      }
    })
    .sort(byPathParts);
}

function readAuthored(root) {
  const file = path.join(root, KNOWLEDGE_BASE_AUTHORED);
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function renderIndex(root = REPO_ROOT) {
  const documents = listPages(root).map((relative) =>
    parsePage(
      relative,
      fs.readFileSync(path.join(root, KNOWLEDGE_BASE_DIR, relative)).toString('utf8'),
    ),
  );
  const authored = readAuthored(root);

  const json = {
    $generated: GENERATED_BY,
    ...(authored.date ? { content_read_on: authored.date } : {}),
    ...(authored.revision ? { content_read_at_commit: authored.revision } : {}),
    documents,
  };

  const frontMatter = ['---', 'id: INDEX', 'type: index', 'title: Index of every page'];
  if (authored.date) frontMatter.push(`last_reviewed: ${authored.date}`);
  if (authored.revision) frontMatter.push(`revision: ${authored.revision}`);
  frontMatter.push('---');
  const lines = [
    ...frontMatter,
    '# Index of every page',
    '',
    `<!-- ${GENERATED_BY} -->`,
    '',
    `${documents.length} pages. Machine-readable: [index.json](index.json). Large generated sets are summarised, not listed.`,
    '',
  ];
  const byType = new Map();
  for (const document of documents) {
    if (!byType.has(document.type)) byType.set(document.type, []);
    byType.get(document.type).push(document);
  }
  for (const type of [...byType.keys()].sort()) {
    const group = byType.get(type);
    lines.push(`## ${type} (${group.length})`, '');
    if (group.length > LISTED_LIMIT) {
      lines.push(
        `- ${group.length} pages under \`${group[0].path.split('/')[0]}/\`; see that folder's README.`,
      );
    } else {
      for (const document of group) {
        lines.push(`- [${document.title}](${document.path}) \`${document.id}\``);
      }
    }
    lines.push('');
  }

  return {
    // ASCII-only, as the pages' own build wrote it, so a reader with any encoding gets the same bytes.
    [KNOWLEDGE_BASE_INDEX_JSON]: `${JSON.stringify(json, null, 1).replace(
      /[\u0080-￿]/g,
      (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
    )}\n`,
    [KNOWLEDGE_BASE_INDEX_MD]: `${lines.join('\n').replace(/\n+$/, '')}\n`,
  };
}

export function checkIndex(root = REPO_ROOT) {
  const failures = [];
  for (const [file, expected] of Object.entries(renderIndex(root))) {
    const absolute = path.join(root, file);
    const actual = fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : null;
    if (actual === null) failures.push(`${file} is missing`);
    else if (actual !== expected) failures.push(`${file} does not match the pages`);
  }
  return failures;
}

function main() {
  const root = process.cwd();
  if (process.argv.includes('--check')) {
    const failures = checkIndex(root);
    if (failures.length > 0) {
      for (const failure of failures) console.error(`- ${failure}`);
      console.error('\nRun pnpm generate:knowledge-base-index and commit the result.');
      process.exit(1);
    }
    console.log('check-knowledge-base-index: index.json and index.md match the pages.');
    return;
  }
  const rendered = renderIndex(root);
  for (const [file, text] of Object.entries(rendered)) {
    fs.writeFileSync(path.join(root, file), text);
  }
  const count = JSON.parse(rendered[KNOWLEDGE_BASE_INDEX_JSON]).documents.length;
  console.log(`generate-knowledge-base-index: ${count} pages indexed.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
