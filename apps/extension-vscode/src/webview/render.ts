import markdownit from 'markdown-it';
import { markdownItTaskLists } from '@agiworkforce/unified-chat/markdown-it-task-lists';
import { markdownItMath } from '@agiworkforce/unified-chat/markdown-it-math';
import { renderMathMarkup } from '@agiworkforce/unified-chat/math-markup';
import {
  markdownItFenceSource,
  normalizeMarkdownSource,
} from '@agiworkforce/utils/markdown-source';
import {
  classifyAssistantFence,
  renderClassifiedFenceHtml,
} from '@agiworkforce/unified-chat/assistant-fence';
import DOMPurify, { type Config } from 'dompurify';
import { findPathReferences } from '../utils/pathReferences';

const md = markdownit({
  html: false,
  linkify: true,
  breaks: false,
  typographer: false,
});

md.use(markdownItMath);
md.use(markdownItTaskLists);

const DIFF_LANGUAGES = new Set(['diff', 'patch']);

function diffLineClass(line: string): string {
  if (line.startsWith('+++') || line.startsWith('---')) return 'diff-file';
  if (line.startsWith('@@')) return 'diff-hunk';
  if (line.startsWith('+')) return 'diff-add';
  if (line.startsWith('-')) return 'diff-del';
  return 'diff-context';
}

function renderCodeBody(content: string, language: string): string {
  if (!DIFF_LANGUAGES.has(language.toLowerCase())) return md.utils.escapeHtml(content);
  return content
    .split('\n')
    .map((line) => `<span class="${diffLineClass(line)}">${md.utils.escapeHtml(line)}</span>`)
    .join('\n');
}

function renderCodeBlock(content: string, language = ''): string {
  const languageClass = language ? ` class="language-${md.utils.escapeHtml(language)}"` : '';
  // A header row names the language and holds the actions, so the code itself
  // starts at the top of its box (no empty band reserved for hover buttons).
  return [
    '<div class="code-block-wrapper">',
    '<div class="code-block-header">',
    `<span class="code-lang">${md.utils.escapeHtml(language)}</span>`,
    '<div class="code-block-actions">',
    '<button type="button" class="copy-btn" aria-label="Copy code">Copy</button>',
    '<button type="button" class="explain-btn" aria-label="Explain this code">Explain</button>',
    '<button type="button" class="apply-btn" aria-label="Apply code changes">Apply</button>',
    '</div>',
    '</div>',
    `<pre><code${languageClass}>${renderCodeBody(content, language)}</code></pre>`,
    '</div>',
    '',
  ].join('\n');
}

md.renderer.rules.fence = (tokens, index) => {
  const token = tokens[index];
  if (!token) return '';
  const info = token.info ? md.utils.unescapeAll(token.info).trim() : '';
  const language = info ? info.split(/\s+/u, 1)[0] : '';
  const surface = renderClassifiedFenceHtml(
    classifyAssistantFence(language ?? '', markdownItFenceSource(token.content)),
    'vscode',
  );
  if (surface !== null) return surface;
  return renderCodeBlock(token.content, language);
};

md.renderer.rules.table_open = () =>
  '<div class="message-table-scroll" role="region" aria-label="Table" tabindex="0"><table>';
md.renderer.rules.table_close = () => '</table></div>\n';

md.renderer.rules.code_block = (tokens, index) => {
  const token = tokens[index];
  return token ? renderCodeBlock(token.content) : '';
};

export const PURIFY_CONFIG: Config = {
  FORBID_TAGS: [
    'img',
    'picture',
    'svg',
    'math',
    'audio',
    'video',
    'source',
    'iframe',
    'object',
    'embed',
    'form',
    'link',
    'meta',
    'base',
    'style',
    'script',
  ],
  FORBID_ATTR: ['style', 'formaction', 'srcdoc', 'onload', 'onerror', 'onclick'],
  ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i,
  ALLOW_DATA_ATTR: false,
  ADD_ATTR: ['target', 'rel', 'data-math', 'data-task-item'],
  ADD_URI_SAFE_ATTR: ['data-math', 'data-task-item', 'role'],
};

export interface AnswerSurfaceActions {
  onFollowUp?: (text: string) => void;
  copy?: (text: string) => Promise<void> | void;
  /** Localized button text shown briefly after a copy settles. */
  copyLabels?: { copied: string; failed: string };
}

const COPY_SETTLE_MS = 1500;

/**
 * A refused or unavailable clipboard is said on the button, not swallowed
 * (EXT-VSCODE-ANSWER-SURFACE-COPY-01), the same contract as the reply's own Copy.
 */
function settleSurfaceCopy(
  button: HTMLButtonElement,
  copied: boolean,
  labels: { copied: string; failed: string },
): void {
  const original = button.dataset['label'] ?? button.textContent ?? '';
  button.dataset['label'] = original;
  button.textContent = copied ? labels.copied : labels.failed;
  button.dataset['copyState'] = copied ? 'copied' : 'failed';
  setTimeout(() => {
    button.textContent = original;
    delete button.dataset['copyState'];
  }, COPY_SETTLE_MS);
}

