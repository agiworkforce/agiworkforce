import DOMPurify, { type Config as DOMPurifyConfig } from 'dompurify';
import { buildArtifactCspContent } from '@agiworkforce/types';

export type SanitizeLevel = 'strict' | 'standard' | 'extended';

const DEFAULT_ALLOWED_TAGS = [
  'div',
  'span',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'strong',
  'em',
  'b',
  'i',
  'u',
  'code',
  'pre',
  'blockquote',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'svg',
  'path',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'g',
];

const DEFAULT_ALLOWED_ATTRS = [
  'class',
  'id',
  'style',
  'href',
  'src',
  'alt',
  'title',
  'width',
  'height',
  'target',
  'rel',
  'd',
  'viewBox',
  'xmlns',
  'fill',
  'stroke',
  'stroke-width',
  'cx',
  'cy',
  'r',
  'x',
  'y',
  'points',
];

const FORBIDDEN_MARKUP_TAGS = [
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'base',
  'meta',
  'link',
  'style', // Can contain CSS expressions for XSS
  'math', // MathML can execute scripts
  'xmp',
  'plaintext',
  'listing',
  'noscript',
  'template', // Can be used for DOM manipulation attacks
];

export function sanitizeHTML(html: string, level: SanitizeLevel = 'standard'): string {
  if (!html || typeof html !== 'string') {
    return '';
  }

  let config: DOMPurifyConfig;

  switch (level) {
    case 'strict':
      config = {
        ALLOWED_TAGS: [
          'p',
          'br',
          'strong',
          'em',
          'code',
          'pre',
          'h1',
          'h2',
          'h3',
          'ul',
          'ol',
          'li',
        ],
        ALLOWED_ATTR: ['class'],
        ALLOW_DATA_ATTR: false,
      };
      break;

    case 'extended':
      config = {
        ALLOWED_TAGS: DEFAULT_ALLOWED_TAGS,
        ALLOWED_ATTR: DEFAULT_ALLOWED_ATTRS,
        ALLOW_DATA_ATTR: true,
        ADD_TAGS: ['button', 'input', 'label', 'select', 'option', 'textarea'],
        ADD_ATTR: [
          'value',
          'placeholder',
          'type',
          'name',
          'disabled',
          'readonly',
          'required',
          'min',
          'max',
          'step',
          'pattern',
          'autocomplete',
          'for', // label association
          'aria-label',
          'aria-describedby',
          'role',
        ],
        FORBID_ATTR: [
          'onclick',
          'ondblclick',
          'onchange',
          'oninput',
          'onsubmit',
          'onreset',
          'onload',
          'onerror',
          'onmouseover',
          'onmouseout',
          'onmousedown',
          'onmouseup',
          'onmousemove',
          'onkeydown',
          'onkeyup',
          'onkeypress',
          'onfocus',
          'onblur',
          'onscroll',
          'onresize',
          'ondrag',
          'ondrop',
          'oncopy',
          'onpaste',
          'oncut',
          'oncontextmenu',
          'ontouchstart',
          'ontouchmove',
          'ontouchend',
          'onanimationstart',
          'onanimationend',
          'ontransitionend',
        ],
      };
      break;

    case 'standard':
    default:
      config = {
        ALLOWED_TAGS: DEFAULT_ALLOWED_TAGS,
        ALLOWED_ATTR: DEFAULT_ALLOWED_ATTRS,
        ALLOW_DATA_ATTR: false,
      };
      break;
  }

  const sanitized = DOMPurify.sanitize(html, {
    ...config,
    SANITIZE_NAMED_PROPS: true,
    SANITIZE_DOM: true,
    KEEP_CONTENT: true,
    RETURN_DOM: false,
    RETURN_DOM_FRAGMENT: false,
    WHOLE_DOCUMENT: false,
    FORBID_TAGS: [...FORBIDDEN_MARKUP_TAGS, ...(config.FORBID_TAGS || [])],
  });

  return sanitized as string;
}

