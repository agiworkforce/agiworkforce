import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripComments } from './module-graph.mjs';

export const PROJECT_READ_SCOPE_OWNER = 'apps/web/lib/server/project-read-access.ts';

/** The shared project-scope fragments a query may embed, all exported by the owner module. */
export const PROJECT_SCOPE_FRAGMENTS = Object.freeze([
  'READABLE_PROJECT_SCOPE_SQL',
  'LOADABLE_PROJECT_SCOPE_SQL',
]);

export function expandProjectReadScope(sql, source, relativePath, repoRoot) {
  let expanded = sql;
  for (const name of PROJECT_SCOPE_FRAGMENTS) {
    expanded = expandFragment(expanded, name, source, relativePath, repoRoot);
  }
  return expanded;
}

function expandFragment(sql, name, source, relativePath, repoRoot) {
  const reference = new RegExp(`\\$\\{\\s*${name}\\s*\\}`, 'g');
  if (!reference.test(sql)) return sql;
  const clean = stripComments(source);
  const ownerPath = path.resolve(repoRoot, PROJECT_READ_SCOPE_OWNER);
  let bound = path.resolve(repoRoot, relativePath) === ownerPath;
  if (!bound) {
    if (new RegExp(`\\b(?:const|let|var|function)\\s+${name}\\b`).test(clean)) return sql;
    for (const declaration of clean.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/g)) {
      if (!declaration[1].split(',').some((item) => item.trim() === name)) continue;
      const specifier = declaration[2];
      const target = specifier.startsWith('@/')
        ? path.resolve(repoRoot, 'apps/web', specifier.slice(2))
        : specifier.startsWith('.')
          ? path.resolve(repoRoot, path.dirname(relativePath), specifier)
          : null;
      if (target && `${target.replace(/\.ts$/, '')}.ts` === ownerPath) bound = true;
    }
  }
  if (!bound) return sql;
  let owner;
  try {
    owner = stripComments(readFileSync(ownerPath, 'utf8'));
  } catch {
    return sql;
  }
  const fragment = new RegExp(`export\\s+const\\s+${name}\\s*=\\s*\`([^\`]+)\``).exec(owner)?.[1];
  if (!fragment || fragment.includes('${')) return sql;
  reference.lastIndex = 0;
  return sql.replace(reference, `(${fragment})`);
}
