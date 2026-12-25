// Turns a string-catalog key into the English words the app shows.
import fs from 'node:fs';
import path from 'node:path';

function flatten(value, prefix, into) {
  for (const [key, child] of Object.entries(value)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (typeof child === 'string') into.set(name, child);
    else if (child && typeof child === 'object') flatten(child, name, into);
  }
}

/** `chat:composer.send`, `composer.send` and `settings.title` all resolve; an unknown key answers undefined. */
export function englishMessages(root, folder = 'packages/ui/i18n/locales/en') {
  const byNamespace = new Map();
  for (const file of fs.readdirSync(path.join(root, folder))) {
    if (!file.endsWith('.json')) continue;
    const messages = new Map();
    flatten(JSON.parse(fs.readFileSync(path.join(root, folder, file), 'utf8')), '', messages);
    byNamespace.set(path.basename(file, '.json'), messages);
  }
  return (key) => {
    const [namespace, rest] = key.includes(':') ? key.split(/:(.*)/s) : [undefined, key];
    if (namespace && byNamespace.has(namespace)) return byNamespace.get(namespace).get(rest);
    for (const messages of byNamespace.values()) {
      const text = messages.get(rest) ?? messages.get(`${rest}_one`);
      if (text !== undefined) return text;
    }
    return undefined;
  };
}

/** Chrome's own catalog: `{ key: { message } }`. */
export function chromeMessages(root) {
  const catalog = JSON.parse(
    fs.readFileSync(path.join(root, 'apps/extension/_locales/en/messages.json'), 'utf8'),
  );
  return (key) => catalog[key]?.message?.replace(/\$[A-Z0-9_]+\$/g, '{…}').replace(/\$\d/g, '{…}');
}
