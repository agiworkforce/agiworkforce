import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The docs site's Markdown links to pages of the running site, not to files in
// the repository. This module is the one place that decides whether such a
// link resolves, shared by the docs build and by the repository's
// reference-integrity guard so the two cannot disagree.

export const DOCS_ROUTE_PREFIX = '/docs';
export const DOCS_CONTENT_RELATIVE_DIR = 'apps/web/content/docs';
const MANIFEST_FILE = 'sections.json';

export function docsManifestPaths(contentDir) {
  const manifest = JSON.parse(readFileSync(join(contentDir, MANIFEST_FILE), 'utf8'));
  const paths = new Set();
  for (const section of manifest.sections ?? []) {
    for (const page of section.pages ?? []) {
      paths.add(`${DOCS_ROUTE_PREFIX}/${section.id}/${page.slug}`);
    }
  }
  return paths;
}

function appRouteExists(webRoot, path) {
  const segments = path === '/' ? [] : path.slice(1).split('/');
  return existsSync(join(webRoot, 'app', ...segments, 'page.tsx'));
}

function publicFileExists(webRoot, path) {
  const file = join(webRoot, 'public', ...path.slice(1).split('/'));
  return existsSync(file) && statSync(file).isFile();
}

const helpArticleIds = new Map();

// The help centre serves one page per document in the generated support
// corpus, so that corpus, not the Markdown folder, is the list of articles.
function helpArticleExists(webRoot, slug) {
  let ids = helpArticleIds.get(webRoot);
  if (!ids) {
    const corpusFile = join(webRoot, 'lib', 'support', 'agent', 'corpus.generated.json');
    const corpus = JSON.parse(readFileSync(corpusFile, 'utf8'));
    ids = new Set((corpus.documents ?? []).map((document) => document.id));
    helpArticleIds.set(webRoot, ids);
  }
  return ids.has(slug);
}

/**
 * Whether a site-absolute link such as `/docs/code/approvals`, `/help/memory`
 * or `/pricing` names a page the web app serves. The fragment and query are
 * ignored. `docsPaths` is the set from {@link docsManifestPaths}.
 */
export function siteRouteResolves(target, { webRoot, docsPaths }) {
  const path = target.split('#')[0].split('?')[0];
  if (!path.startsWith('/') || path.includes('..')) return false;
  if (path === DOCS_ROUTE_PREFIX || docsPaths.has(path)) return true;
  const help = /^\/help\/([a-z0-9-]+)$/.exec(path);
  if (help) return helpArticleExists(webRoot, help[1]);
  return appRouteExists(webRoot, path) || publicFileExists(webRoot, path);
}