const NOTEBOOK_OUTPUT_ATTRS = DEFAULT_ALLOWED_ATTRS.filter((attr) => attr !== 'style');
const INLINE_IMAGE_SOURCE = /^data:image\//i;
const PAINT_URL_REFERENCE = /url\(/i;
const LOCAL_PAINT_REFERENCE = /^\s*url\(\s*['"]?#/i;
const PAINT_ATTRS = ['fill', 'stroke'] as const;

/**
 * Notebook output is written by code in the sandbox, whose network the session
 * may have closed. Rendered here it loads in the viewer's browser, so it keeps
 * nothing that fetches: no style attribute, no image that is not inline data,
 * and no paint server outside the output itself.
 */
export function sanitizeNotebookOutputHTML(html: string): string {
  if (!html || typeof html !== 'string' || typeof document === 'undefined') return '';
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: DEFAULT_ALLOWED_TAGS,
    ALLOWED_ATTR: NOTEBOOK_OUTPUT_ATTRS,
    ALLOW_DATA_ATTR: false,
    SANITIZE_NAMED_PROPS: true,
    SANITIZE_DOM: true,
    KEEP_CONTENT: true,
    WHOLE_DOCUMENT: false,
    FORBID_TAGS: [...FORBIDDEN_MARKUP_TAGS],
    RETURN_DOM_FRAGMENT: true,
  });
  // DOMPurify returns null when it cannot parse the input; render nothing.
  if (fragment === null) return '';
  for (const image of Array.from(fragment.querySelectorAll('img'))) {
    if (!INLINE_IMAGE_SOURCE.test(image.getAttribute('src')?.trim() ?? '')) {
      image.removeAttribute('src');
    }
  }
  for (const element of Array.from(fragment.querySelectorAll('[fill], [stroke]'))) {
    for (const attr of PAINT_ATTRS) {
      const value = element.getAttribute(attr);
      if (value && PAINT_URL_REFERENCE.test(value) && !LOCAL_PAINT_REFERENCE.test(value)) {
        element.removeAttribute(attr);
      }
    }
  }
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

const FORBIDDEN_SANDBOX_VALUES = new Set([
  'allow-same-origin',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-top-navigation-to-custom-protocols',
]);

const SANDBOX_ADD_TAGS = [
  'script', // Inline and external scripts.
  'style', // CSS blocks.
  'iframe', // Nested iframes (sandbox attr sanitized by hook).
  'noscript', // Fallback content.
  'template', // HTML template elements for JS-driven rendering.
  'canvas', // Canvas drawing/games.
  'audio', // Audio playback.
  'video', // Video playback.
  'source', // Media source.
  'track', // Subtitle tracks.
  'picture', // Responsive images.
  'dialog', // Modal dialogs.
  'details', // Disclosure widgets.
  'summary', // Disclosure summary.
  'slot', // Web-component slots.
  'link', // <link rel="stylesheet"> for CDN CSS.
];

const SANDBOX_ADD_ATTR = [
  'type',
  'defer',
  'async',
  'crossorigin',
  'sandbox',
  'srcdoc',
  'loading',
  'referrerpolicy',
  'allow',
  'allowfullscreen',
  'rel',
  'integrity',
  'as',
  'controls',
  'autoplay',
  'loop',
  'muted',
  'playsinline',
  'poster',
  'preload',
  'action',
  'method',
  'enctype',
  'novalidate',
  'formaction',
  'formmethod',
  'formenctype',
  'formnovalidate',
  'inputmode',
  'autocomplete',
  'list',
  'multiple',
  'form',
  'pattern',
  'minlength',
  'maxlength',
  'min',
  'max',
  'step',
  'tabindex',
  'contenteditable',
  'spellcheck',
  'draggable',
  'hidden',
  'open',
  'role',
  'aria-label',
  'aria-labelledby',
  'aria-describedby',
  'aria-hidden',
  'aria-expanded',
  'aria-controls',
  'aria-live',
  'aria-atomic',
  'aria-relevant',
  'aria-checked',
  'aria-selected',
  'aria-disabled',
  'aria-readonly',
  'aria-required',
  'aria-invalid',
  'aria-multiline',
  'aria-multiselectable',
  'aria-orientation',
  'aria-placeholder',
  'aria-pressed',
  'aria-sort',
  'aria-valuemax',
  'aria-valuemin',
  'aria-valuenow',
  'aria-valuetext',
  'aria-posinset',
  'aria-setsize',
  'aria-level',
  'aria-colcount',
  'aria-colindex',
  'aria-colspan',
  'aria-rowcount',
  'aria-rowindex',
  'aria-rowspan',
  'aria-owns',
  'aria-flowto',
  'aria-activedescendant',
  'aria-details',
  'aria-errormessage',
  'aria-keyshortcuts',
  'aria-roledescription',
];

/**
 * A `<link>` is kept for the stylesheets and icons a page loads from the CDN
 * hosts the policy admits. Every other relation is a resource hint
 * (`dns-prefetch`, `preconnect`, `prefetch`, `prerender`), and no CSP fetch
 * directive governs the lookup or connection one starts, so a hostname chosen
 * by an injected model output could carry conversation text to a name server
 * the author controls. A link with no relation does nothing and is dropped too.
 */
const ALLOWED_LINK_RELATIONS: ReadonlySet<string> = new Set(['stylesheet', 'icon', 'shortcut']);

function linkRelIsAllowed(rel: string | null): boolean {
  const tokens = (rel ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => ALLOWED_LINK_RELATIONS.has(token));
}

/**
 * Run DOMPurify in sandbox mode with hooks installed atomically.
 *
 * @param html      Input HTML.
 * @param wholeDoc  When true, DOMPurify wraps output in <html><body>; use for
 *                  fragments where we want a full document back. When false,
 *                  DOMPurify returns only body content (use for fragments that
 *                  will be injected into a wrapper template).
 */
function runSandboxDOMPurify(html: string, wholeDoc: boolean): string {
  if (typeof window === 'undefined' || typeof DOMPurify.addHook !== 'function') {
    return '';
  }
  const attrHookName = 'uponSanitizeAttribute';
  const attrHook = (...args: unknown[]) => {
    const data = args[1] as { attrName: string; forceKeepAttr: boolean } | undefined;
    if (data && /^on[a-z]/i.test(data.attrName)) {
      data.forceKeepAttr = true;
    }
  };

  const elHookName = 'afterSanitizeAttributes';
  const iframeHook = (...args: unknown[]) => {
    const node = args[0] as Element | undefined;
    if (node?.tagName?.toLowerCase() === 'link') {
      if (!linkRelIsAllowed(node.getAttribute('rel'))) node.remove();
      return;
    }
    if (!node || node.tagName?.toLowerCase() !== 'iframe') return;
    const s = node.getAttribute('sandbox');
    if (s === null) {
      node.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups');
    } else {
      const parts = s.split(/\s+/).filter((v) => v && !FORBIDDEN_SANDBOX_VALUES.has(v));
      node.setAttribute('sandbox', parts.join(' '));
    }
    const srcdoc = node.getAttribute('srcdoc');
    if (srcdoc !== null) node.setAttribute('srcdoc', withoutMetaRefresh(srcdoc));
  };

  DOMPurify.addHook(attrHookName, attrHook);
  DOMPurify.addHook(elHookName, iframeHook);

  try {
    const result = DOMPurify.sanitize(html, {
      WHOLE_DOCUMENT: wholeDoc,
      RETURN_DOM: false,
      RETURN_DOM_FRAGMENT: false,
      KEEP_CONTENT: true,
      // Clobbering protection removes every id or name that is also a document
      // or form property (`reset`, `head`, `title`, `submit`, ...). It guards a
      // page whose own scripts read those properties; this output runs in its
      // own frame next to the artifact's own scripts, which can redefine
      // anything there, so it only broke the artifact: `getElementById('reset')`
      // came back null and the page's script stopped on load.
      SANITIZE_DOM: false,
      FORCE_BODY: true,
      ALLOW_DATA_ATTR: true,
      ADD_TAGS: SANDBOX_ADD_TAGS,
      ADD_ATTR: SANDBOX_ADD_ATTR,
      FORBID_TAGS: ['base'],
      // Scripts are kept on purpose: the output renders in a sandboxed frame,
      // is posted to the renderer origin, or is saved as the artifact's HTML
      // download, and never enters the app's own DOM. SAFE_FOR_XML removes any
      // script or style whose text contains markup, which is nearly every
      // interactive artifact.
      SAFE_FOR_XML: false,
    });
    return result as string;
  } finally {
    DOMPurify.removeHook(attrHookName);
    DOMPurify.removeHook(elHookName);
  }
}

const REFRESH_PRAGMA = 'refresh';

function withoutMetaRefresh(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let changed = false;
  for (const meta of doc.querySelectorAll('meta[http-equiv]')) {
    if (meta.getAttribute('http-equiv')?.trim().toLowerCase() !== REFRESH_PRAGMA) continue;
    meta.remove();
    changed = true;
  }
  for (const frame of doc.querySelectorAll('iframe[srcdoc]')) {
    const inner = frame.getAttribute('srcdoc') ?? '';
    const cleaned = withoutMetaRefresh(inner);
    if (cleaned === inner) continue;
    frame.setAttribute('srcdoc', cleaned);
    changed = true;
  }
  if (!changed) return html;
  return `${doc.doctype ? '<!DOCTYPE html>' : ''}${doc.documentElement.outerHTML}`;
}

export { ARTIFACT_SCRIPT_CDN_HOSTS } from '@agiworkforce/types';
export { buildArtifactCspContent };

export function buildArtifactCspMeta(extraScriptSources: readonly string[] = []): string {
  return `<meta http-equiv="Content-Security-Policy" content="${buildArtifactCspContent(
    extraScriptSources,
  )}">`;
}

const SANDBOX_CSP_META = buildArtifactCspMeta();

export function buildSandboxSrcDoc(html: string): string {
  if (!html || typeof html !== 'string') {
    return '<!DOCTYPE html><html><head></head><body></body></html>';
  }

  const bodyContent = runSandboxDOMPurify(html, false);

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="x-dns-prefetch-control" content="off">
    ${SANDBOX_CSP_META}
    <style>
      body {
        margin: 0;
        padding: 16px;
        font-family: system-ui, -apple-system, sans-serif;
      }
    </style>
  </head>
  <body>
    ${bodyContent}
  </body>
</html>`;
}

export function sanitizeHtmlForSandbox(html: string): string {
  if (!html || typeof html !== 'string') return '';
  return runSandboxDOMPurify(html, false);
}

export function sanitizeArtifact(
  content: string,
  type: 'html' | 'react' | 'svg' | 'mermaid' | 'code',
): string {
  switch (type) {
    case 'html':
      return sanitizeHTML(content, 'extended');

    case 'svg':
      return sanitizeSVG(content);

    case 'react':
    case 'mermaid':
    case 'code':
      return sanitizeHTML(`<pre><code>${escapeHTML(content)}</code></pre>`, 'strict');

    default:
      return sanitizeHTML(content, 'standard');
  }
}

export function sanitizeSVG(svg: string): string {
  const sanitized = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ALLOWED_TAGS: [
      'svg',
      'path',
      'circle',
      'rect',
      'line',
      'polyline',
      'polygon',
      'g',
      'text',
      'tspan',
      'ellipse',
      'defs',
      'clipPath',
      'use',
      'image',
      'linearGradient',
      'radialGradient',
      'stop',
    ],
    ALLOWED_ATTR: [
      'd',
      'viewBox',
      'xmlns',
      'fill',
      'stroke',
      'stroke-width',
      'stroke-linecap',
      'stroke-linejoin',
      'cx',
      'cy',
      'r',
      'x',
      'y',
      'x1',
      'y1',
      'x2',
      'y2',
      'points',
      'width',
      'height',
      'transform',
      'opacity',
      'preserveAspectRatio',
      'href',
      'xlink:href',
      'class',
      'id',
    ],
    SANITIZE_DOM: true,
    KEEP_CONTENT: false,
  });

  return sanitized;
}

export function escapeHTML(text: string): string {
  const htmlEscapes: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;',
    '/': '&#x2F;',
  };

  return text.replace(/[&<>"'/]/g, (char) => htmlEscapes[char] || char);
}

export function hasXSSRisk(content: string): boolean {
  const dangerousPatterns = [
    /<script/i,
    /javascript:/i,
    /on\w+\s*=/i, // event handlers
    /<iframe/i,
    /<object/i,
    /<embed/i,
    /<form/i,
    /eval\(/i,
    /expression\(/i,
  ];

  return dangerousPatterns.some((pattern) => pattern.test(content));
}

export function sanitizeUserInput(input: string, maxLength: number = 10000): string {
  let sanitized = input.trim().slice(0, maxLength);

  sanitized = sanitized.replace(/\0/g, '');

  sanitized = escapeHTML(sanitized);

  return sanitized;
}
