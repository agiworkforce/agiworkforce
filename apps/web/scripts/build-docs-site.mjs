#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(HERE, '..');
const CONTENT_DIR = join(WEB_ROOT, 'content', 'docs');
const SUPPORT_DIR = join(WEB_ROOT, 'content', 'support');
const APP_DIR = join(WEB_ROOT, 'app');
const DEFAULT_OUT = join(WEB_ROOT, 'features', 'docs', 'site', 'docs-content.generated.json');
const MANIFEST_FILE = 'sections.json';

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DESCRIPTION_MAX_CHARS = 200;
const REQUIRED_KEYS = ['title', 'description', 'updated'];
const GENERATED_PAGE_KINDS = new Set(['api-reference']);
const DOCS_PREFIX = '/docs';
const CODE_SAMPLES_FILE = join(WEB_ROOT, 'content', 'api-docs', 'code-samples.json');
const SAMPLE_FENCE = /^```([a-z]+) sample=([^/\n]+)\/([^\n]+)\n\s*```$/gm;

export class DocsBuildError extends Error {}

function parseFrontmatter(raw, file) {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) throw new DocsBuildError(`${file}: missing frontmatter`);
  const end = normalized.indexOf('\n---\n', 3);
  if (end === -1) throw new DocsBuildError(`${file}: missing closing --- frontmatter fence`);
  const data = {};
  for (const line of normalized.slice(4, end + 1).split('\n')) {
    if (!line.trim()) continue;
    const colon = line.indexOf(':');
    if (colon === -1) throw new DocsBuildError(`${file}: malformed frontmatter line: ${line}`);
    const key = line.slice(0, colon).trim();
    if (key in data) throw new DocsBuildError(`${file}: duplicate frontmatter key: ${key}`);
    data[key] = line.slice(colon + 1).trim();
  }
  for (const key of REQUIRED_KEYS) {
    if (!data[key]) throw new DocsBuildError(`${file}: missing frontmatter key: ${key}`);
  }
  for (const key of Object.keys(data)) {
    if (!REQUIRED_KEYS.includes(key)) {
      throw new DocsBuildError(`${file}: unknown frontmatter key: ${key}`);
    }
  }
  if (!DATE_PATTERN.test(data['updated'])) {
    throw new DocsBuildError(`${file}: updated must be YYYY-MM-DD`);
  }
  const description = data['description'];
  if (
    description.length > DESCRIPTION_MAX_CHARS ||
    !description.endsWith('.') ||
    description.includes('{{')
  ) {
    throw new DocsBuildError(
      `${file}: description must be one plain sentence ending in a full stop, at most ${DESCRIPTION_MAX_CHARS} characters`,
    );
  }
  return { data, body: normalized.slice(end + 5).trim() };
}

function readManifest(contentDir) {
  const file = join(contentDir, MANIFEST_FILE);
  if (!existsSync(file)) throw new DocsBuildError(`missing ${file}`);
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(manifest.sections) || manifest.sections.length === 0) {
    throw new DocsBuildError(`${MANIFEST_FILE}: sections must be a non-empty array`);
  }
  const seen = new Set();
  for (const section of manifest.sections) {
    if (!SLUG_PATTERN.test(section.id ?? '')) {
      throw new DocsBuildError(`${MANIFEST_FILE}: section id must be kebab-case`);
    }
    if (seen.has(section.id)) throw new DocsBuildError(`${MANIFEST_FILE}: duplicate ${section.id}`);
    seen.add(section.id);
    if (typeof section.label !== 'string' || !section.label) {
      throw new DocsBuildError(`${MANIFEST_FILE}: section ${section.id} needs a label`);
    }
    if (!Array.isArray(section.pages) || section.pages.length === 0) {
      throw new DocsBuildError(`${MANIFEST_FILE}: section ${section.id} needs pages`);
    }
    for (const page of section.pages) {
      if (!SLUG_PATTERN.test(page.slug ?? '')) {
        throw new DocsBuildError(`${MANIFEST_FILE}: ${section.id} has a page with a bad slug`);
      }
      if (page.generated !== undefined && !GENERATED_PAGE_KINDS.has(page.generated)) {
        throw new DocsBuildError(
          `${MANIFEST_FILE}: ${section.id}/${page.slug} names an unknown generator`,
        );
      }
    }
  }
  return manifest;
}

function markdownFilesUnder(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...markdownFilesUnder(path));
    else if (entry.endsWith('.md')) found.push(path);
  }
  return found;
}

function stripCode(body) {
  return body.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
}