export function bindAnswerSurfaces(root: ParentNode, actions: AnswerSurfaceActions = {}): void {
  root.querySelectorAll<HTMLButtonElement>('.surface-copy').forEach((button) => {
    if (button.dataset['bound'] === '1') return;
    button.dataset['bound'] = '1';
    button.addEventListener('click', () => {
      const surface = button.closest('.answer-surface');
      const draft = surface?.classList.contains('answer-surface-writing')
        ? surface.querySelector<HTMLTextAreaElement>('textarea')
        : null;
      const code = surface?.querySelector('.answer-copy code');
      const text = draft ? draft.value : (code?.textContent ?? '');
      const labels = actions.copyLabels ?? { copied: 'Copied', failed: 'Copy failed' };
      let pending: Promise<void> | void;
      try {
        pending = actions.copy
          ? actions.copy(text)
          : Promise.reject(new Error('copy is unavailable'));
      } catch (error) {
        pending = Promise.reject(error);
      }
      Promise.resolve(pending).then(
        () => settleSurfaceCopy(button, true, labels),
        () => settleSurfaceCopy(button, false, labels),
      );
    });
  });
  root.querySelectorAll<HTMLButtonElement>('.surface-followup').forEach((button) => {
    if (button.dataset['bound'] === '1') return;
    button.dataset['bound'] = '1';
    button.addEventListener('click', () => {
      const text = button.textContent ?? '';
      if (text) actions.onFollowUp?.(text);
    });
  });
  root.querySelectorAll<HTMLElement>('.answer-surface-checklist').forEach((section) => {
    section.querySelectorAll<HTMLButtonElement>('.surface-check').forEach((box) => {
      if (box.dataset['bound'] === '1') return;
      box.dataset['bound'] = '1';
      box.addEventListener('click', () => {
        const pressed = box.getAttribute('aria-pressed') === 'true';
        box.setAttribute('aria-pressed', pressed ? 'false' : 'true');
        const boxes = [...section.querySelectorAll<HTMLButtonElement>('.surface-check')];
        const done = boxes.filter((item) => item.getAttribute('aria-pressed') === 'true').length;
        const progress = section.querySelector('.answer-progress');
        if (progress) progress.textContent = `${done} of ${boxes.length}`;
      });
    });
  });
}

declare global {
  interface Window {
    agiRender?: (markdown: string) => string;
    agiBindSurfaces?: (root: ParentNode, actions?: AnswerSurfaceActions) => void;
    DOMPurify?: typeof DOMPurify;
  }
}

export const PATH_LINK_CLASS = 'path-link';

/**
 * Turn `src/app.ts:12:4` in already-sanitized model output into a span the
 * sidebar script can hand back to the extension host. The pass runs after
 * DOMPurify so nothing here widens what the sanitizer allowed, and it skips
 * text already inside an anchor or math. In a fenced block it links only
 * references with a line number, such as stack frames.
 */
function linkifyPathReferences(root: DocumentFragment): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    textNodes.push(node as Text);
  }
  for (const textNode of textNodes) {
    const parent = textNode.parentElement;
    if (parent === null || parent.closest('a, [data-math]') !== null) continue;
    // Inside a fenced block only a path with a line is a link (a stack frame);
    // `items.push` or `u.id` in code is code, not a file to open.
    const inCodeBlock = parent.closest('pre') !== null;
    const references = findPathReferences(textNode.data).filter(
      (reference) => !inCodeBlock || reference.line !== undefined,
    );
    if (references.length === 0) continue;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const reference of references) {
      if (reference.start < cursor) continue;
      fragment.appendChild(document.createTextNode(textNode.data.slice(cursor, reference.start)));
      const span = document.createElement('span');
      span.className = PATH_LINK_CLASS;
      span.setAttribute('role', 'link');
      span.setAttribute('tabindex', '0');
      span.dataset['path'] = reference.path;
      if (reference.line !== undefined) span.dataset['line'] = String(reference.line);
      if (reference.column !== undefined) span.dataset['column'] = String(reference.column);
      const end = reference.start + reference.length;
      span.textContent = textNode.data.slice(reference.start, end);
      fragment.appendChild(span);
      cursor = end;
    }
    fragment.appendChild(document.createTextNode(textNode.data.slice(cursor)));
    textNode.replaceWith(fragment);
  }
}

function renderMath(root: DocumentFragment): void {
  for (const node of root.querySelectorAll<HTMLElement>('[data-math]')) {
    const tex = node.textContent ?? '';
    const display = node.dataset['math'] === 'display';
    const result = renderMathMarkup(tex, display);
    if (result.ok) {
      node.innerHTML = DOMPurify.sanitize(result.mathml, {
        USE_PROFILES: { mathMl: true },
        FORBID_ATTR: ['href', 'xlink:href', 'style'],
      });
    } else {
      const delimiter = display ? '$$' : '$';
      node.textContent = delimiter + tex + delimiter;
    }
  }
}

function render(markdown: string): string {
  if (typeof markdown !== 'string') return '';
  const html = md.render(normalizeMarkdownSource(markdown));
  const sanitized = DOMPurify.sanitize(html, PURIFY_CONFIG);
  const template = document.createElement('template');
  template.innerHTML = sanitized;
  linkifyPathReferences(template.content);
  renderMath(template.content);
  return template.innerHTML;
}

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
  if (
    node.tagName === 'BUTTON' &&
    (node.classList.contains('copy-btn') ||
      node.classList.contains('apply-btn') ||
      node.classList.contains('explain-btn'))
  ) {
    node.setAttribute('type', 'button');
  }
});

window.agiRender = render;
window.agiBindSurfaces = bindAnswerSurfaces;
window.DOMPurify = DOMPurify;
