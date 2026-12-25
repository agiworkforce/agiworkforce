// Which QA module holds which part. `scripts/qa/modules.json` names patterns, so
// a new part of a known screen lands in its module without an edit.
import fs from 'node:fs';
import path from 'node:path';

export const MODULES = 'scripts/qa/modules.json';

export function readModules(root) {
  return JSON.parse(fs.readFileSync(path.join(root, MODULES), 'utf8'));
}

function toPattern(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\?/g, '.')
    .replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

/** `file:` patterns and ids are weighed alike. The more a pattern says, the earlier it is tried, so an exact id beats a folder and a folder beats a surface. */
function weight(glob) {
  return /[*?]/.test(glob) ? glob.replace(/[*?]/g, '').length : 10_000 + glob.length;
}

/**
 * Puts each part in the module whose pattern fits it most closely. A pattern is
 * an id (`dialog:web/share-*`) or, after `file:`, a source path.
 */
export function assignModules(entries, { modules }) {
  const rules = modules
    .flatMap((module) =>
      module.parts.map((glob) => {
        const isFile = glob.startsWith('file:');
        const body = isFile ? glob.slice(5) : glob;
        return {
          module: module.file,
          glob,
          isFile,
          pattern: toPattern(body),
          weight: weight(body),
        };
      }),
    )
    .sort((a, b) => b.weight - a.weight);
  const byModule = new Map(modules.map((module) => [module.file, []]));
  const unassigned = [];
  const used = new Set();
  for (const entry of entries) {
    const fits = rules.filter((item) => item.pattern.test(item.isFile ? entry.source : entry.id));
    if (fits.length === 0) {
      unassigned.push(entry);
      continue;
    }
    // Two modules that both name a part exactly share it.
    const chosen =
      fits[0].weight >= 10_000 ? fits.filter((item) => item.weight === fits[0].weight) : [fits[0]];
    for (const rule of chosen) {
      used.add(rule);
      byModule.get(rule.module).push(entry);
    }
  }
  const unused = rules
    .filter((rule) => !used.has(rule))
    .map((rule) => `${rule.module}: ${rule.glob}`);
  return { byModule, unassigned, unused };
}