function checkBody(body, file) {
  for (const line of body.split('\n')) {
    if (/^#\s+/.test(line)) {
      throw new DocsBuildError(`${file}: use frontmatter "title" instead of an H1 heading`);
    }
  }
  if (!body) throw new DocsBuildError(`${file}: page has no body`);
  if (/!\[[^\]]*\]\(/.test(stripCode(body))) {
    throw new DocsBuildError(`${file}: images are not rendered; describe the screen in words`);
  }
}

function checkSamples(body, file) {
  const samples = JSON.parse(readFileSync(CODE_SAMPLES_FILE, 'utf8'));
  for (const match of body.matchAll(SAMPLE_FENCE)) {
    if (typeof samples[match[2]]?.[match[3]] !== 'string') {
      throw new DocsBuildError(`${file}: no API code sample named ${match[2]}/${match[3]}`);
    }
  }
}

function appRouteExists(path) {
  const segments = path === '/' ? [] : path.slice(1).split('/');
  return existsSync(join(APP_DIR, ...segments, 'page.tsx'));
}

function helpArticleExists(slug) {
  return existsSync(join(SUPPORT_DIR, `${slug}.md`));
}

function checkLinks(body, file, docPaths) {
  for (const match of stripCode(body).matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = match[1];
    if (/^https:\/\//.test(target) || target.startsWith('#') || target.startsWith('mailto:')) {
      continue;
    }
    if (!target.startsWith('/')) {
      throw new DocsBuildError(`${file}: link "${target}" must be absolute (start with /)`);
    }
    const path = target.split('#')[0].split('?')[0];
    if (path === DOCS_PREFIX || path.startsWith(`${DOCS_PREFIX}/`)) {
      if (path === DOCS_PREFIX || docPaths.has(path) || appRouteExists(path)) continue;
      throw new DocsBuildError(`${file}: link "${target}" names no docs page`);
    }
    const help = /^\/help\/([a-z0-9-]+)$/.exec(path);
    if (help) {
      if (helpArticleExists(help[1])) continue;
      throw new DocsBuildError(`${file}: link "${target}" names no help article`);
    }
    if (path === '/openapi.json' || appRouteExists(path)) continue;
    throw new DocsBuildError(`${file}: link "${target}" does not resolve to a page`);
  }
}

export function buildDocsSite(contentDir = CONTENT_DIR) {
  const manifest = readManifest(contentDir);
  const docPaths = new Set();
  for (const section of manifest.sections) {
    for (const page of section.pages) docPaths.add(`${DOCS_PREFIX}/${section.id}/${page.slug}`);
  }

  const expectedFiles = new Set();
  const sections = manifest.sections.map((section) => ({
    id: section.id,
    label: section.label,
    pages: section.pages.map((page) => {
      const file = join(contentDir, section.id, `${page.slug}.md`);
      const name = relative(WEB_ROOT, file);
      expectedFiles.add(file);
      if (!existsSync(file)) throw new DocsBuildError(`${MANIFEST_FILE}: missing ${name}`);
      const { data, body } = parseFrontmatter(readFileSync(file, 'utf8'), name);
      checkBody(body, name);
      checkLinks(body, name, docPaths);
      checkSamples(body, name);
      return {
        slug: page.slug,
        title: data['title'],
        description: data['description'],
        updated: data['updated'],
        ...(page.generated ? { generated: page.generated } : {}),
        body,
      };
    }),
  }));

  for (const file of markdownFilesUnder(contentDir)) {
    if (!expectedFiles.has(file)) {
      throw new DocsBuildError(
        `${relative(WEB_ROOT, file)} is not listed in ${MANIFEST_FILE}; list it or delete it`,
      );
    }
  }

  return { generatedBy: 'scripts/build-docs-site.mjs', sections };
}

function serialize(site) {
  return `${JSON.stringify(site, null, 2)}\n`;
}

function main(argv) {
  const check = argv.includes('--check');
  const site = buildDocsSite();
  const serialized = serialize(site);
  const pageCount = site.sections.reduce((total, section) => total + section.pages.length, 0);
  if (check) {
    const existing = existsSync(DEFAULT_OUT) ? readFileSync(DEFAULT_OUT, 'utf8') : '';
    if (existing !== serialized) {
      process.stderr.write(
        `docs content is stale: ${DEFAULT_OUT} does not match content/docs.\n` +
          'Run: pnpm --filter @agiworkforce/web build:docs-site\n',
      );
      process.exit(1);
    }
    process.stdout.write(`docs content up to date (${pageCount} pages)\n`);
    return;
  }
  mkdirSync(dirname(DEFAULT_OUT), { recursive: true });
  writeFileSync(DEFAULT_OUT, serialized, 'utf8');
  process.stdout.write(`wrote ${DEFAULT_OUT} (${pageCount} pages)\n`);
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    if (error instanceof DocsBuildError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
