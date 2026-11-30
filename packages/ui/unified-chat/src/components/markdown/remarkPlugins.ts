import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkBreaks from 'remark-breaks';
import type { Options } from 'react-markdown';
import { remarkAssistantFenceIdentity } from './assistantFenceEdits';

interface MarkdownAstNode {
  type: string;
  value?: string;
  lang?: string;
  align?: Array<string | null>;
  data?: { hProperties?: Record<string, unknown> };
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: MarkdownAstNode[];
}

function remarkLosslessTables() {
  return (tree: MarkdownAstNode, file: { value: unknown }) => {
    if (typeof file.value !== 'string') return;
    const source = file.value;
    const pending = [tree];
    while (pending.length > 0) {
      const node = pending.pop();
      if (!node) continue;
      if (node.type === 'table') {
        const columns = node.children?.[0]?.children?.length;
        const overflow =
          columns !== undefined &&
          node.children?.some((row) => (row.children?.length ?? 0) > columns);
        const start = node.position?.start.offset;
        const end = node.position?.end.offset;
        if (
          overflow &&
          typeof start === 'number' &&
          Number.isSafeInteger(start) &&
          start >= 0 &&
          typeof end === 'number' &&
          Number.isSafeInteger(end) &&
          end > start &&
          end <= source.length
        ) {
          node.type = 'code';
          node.lang = 'markdown';
          node.value = source.slice(start, end);
          node.data ??= {};
          node.data.hProperties = { ...node.data.hProperties, dataMarkdownSource: 'readonly' };
          delete node.children;
          delete node.align;
        }
      }
      for (const child of node.children ?? []) pending.push(child);
    }
  };
}

function remarkLiteralHtml() {
  return (tree: MarkdownAstNode) => {
    const pending = [tree];
    while (pending.length > 0) {
      const node = pending.pop();
      if (!node) continue;
      if (node.type === 'html') node.type = 'text';
      if (node.children) pending.push(...node.children);
    }
  };
}

// A user's own text is shown as typed: Markdown strips the leading spaces of every paragraph line
// after the first, which flattened pasted code. The plugin puts each line's indentation back from
// the source and turns the line breaks into newlines, so the bubble can print the paragraph with
// `white-space: pre-wrap`. It leaves a paragraph alone unless every source line has one break.
function remarkKeepLineIndentation() {
  return (tree: MarkdownAstNode, file: { value: unknown }) => {
    if (typeof file.value !== 'string') return;
    const source = file.value;
    for (const node of tree.children ?? []) {
      const children = node.children;
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (node.type !== 'paragraph' || !children || start === undefined || end === undefined) {
        continue;
      }
      const lines = source.slice(start, end).split(/\r\n|\r|\n/);
      if (children.filter((child) => child.type === 'break').length !== lines.length - 1) continue;
      let line = 0;
      // The newline and the indent are separate nodes: the text handler trims the spaces that
      // follow a newline inside one node.
      node.children = children.flatMap((child): MarkdownAstNode[] => {
        if (child.type !== 'break') return [child];
        line += 1;
        const indent = /^[ \t]*/.exec(lines[line] ?? '')?.[0] ?? '';
        const newline: MarkdownAstNode = { type: 'text', value: '\n' };
        return indent ? [newline, { type: 'text', value: indent }] : [newline];
      });
    }
  };
}

// Kept apart from MarkdownContent so splitMarkdownBlocks can share the exact
// plugin list without pulling the renderer - and with it every syntax grammar,
// KaTeX and the icon set - into a module that only needs to parse.
export const REMARK_PLUGINS = [
  remarkGfm,
  remarkMath,
  remarkBreaks,
  remarkLosslessTables,
  remarkAssistantFenceIdentity,
] satisfies Options['remarkPlugins'];

export const LITERAL_HTML_REMARK_PLUGINS = [
  ...REMARK_PLUGINS,
  remarkLiteralHtml,
  remarkKeepLineIndentation,
] satisfies Options['remarkPlugins'];
