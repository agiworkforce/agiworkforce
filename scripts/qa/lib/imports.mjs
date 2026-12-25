// The import graph as a person's screen sees it. A package's index file names
// everything the package can draw; importing one name from it puts one component
// on screen, not all of them. So names are followed to the file that defines them.
import fs from 'node:fs';
import path from 'node:path';

import { stripComments } from '../../lib/module-graph.mjs';

const IMPORT = /\bimport\s+(type\s+)?([^'";]*?)\s*from\s*['"]([^'"\n]+)['"]/g;
const REEXPORT = /\bexport\s+(type\s+)?(\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*['"]([^'"\n]+)['"]/g;
const WHOLE = [/\bimport\s+['"]([^'"\n]+)['"]/g, /\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g];
const LOADED =
  /(?:\{([^{}=;]*)\}\s*=\s*await\s+)?\bimport\s*\(\s*['"]([^'"\n]+)['"]\s*\)(?:\s*\)?\s*\.then\(\s*(?:\(?\s*(\w+)\s*(?::[^)]*)?\)?\s*=>\s*(?:\(\s*\{\s*default:\s*)?\3\.(\w+)|\(\s*\{([^}]*)\}))?/g;

/** `{ a, type B, c as d }` as `[{ from: 'a', to: 'a' }, { from: 'c', to: 'd' }]`. */
function namesIn(list) {
  return list
    .replace(/[{}]/g, '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('type '))
    .map((part) => {
      const [from, to = from] = part.split(/\s+as\s+/);
      return { from, to };
    });
}

export function createGraph(resolve) {
  const parsed = new Map();
  const edges = new Map();

  function read(file) {
    if (parsed.has(file)) return parsed.get(file);
    let text = '';
    try {
      text = stripComments(fs.readFileSync(file, 'utf8'));
    } catch {
      // A resolved path that cannot be read imports nothing.
    }
    const target = (specifier) => {
      const found = resolve(specifier, file);
      return found ? path.resolve(found) : null;
    };
    const imports = [];
    for (const [, typeOnly, clause, specifier] of text.matchAll(IMPORT)) {
      if (typeOnly) continue;
      const to = target(specifier);
      if (!to) continue;
      const braces = clause.match(/\{[^}]*\}/)?.[0];
      const names = braces ? namesIn(braces).map(({ from }) => from) : [];
      const lead = clause
        .replace(/\{[^}]*\}/, '')
        .replace(/,/g, ' ')
        .trim();
      if (lead.startsWith('*')) names.push('*');
      else if (lead) names.push('default');
      if (names.length > 0) imports.push({ to, names });
    }
    const loadedWhole = [];
    for (const [, awaited, specifier, , member, taken] of text.matchAll(LOADED)) {
      const to = target(specifier);
      if (!to) continue;
      const names = member
        ? [member]
        : namesIn((awaited ?? taken ?? '').replace(/:/g, ' as ')).map(({ from }) => from);
      if (names.length > 0) imports.push({ to, names });
      // Loading an index file for its side effects draws nothing by itself.
      else if (!/\/index\.tsx?$/.test(to)) loadedWhole.push(to);
    }
    const reexports = [];
    for (const [, typeOnly, clause, specifier] of text.matchAll(REEXPORT)) {
      if (typeOnly) continue;
      const to = target(specifier);
      if (to) reexports.push({ to, names: clause.startsWith('*') ? null : namesIn(clause) });
    }
    const whole = [
      ...WHOLE.flatMap((pattern) =>
        [...text.matchAll(pattern)].map(([, specifier]) => target(specifier)),
      ),
      ...loadedWhole,
    ].filter(Boolean);
    const result = { imports, reexports, whole };
    parsed.set(file, result);
    return result;
  }

  /** The files that define `name` when it is imported from `file`. */
  function definers(file, name, seen = new Set()) {
    if (seen.has(file)) return [];
    seen.add(file);
    const { reexports } = read(file);
    if (reexports.length === 0) return [file];
    if (name === '*') return [file];
    const named = reexports.find((item) => item.names?.some(({ to }) => to === name));
    if (named) return definers(named.to, named.names.find(({ to }) => to === name).from, seen);
    const stars = reexports.filter((item) => item.names === null);
    const holders = stars.filter((item) => defines(item.to, name, new Set()));
    return holders.length > 0 ? holders.flatMap((item) => definers(item.to, name, seen)) : [file];
  }

  function defines(file, name, seen) {
    if (seen.has(file)) return false;
    seen.add(file);
    const own = new RegExp(
      `\\bexport\\s+(?:default\\s+)?(?:async\\s+)?(?:const|let|function\\*?|class|enum)\\s+${name}\\b|\\bexport\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*(?!from)`,
    );
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      return false;
    }
    if (own.test(text)) return true;
    return read(file).reexports.some((item) =>
      item.names ? item.names.some(({ to }) => to === name) : defines(item.to, name, seen),
    );
  }

  return function dependencies(file) {
    if (!edges.has(file)) {
      const { imports, reexports, whole } = read(file);
      const found = new Set(whole);
      for (const { to, names } of imports)
        for (const name of names) for (const item of definers(to, name)) found.add(item);
      for (const { to, names } of reexports) {
        if (names === null) found.add(to);
        else for (const { from } of names) for (const item of definers(to, from)) found.add(item);
      }
      found.delete(file);
      edges.set(file, [...found]);
    }
    return edges.get(file);
  };
}
