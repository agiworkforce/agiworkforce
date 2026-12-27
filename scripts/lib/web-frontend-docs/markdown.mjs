import { collapse } from './source.mjs';

/** Words for a table cell. An unescaped backslash would take the escape away from a pipe after it. */
export function cellWords(text) {
  return collapse(text).replace(/[\\|]/g, '\\$&');
}

/** Words for a paragraph, where a tag would be read as HTML. */
export function paragraphWords(text) {
  return text.replace(/[\\<>]/g, '\\$&');
}

/**
 * Code for a table cell. Between backticks a backslash cannot be escaped, and before a pipe it ends
 * the cell, so code with a backslash is written with character references instead.
 */
export function cellCode(text) {
  const words = collapse(text);
  if (words.includes('\\')) {
    const safe = words.replace(/[\\|`<>&*_[\]]/g, (sign) => `&#${sign.charCodeAt(0)};`);
    return `<code>${safe}</code>`;
  }
  const piped = cellWords(words);
  return piped.includes('`') ? `\`\` ${piped} \`\`` : `\`${piped}\``;
}
