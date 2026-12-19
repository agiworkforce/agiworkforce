#!/usr/bin/env node

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BuildError, parseFrontmatter } from './lib/support-frontmatter.mjs';
import {
  assertNoPurchaseVocabulary,
  isPhoneListedArticle,
  resolvePurchasePassages,
} from './lib/support-purchase-passages.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(HERE, '..');
const CONTENT_DIR = join(WEB_ROOT, 'content', 'support');
const APP_DIR = join(WEB_ROOT, 'app');
const DEFAULT_OUT = join(WEB_ROOT, 'lib', 'support', 'agent', 'corpus.generated.json');

const CORPUS_VERSION = 1;

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

const FORBIDDEN_PATH_PREFIXES = [
  '/settings',
  '/admin',
  '/api',
  '/dev',
  '/debug',
  '/user',
  '/auth',
  '/connect/',
  '/device-auth',
];

const MAX_CHUNK_CHARS = 2000;

function parsePlatforms(raw, file) {
  if (raw === undefined) return [];
  const platforms = [
    ...new Set(
      raw
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  if (platforms.length === 0) {
    throw new BuildError(`${file}: platforms is present but empty; remove the key instead`);
  }
  for (const platform of platforms) {
    if (!SLUG_PATTERN.test(platform)) {
      throw new BuildError(`${file}: platform must be a kebab-case slug (got "${platform}")`);
    }
  }
  return platforms.sort();
}

function assertPublicAppRoute(path, file) {
  if (!path.startsWith('/'))
    throw new BuildError(`${file}: path must start with / (got "${path}")`);
  if (path !== '/' && path.endsWith('/')) {
    throw new BuildError(`${file}: path must not have a trailing slash (got "${path}")`);
  }
  if (path.includes('..')) throw new BuildError(`${file}: path must not contain ".."`);
  if (!/^\/[a-z0-9/-]*$/.test(path)) {
    throw new BuildError(`${file}: path has unexpected characters (got "${path}")`);
  }
  for (const prefix of FORBIDDEN_PATH_PREFIXES) {
    if (path === prefix || path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)) {
      throw new BuildError(`${file}: path "${path}" is under a non-public prefix "${prefix}"`);
    }
  }
  const segments = path === '/' ? [] : path.slice(1).split('/');
  const pageFile = join(APP_DIR, ...segments, 'page.tsx');
  if (!existsSync(pageFile)) {
    throw new BuildError(
      `${file}: path "${path}" does not resolve to a real page (expected ${pageFile}). ` +
        'Corpus documents may only cite routes that actually exist.',
    );
  }
}

function chunkBody(body, docTitle, file) {
  const lines = body.split('\n');
  /** @type {{ heading: string | null; lines: string[] }[]} */
  const sections = [{ heading: null, lines: [] }];
  for (const line of lines) {
    const match = /^(#{2,3})\s+(.+?)\s*$/.exec(line);
    if (match) {
      sections.push({ heading: match[2], lines: [] });
      continue;
    }
    if (/^#\s+/.test(line)) {
      throw new BuildError(
        `${file}: use frontmatter "title" instead of an H1 heading (found: ${line.trim()})`,
      );
    }
    sections[sections.length - 1].lines.push(line);
  }

  /** @type {{ heading: string | null; headingPath: string; text: string }[]} */
  const chunks = [];
  for (const section of sections) {
    const text = section.lines
      .join('\n')
      .trim()
      .replace(/\n{3,}/g, '\n\n');
    if (!text) continue;
    const { web, phone } = resolvePurchasePassages(
      text,
      `${file}: section "${section.heading ?? '(intro)'}"`,
    );
    if (!web) continue;
    if (web.length > MAX_CHUNK_CHARS) {
      throw new BuildError(
        `${file}: section "${section.heading ?? '(intro)'}" is ${web.length} chars, ` +
          `over the ${MAX_CHUNK_CHARS} limit. Split it under another heading.`,
      );
    }
    chunks.push({
      heading: section.heading,
      headingPath: section.heading ? `${docTitle} › ${section.heading}` : docTitle,
      text: web,
      phone,
    });
  }
  if (chunks.length === 0) throw new BuildError(`${file}: document has no body content`);
  return chunks;
}

/**
 * @param {string} [contentDir] Override the content directory. Exists so the
 *   guard tests can build a deliberately-invalid corpus in a temp directory
 *   without writing bad documents into the real tree.
 */
export function buildCorpus(contentDir = CONTENT_DIR) {
  if (!existsSync(contentDir)) {
    throw new BuildError(`content directory not found: ${contentDir}`);
  }
  const files = readdirSync(contentDir)
    .filter((name) => name.endsWith('.md'))
    .sort();
  if (files.length === 0) throw new BuildError(`no markdown documents in ${CONTENT_DIR}`);

  /** @type {Set<string>} */
  const seenIds = new Set();
  /** @type {unknown[]} */
  const documents = [];

  for (const name of files) {
    const file = `content/support/${name}`;
    const raw = readFileSync(join(contentDir, name), 'utf8');
    const { data, body } = parseFrontmatter(raw, file);

    if (seenIds.has(data['id']))
      throw new BuildError(`${file}: duplicate document id "${data.id}"`);
    seenIds.add(data['id']);

    assertPublicAppRoute(data['path'], file);

    const tags = data['tags']
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    if (tags.length === 0) throw new BuildError(`${file}: tags must not be empty`);

    const platforms = parsePlatforms(data['platforms'], file);
    const onPhone = isPhoneListedArticle(data['category']) && data['phone'] !== 'unlisted';
    const sections = chunkBody(body, data['title'], file);

    if (onPhone) {
      assertNoPurchaseVocabulary(data['title'], `${file}: title`);
      assertNoPurchaseVocabulary(data['tags'], `${file}: tags`);
      if (data['description']) {
        assertNoPurchaseVocabulary(data['description'], `${file}: description`);
      }
      for (const section of sections) {
        if (!section.phone) continue;
        const where = `${file}: section "${section.heading ?? '(intro)'}"`;
        if (section.heading) assertNoPurchaseVocabulary(section.heading, `${where} heading`);
        assertNoPurchaseVocabulary(section.phone, where);
      }
    }

    const chunks = sections.map((chunk, index) => ({
      id: `${data['id']}#${index}`,
      ordinal: index,
      heading: chunk.heading,
      headingPath: chunk.headingPath,
      text: chunk.text,
      ...(onPhone && chunk.phone !== chunk.text ? { phoneText: chunk.phone || null } : {}),
    }));

    documents.push({
      id: data['id'],
      title: data['title'],
      path: data['path'],
      category: data['category'],
      tags,
      ...(platforms.length > 0 ? { platforms } : {}),
      ...(data['description'] ? { description: data['description'] } : {}),
      updated: data['updated'],
      source: file,
      onPhone,
      chunks,
    });
  }

  documents.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return {
    version: CORPUS_VERSION,
    generatedBy: 'scripts/build-support-corpus.mjs',
    documentCount: documents.length,
    chunkCount: documents.reduce((sum, doc) => sum + doc.chunks.length, 0),
    documents,
  };
}

/**
 * Written in the repository's Prettier style, so a formatter run that misses
 * the ignore file (one started from apps/web does not read the root
 * .prettierignore) leaves the artifact byte-identical instead of stale.
 */
async function serialize(corpus) {
  const prettier = await import('prettier');
  // The committed artifact's own config, wherever this build writes.
  const options = (await prettier.resolveConfig(DEFAULT_OUT)) ?? {};
  return prettier.format(JSON.stringify(corpus), { ...options, parser: 'json' });
}

async function main(argv) {
  const outFlag = argv.indexOf('--out');
  const out = outFlag === -1 ? DEFAULT_OUT : resolve(argv[outFlag + 1] ?? DEFAULT_OUT);
  const check = argv.includes('--check');
  const contentFlag = argv.indexOf('--content');
  const contentDir =
    contentFlag === -1 ? CONTENT_DIR : resolve(argv[contentFlag + 1] ?? CONTENT_DIR);

  const corpus = buildCorpus(contentDir);
  const serialized = await serialize(corpus);

  if (check) {
    const existing = existsSync(out) ? readFileSync(out, 'utf8') : '';
    if (existing !== serialized) {
      process.stderr.write(
        `support corpus is stale: ${out} does not match the content directory.\n` +
          'Run: pnpm --filter @agiworkforce/web build:support-corpus\n',
      );
      process.exit(1);
    }
    process.stdout.write(
      `support corpus up to date (${corpus.documentCount} docs, ${corpus.chunkCount} chunks)\n`,
    );
    return;
  }

  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, serialized, 'utf8');
  process.stdout.write(
    `wrote ${out} (${corpus.documentCount} docs, ${corpus.chunkCount} chunks)\n`,
  );
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
