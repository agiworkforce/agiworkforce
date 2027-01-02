import { fromHtml } from 'hast-util-from-html';

type Parsed = ReturnType<typeof fromHtml>;
type Node = Parsed | Parsed['children'][number];

const UNSEEN = new Set(['script', 'style', 'title', 'template']);
const BLOCKS = new Set(
  'address article aside blockquote center dd div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header li main nav ol pre section table tr ul'.split(
    ' ',
  ),
);
/** Stands between two blocks; taken out of every text before it is used here. */
const EDGE = '\uE000';
const MAX_HTML_CHARS = 262_144;

const oneLine = (text: string) => text.replace(/[\s\uE000]+/g, ' ').trim();

function textOf(node: Node): string {
  if (node.type === 'text') return node.value.replace(/[\s\uE000]+/g, ' ');
  if (node.type === 'root') return node.children.map(textOf).join('');
  if (node.type !== 'element' || UNSEEN.has(node.tagName)) return '';
  const { tagName, properties } = node;
  if (tagName === 'br' || tagName === 'hr') return '\n';
  if (tagName === 'img') {
    const alt = oneLine(String(properties['alt'] ?? ''));
    return alt ? ` [image: ${alt}] ` : ' [image] ';
  }
  let text = node.children.map(textOf).join('');
  const target = oneLine(String(properties['href'] ?? properties['xLinkHref'] ?? ''));
  if (target && oneLine(text) !== target) text = `${text.trimEnd()} (${target})`;
  if (tagName === 'p') return `${EDGE}\n${text}${EDGE}`;
  return BLOCKS.has(tagName) ? `${EDGE}${text}${EDGE}` : text;
}

/** All an HTML email says, read by an HTML parser, with where each link goes and each image. */
export function mailHtmlText(html: string): { text: string; cut: boolean } {
  const text = textOf(fromHtml(html.slice(0, MAX_HTML_CHARS)))
    .replace(/ *\uE000[ \uE000]*/g, '\n')
    .replace(/ {2,}/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, cut: html.length > MAX_HTML_CHARS };
}
