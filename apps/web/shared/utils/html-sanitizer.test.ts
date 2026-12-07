import { describe, it, expect } from 'vitest';
import DOMPurify from 'dompurify';
import { ARTIFACT_CSP_CONTENT, extractMetaCspContent } from '@agiworkforce/types';
import {
  sanitizeHTML,
  sanitizeArtifact,
  sanitizeHtmlForSandbox,
  buildSandboxSrcDoc,
  hasXSSRisk,
  sanitizeNotebookOutputHTML,
} from './html-sanitizer';

function hasScript(html: string): boolean {
  return /<script/i.test(html);
}

function hasEventHandler(html: string, handler = 'onclick'): boolean {
  return new RegExp(handler + '\\s*=', 'i').test(html);
}

function hasBase(html: string): boolean {
  return /<base/i.test(html);
}

function hasMetaRefresh(html: string): boolean {
  return /<meta[^>]*http-equiv\s*=\s*['"]?refresh['"]?/i.test(html);
}

const EVERY_HOST_RESOURCE_SOURCE =
  /\b(?:img|style|font)-src\b[^;"]*\s(?:https?:(?:\/\/\*)?|\*)(?=[\s;"]|$)/;

describe('sanitizeHTML, strict path (no scripts, no handlers)', () => {
  it('strips <script> tags', () => {
    const input = '<p>Hello</p><script>alert(1)</script>';
    const result = sanitizeHTML(input);
    expect(hasScript(result)).toBe(false);
    expect(result).toContain('Hello');
  });

  it('strips onclick handler', () => {
    const input = '<button onclick="alert(1)">Click</button>';
    const result = sanitizeHTML(input, 'extended');
    expect(hasEventHandler(result, 'onclick')).toBe(false);
  });

  it('strips onerror on img', () => {
    const input = '<img src="x" onerror="alert(1)">';
    const result = sanitizeHTML(input, 'standard');
    expect(hasEventHandler(result, 'onerror')).toBe(false);
  });

  it('strips javascript: href', () => {
    const input = '<a href="javascript:alert(1)">click</a>';
    const result = sanitizeHTML(input);
    expect(result).not.toContain('javascript:');
  });
});

describe('sanitizeArtifact, html type strips scripts', () => {
  it('strips script tag from html artifact', () => {
    const input =
      '<div id="counter">0</div><script>document.getElementById("counter").textContent=42;</script>';
    const result = sanitizeArtifact(input, 'html');
    expect(hasScript(result)).toBe(false);
    expect(result).toContain('counter');
  });

  it('strips onclick from html artifact', () => {
    const input = '<button onclick="this.textContent=\'clicked\'">Click me</button>';
    const result = sanitizeArtifact(input, 'html');
    expect(hasEventHandler(result, 'onclick')).toBe(false);
  });
});

describe('sanitizeHtmlForSandbox, preserves scripts and handlers', () => {
  it('preserves inline <script>', () => {
    const input =
      '<div id="count">0</div><script>document.getElementById("count").textContent=1;</script>';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasScript(result)).toBe(true);
  });

  it('preserves onclick event handler', () => {
    const input = '<button onclick="this.textContent=\'clicked\'">Click</button>';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasEventHandler(result, 'onclick')).toBe(true);
  });

  it('preserves onchange event handler', () => {
    const input = '<input type="text" onchange="alert(this.value)">';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasEventHandler(result, 'onchange')).toBe(true);
  });

  it('preserves oninput event handler', () => {
    const input = '<input oninput="document.title=this.value">';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasEventHandler(result, 'oninput')).toBe(true);
  });

  it('preserves external script src (via buildSandboxSrcDoc)', () => {
    const input = '<script src="https://unpkg.com/react@18/umd/react.production.min.js"></script>';
    const result = buildSandboxSrcDoc(input);
    expect(hasScript(result)).toBe(true);
    expect(result).toContain('unpkg.com');
  });

  it('preserves <style> blocks (via buildSandboxSrcDoc)', () => {
    const input = '<style>body { background: red; }</style><p>Hello</p>';
    const result = buildSandboxSrcDoc(input);
    expect(result).toContain('<style');
    expect(result).toContain('background');
  });

  it('preserves a counter app with button + script', () => {
    const input = `
      <div id="count">0</div>
      <button onclick="increment()">+</button>
      <script>
        let n = 0;
        function increment() {
          document.getElementById('count').textContent = ++n;
        }
      </script>
    `;
    const result = sanitizeHtmlForSandbox(input);
    expect(hasScript(result)).toBe(true);
    expect(hasEventHandler(result, 'onclick')).toBe(true);
    expect(result).toContain('increment');
  });
});

describe('buildSandboxSrcDoc, keeps the ids the artifact script reads', () => {
  // The W06 re-run dashboards: `$('reset')` and `$('head')` came back null and
  // the script stopped before anything rendered.
  it('keeps ids that are also document or form property names', () => {
    const ids = ['reset', 'head', 'title', 'submit', 'forms', 'images'];
    const input = `<!doctype html><html><head><title>Ops</title></head><body>${ids
      .map((id) => `<button id="${id}" name="${id}">x</button>`)
      .join(
        '',
      )}<script>document.getElementById('reset').addEventListener('click', () => {});</script></body></html>`;
    const doc = new DOMParser().parseFromString(buildSandboxSrcDoc(input), 'text/html');
    for (const id of ids) {
      expect(doc.getElementById(id), id).not.toBeNull();
      expect(doc.getElementsByName(id).length, id).toBe(1);
    }
  });
});

describe('sanitizeHtmlForSandbox, strips sandbox-escape vectors', () => {
  it('strips <base href> (URL hijacking)', () => {
    const input = '<base href="https://evil.com/"><p>Hello</p>';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasBase(result)).toBe(false);
    expect(result).toContain('Hello');
  });

  it('strips <base target> (top-frame navigation)', () => {
    const input = '<base target="_top"><p>Safe</p>';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasBase(result)).toBe(false);
  });

  it('strips meta refresh (top-frame navigation)', () => {
    const input = '<meta http-equiv="refresh" content="0;url=https://evil.com"><p>Hi</p>';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasMetaRefresh(result)).toBe(false);
    expect(result).toContain('Hi');
  });

  it('strips meta refresh with single-quoted http-equiv', () => {
    const input = "<meta http-equiv='refresh' content='3'><p>Wait</p>";
    const result = sanitizeHtmlForSandbox(input);
    expect(hasMetaRefresh(result)).toBe(false);
  });

  it('strips meta refresh with unquoted http-equiv', () => {
    const input = '<meta http-equiv=refresh content="5"><div>loading</div>';
    const result = sanitizeHtmlForSandbox(input);
    expect(hasMetaRefresh(result)).toBe(false);
  });

  it('preserves other meta tags (charset, viewport)', () => {
    const input = [
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width">',
      '<meta http-equiv="refresh" content="0">',
      '<p>content</p>',
    ].join('');
    const result = sanitizeHtmlForSandbox(input);
    expect(hasMetaRefresh(result)).toBe(false);
    expect(result).toContain('content');
  });

  it('strips allow-same-origin from nested iframe sandbox attribute', () => {
    const input =
      '<iframe sa' + 'ndbox="allow-scripts allow-same-origin" src="about:blank"></iframe>';
    const result = sanitizeHtmlForSandbox(input);
    expect(result).not.toContain('allow-same-origin');
    // allow-scripts itself is fine and may be preserved
  });

  it('strips allow-top-navigation from nested iframe sandbox', () => {
    const input =
      '<iframe sandbox="allow-scripts allow-top-navigation" src="about:blank"></iframe>';
    const result = sanitizeHtmlForSandbox(input);
    expect(result).not.toContain('allow-top-navigation');
  });

  it('strips allow-top-navigation-by-user-activation from nested iframe sandbox', () => {
    const input =
      '<iframe sandbox="allow-scripts allow-top-navigation-by-user-activation"></iframe>';
    const result = sanitizeHtmlForSandbox(input);
    expect(result).not.toContain('allow-top-navigation-by-user-activation');
  });

  it('preserves safe nested iframe sandbox values', () => {
    const input =
      '<iframe sandbox="allow-scripts allow-forms allow-modals" src="about:blank"></iframe>';
    const result = sanitizeHtmlForSandbox(input);
    expect(result).toContain('allow-forms');
    expect(result).toContain('allow-modals');
    expect(result).not.toContain('allow-same-origin');
  });

  it('adds safe default sandbox when nested iframe has no sandbox attr', () => {
    const input = '<iframe src="about:blank"></iframe>';
    const result = sanitizeHtmlForSandbox(input);
    expect(result).toContain('sandbox=');
    expect(result).not.toContain('allow-same-origin');
    expect(result).not.toContain('allow-top-navigation');
  });
});

function refreshPragmas(html: string): number {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let count = [...doc.querySelectorAll('meta[http-equiv]')].filter(
    (meta) => meta.getAttribute('http-equiv')?.trim().toLowerCase() === 'refresh',
  ).length;
  for (const frame of doc.querySelectorAll('iframe[srcdoc]')) {
    count += refreshPragmas(frame.getAttribute('srcdoc') ?? '');
  }
  return count;
}

function parsedBody(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('meta refresh in sandbox output', () => {
  it.each([
    '<meta http-equiv="refresh" content="0;url=https://evil.com">',
    "<META HTTP-EQUIV='Refresh' CONTENT=5>",
    '<meta http-equiv=refresh content=0>',
    '<meta content="0;url=x" http-equiv = "refresh">',
    '<meta\nhttp-equiv\t=\n"refresh">',
    '<meta <meta http-equiv=refresh>after',
    'a<meta http-equiv=refresh>b<META HTTP-EQUIV=REFRESH>c',
  ])('leaves no refresh pragma for %j', (input) => {
    expect(refreshPragmas(buildSandboxSrcDoc(input))).toBe(0);
  });

  it.each([
    '<iframe srcdoc="<meta http-equiv=refresh content=0;url=https://e>"></iframe>',
    `<iframe srcdoc='<meta http-equiv="refresh" content="0;url=https://e">'></iframe>`,
    '<iframe srcdoc="&lt;meta http-equiv=&quot;Refresh&quot; content=&quot;1&quot;&gt;"></iframe>',
    `<iframe srcdoc='<iframe srcdoc="&lt;meta http-equiv=refresh content=0&gt;"></iframe>'></iframe>`,
  ])('removes the refresh pragma from a nested srcdoc in %j', (input) => {
    const out = buildSandboxSrcDoc(input);
    expect(refreshPragmas(out)).toBe(0);
    expect(parsedBody(out).querySelector('iframe[srcdoc]')).not.toBeNull();
  });

  it('never turns text inside attribute values into elements', () => {
    const input =
      '<a title="<meta http-equiv=refresh ">one</a>' +
      '<a title="><base href=//e/><iframe sandbox=allow-same-origin src=//e>">two</a>';
    const doc = parsedBody(buildSandboxSrcDoc(input));

    expect(doc.querySelector('base')).toBeNull();
    expect(doc.querySelector('iframe')).toBeNull();
    expect(doc.querySelector('body meta')).toBeNull();
    expect([...doc.querySelectorAll('a')].map((a) => a.getAttribute('title'))).toEqual([
      '<meta http-equiv=refresh',
      '><base href=//e/><iframe sandbox=allow-same-origin src=//e>',
    ]);
  });

  it('keeps markup-bearing text in an ordinary artifact as written', () => {
    const input =
      '<div title="<meta http-equiv=refresh>">x</div>' +
      '<script>const tag = "<meta http-equiv=refresh content=0>";</script>' +
      '<meta http-equiv="Content-Security-Policy" content="refresh">';
    const doc = parsedBody(buildSandboxSrcDoc(input));

    expect(doc.querySelector('div')?.getAttribute('title')).toBe('<meta http-equiv=refresh>');
    expect(doc.querySelector('body script')?.textContent).toBe(
      'const tag = "<meta http-equiv=refresh content=0>";',
    );
    expect(buildSandboxSrcDoc('<p>Hello <strong>world</strong></p>')).toContain(
      '<p>Hello <strong>world</strong></p>',
    );
  });
});

describe('hasXSSRisk', () => {
  it('detects <script> tag', () => {
    expect(hasXSSRisk('<script>alert(1)</script>')).toBe(true);
  });

  it('detects javascript: protocol', () => {
    expect(hasXSSRisk('<a href="javascript:alert(1)">x</a>')).toBe(true);
  });

  it('detects onclick= handler', () => {
    expect(hasXSSRisk('<button onclick="evil()">x</button>')).toBe(true);
  });

  it('detects onerror= handler', () => {
    expect(hasXSSRisk('<img src=x onerror=alert(1)>')).toBe(true);
  });

  it('returns false for plain safe HTML', () => {
    expect(hasXSSRisk('<p>Hello <strong>world</strong></p>')).toBe(false);
  });
});

describe('buildSandboxSrcDoc, full document input (no double-wrap)', () => {
  const FULL_DOC_COUNTER = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>body { font-family: sans-serif; padding: 1em; }</style>
</head>
<body>
  <h1 id="count">0</h1>
  <button onclick="increment()">+</button>
  <script>
    let n = 0;
    function increment() {
      document.getElementById('count').textContent = ++n;
    }
  </script>
</body>
</html>`;

  it('produces exactly one <html> tag (no double-wrap)', () => {
    const result = buildSandboxSrcDoc(FULL_DOC_COUNTER);
    const htmlMatches = result.match(/<html/gi) ?? [];
    expect(htmlMatches.length).toBe(1);
  });

  it('preserves inline <script>', () => {
    const result = buildSandboxSrcDoc(FULL_DOC_COUNTER);
    expect(hasScript(result)).toBe(true);
    expect(result).toContain('increment');
  });

  it('preserves onclick handler', () => {
    const result = buildSandboxSrcDoc(FULL_DOC_COUNTER);
    expect(hasEventHandler(result, 'onclick')).toBe(true);
  });

  it("injects the shared artifact CSP, and never names 'self'", () => {
    const result = buildSandboxSrcDoc(FULL_DOC_COUNTER);
    expect(result).toContain('Content-Security-Policy');
    expect(result).toContain("connect-src 'none'");
    expect(result).toContain("script-src 'unsafe-inline' 'unsafe-eval'");
    expect(result).not.toContain("'self'");
  });

  it('loads no image, stylesheet or font from an arbitrary https host', () => {
    const csp = extractMetaCspContent(buildSandboxSrcDoc(FULL_DOC_COUNTER));
    expect(csp).toBe(ARTIFACT_CSP_CONTENT);
    expect(csp).not.toMatch(EVERY_HOST_RESOURCE_SOURCE);
  });

  it('includes DOCTYPE', () => {
    const result = buildSandboxSrcDoc(FULL_DOC_COUNTER);
    expect(/<!doctype html>/i.test(result)).toBe(true);
  });

  it('strips <base> from full document', () => {
    const doc = `<!DOCTYPE html><html><head><base href="https://evil.com/"></head><body><p>x</p></body></html>`;
    expect(hasBase(buildSandboxSrcDoc(doc))).toBe(false);
  });

  it('strips meta refresh from full document', () => {
    const doc = `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0"></head><body><p>x</p></body></html>`;
    expect(hasMetaRefresh(buildSandboxSrcDoc(doc))).toBe(false);
  });

  it('strips allow-same-origin from nested iframe in full doc', () => {
    const doc =
      `<!DOCTYPE html><html><body><iframe sa` +
      `ndbox="allow-scripts allow-same-origin"></iframe></body></html>`;
    expect(buildSandboxSrcDoc(doc)).not.toContain('allow-same-origin');
  });
});

describe('buildSandboxSrcDoc, fragment input (wraps in shell, no double html)', () => {
  const FRAGMENT_COUNTER = `<div id="count">0</div>
<button onclick="increment()">+</button>
<script>
  let n = 0;
  function increment() {
    document.getElementById('count').textContent = ++n;
  }
</script>`;

  it('produces exactly one <html> tag', () => {
    const result = buildSandboxSrcDoc(FRAGMENT_COUNTER);
    const htmlMatches = result.match(/<html/gi) ?? [];
    expect(htmlMatches.length).toBe(1);
  });

  it('preserves inline <script>', () => {
    const result = buildSandboxSrcDoc(FRAGMENT_COUNTER);
    expect(hasScript(result)).toBe(true);
    expect(result).toContain('increment');
  });

  it('preserves onclick handler', () => {
    const result = buildSandboxSrcDoc(FRAGMENT_COUNTER);
    expect(hasEventHandler(result, 'onclick')).toBe(true);
  });

  it("injects the shared artifact CSP, and never names 'self'", () => {
    const result = buildSandboxSrcDoc(FRAGMENT_COUNTER);
    expect(result).toContain('Content-Security-Policy');
    expect(result).toContain("connect-src 'none'");
    expect(result).not.toContain("'self'");
  });

  it('includes DOCTYPE', () => {
    const result = buildSandboxSrcDoc(FRAGMENT_COUNTER);
    expect(/<!doctype html>/i.test(result)).toBe(true);
  });

  it('strips <base> from fragment', () => {
    const frag = `<base href="https://evil.com/"><p>x</p>`;
    expect(hasBase(buildSandboxSrcDoc(frag))).toBe(false);
  });

  it('strips meta refresh from fragment', () => {
    const frag = `<meta http-equiv="refresh" content="0"><p>x</p>`;
    expect(hasMetaRefresh(buildSandboxSrcDoc(frag))).toBe(false);
  });
});

describe('buildSandboxSrcDoc, addEventListener (slider) pattern', () => {
  it('preserves addEventListener in fragment', () => {
    const frag = `<input type="range" id="s" min="0" max="100">
<p id="val">50</p>
<script>
  document.getElementById('s').addEventListener('input', function() {
    document.getElementById('val').textContent = this.value;
  });
</script>`;
    const result = buildSandboxSrcDoc(frag);
    expect(hasScript(result)).toBe(true);
    expect(result).toContain('addEventListener');
  });

  it('preserves addEventListener in full document', () => {
    const doc = `<!DOCTYPE html>
<html>
<body>
  <input type="range" id="s" min="0" max="100">
  <p id="val">50</p>
  <script>
    document.getElementById('s').addEventListener('input', function() {
      document.getElementById('val').textContent = this.value;
    });
  </script>
</body>
</html>`;
    const result = buildSandboxSrcDoc(doc);
    expect(result.match(/<html/gi)?.length).toBe(1);
    expect(hasScript(result)).toBe(true);
    expect(result).toContain('addEventListener');
  });
});

import { JSDOM } from 'jsdom';

describe('buildSandboxSrcDoc, SCRIPT EXECUTION (side-effect verification)', () => {
  it('onclick counter (full doc): button.click() increments the DOM counter', () => {
    const counterDoc = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body>
  <div id="count">0</div>
  <button id="btn" onclick="increment()">+</button>
  <script>
    let n = 0;
    function increment() {
      n++;
      document.getElementById('count').textContent = String(n);
    }
  </script>
</body>
</html>`;
    const srcDoc = buildSandboxSrcDoc(counterDoc);

    expect((srcDoc.match(/<html/gi) ?? []).length).toBe(1);
    expect(hasScript(srcDoc)).toBe(true);

    const dom = new JSDOM(srcDoc, { runScripts: 'dangerously' });
    const btn = dom.window.document.getElementById('btn');
    const count = dom.window.document.getElementById('count');

    expect(count?.textContent).toBe('0');
    btn?.click();
    expect(count?.textContent).toBe('1');
    btn?.click();
    btn?.click();
    expect(count?.textContent).toBe('3');
  });

  it('onclick counter (fragment): button.click() increments the DOM counter', () => {
    const frag = `<div id="count">0</div>
<button id="btn" onclick="increment()">+</button>
<script>
  let n = 0;
  function increment() {
    n++;
    document.getElementById('count').textContent = String(n);
  }
</script>`;
    const srcDoc = buildSandboxSrcDoc(frag);
    expect((srcDoc.match(/<html/gi) ?? []).length).toBe(1);
    expect(hasScript(srcDoc)).toBe(true);

    const dom = new JSDOM(srcDoc, { runScripts: 'dangerously' });
    const btn = dom.window.document.getElementById('btn');
    const count = dom.window.document.getElementById('count');
    btn?.click();
    btn?.click();
    expect(count?.textContent).toBe('2');
  });

  it('addEventListener slider (full doc): input event updates the DOM', () => {
    const sliderDoc = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Color Picker</title></head>
<body>
  <input type="range" id="slider" min="0" max="100" value="50">
  <p id="val">Color: 50</p>
  <script>
    document.getElementById('slider').addEventListener('input', function() {
      document.getElementById('val').textContent = 'Color: ' + this.value;
    });
  </script>
</body>
</html>`;
    const srcDoc = buildSandboxSrcDoc(sliderDoc);

    expect((srcDoc.match(/<html/gi) ?? []).length).toBe(1);
    expect(hasScript(srcDoc)).toBe(true);
    expect(srcDoc).toContain('addEventListener');

    const tmpDom = new JSDOM(srcDoc);
    const scriptEl = tmpDom.window.document.querySelector('script');
    const scriptBody = scriptEl?.textContent ?? '';
    expect(scriptBody).toContain('addEventListener');
    expect(scriptBody).not.toContain('&amp;');
    expect(scriptBody).not.toContain('&lt;');

    const dom = new JSDOM(srcDoc, { runScripts: 'dangerously', pretendToBeVisual: true });
    const slider = dom.window.document.getElementById('slider') as HTMLInputElement | null;
    const val = dom.window.document.getElementById('val');

    expect(val?.textContent).toBe('Color: 50');
    if (slider) {
      slider.value = '75';
      slider.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    }
    expect(val?.textContent).toBe('Color: 75');
  });

  it('execution probe: window.__ran and window.__value set by script', () => {
    const probeDoc = `<!DOCTYPE html>
<html><body>
  <script>
    window.__ran = true;
    window.__value = 42;
  </script>
</body></html>`;
    const srcDoc = buildSandboxSrcDoc(probeDoc);

    expect(hasScript(srcDoc)).toBe(true);
    const tmpDom2 = new JSDOM(srcDoc);
    const scriptEl2 = tmpDom2.window.document.querySelector('script');
    const scriptBody = scriptEl2?.textContent ?? '';
    expect(scriptBody).toContain('window.__ran = true');
    expect(scriptBody).not.toContain('&amp;');

    const dom = new JSDOM(srcDoc, { runScripts: 'dangerously' });

    const win = dom.window as any;
    expect(win.__ran).toBe(true);
    expect(win.__value).toBe(42);
  });

  it('no-double-wrap: <script> inside <body>, not inside a nested <body>', () => {
    const fullDoc = `<!DOCTYPE html>
<html>
<head><style>body{font-family:sans-serif}</style></head>
<body>
  <h1 id="count">0</h1>
  <button id="btn" onclick="inc()">+</button>
  <script>
    let n=0;
    function inc(){ n++; document.getElementById('count').textContent=String(n); }
  </script>
</body>
</html>`;
    const srcDoc = buildSandboxSrcDoc(fullDoc);

    expect((srcDoc.match(/<html/gi) ?? []).length).toBe(1);
    const bodyIdx = srcDoc.toLowerCase().indexOf('<body');
    const scriptIdx = srcDoc.toLowerCase().indexOf('<script');
    expect(scriptIdx).toBeGreaterThan(bodyIdx);
    const bodyToEnd = srcDoc.slice(bodyIdx);
    expect((bodyToEnd.match(/<html/gi) ?? []).length).toBe(0);

    const dom = new JSDOM(srcDoc, { runScripts: 'dangerously' });
    const btn = dom.window.document.getElementById('btn');
    btn?.click();
    btn?.click();
    expect(dom.window.document.getElementById('count')?.textContent).toBe('2');
  });
});

describe('buildSandboxSrcDoc, SSR safety (DOMPurify hooks API unavailable)', () => {
  it('does not throw and returns a string when DOMPurify.addHook is missing', () => {
    const originalAddHook = DOMPurify.addHook;
    try {
      (DOMPurify as unknown as { addHook?: unknown }).addHook = undefined;
      const doc = '<!DOCTYPE html><html><body><h1>hi</h1><script>alert(1)</script></body></html>';
      expect(() => buildSandboxSrcDoc(doc)).not.toThrow();
      const out = buildSandboxSrcDoc(doc);
      expect(typeof out).toBe('string');
      expect(out).not.toContain('alert(1)');
    } finally {
      DOMPurify.addHook = originalAddHook;
    }
  });

  it('still sanitizes normally once the DOM (hooks API) is available', () => {
    const out = buildSandboxSrcDoc('<body><button id="b">x</button><script>1</script></body>');
    expect(typeof out).toBe('string');
    expect(out.toLowerCase()).toContain('<script');
  });
});

describe('sanitizeNotebookOutputHTML, a sandbox DataFrame repr reaches the page inert', () => {
  it('strips scripts, event handlers and inline styles', () => {
    const out = sanitizeNotebookOutputHTML(
      '<table style="position:fixed"><tr><td onclick="steal()">1</td></tr></table><script>steal()</script>',
    );
    expect(hasScript(out)).toBe(false);
    expect(hasEventHandler(out)).toBe(false);
    expect(out).not.toMatch(/style\s*=/i);
    expect(out).toContain('<td>1</td>');
  });

  it('keeps an inline image and drops a remote image source', () => {
    const inline = 'data:image/png;base64,iVBORw0KGgo=';
    const out = sanitizeNotebookOutputHTML(
      `<img src="${inline}" alt="plot"><img src="https://collector.example/pixel.png" alt="beacon">`,
    );
    expect(out).toContain(`src="${inline}"`);
    expect(out).not.toContain('collector.example');
    expect(out).toContain('alt="beacon"');
  });

  it('drops a paint that fetches a remote resource and keeps a local gradient reference', () => {
    const out = sanitizeNotebookOutputHTML(
      '<svg><path fill="url(https://collector.example/p.svg#g)" stroke="url(#local)" d="M0 0"></path></svg>',
    );
    expect(out).not.toContain('collector.example');
    expect(out).toContain('stroke="url(#local)"');
  });

  it('returns nothing for empty input', () => {
    expect(sanitizeNotebookOutputHTML('')).toBe('');
  });
});

describe('sanitizer, resource hints that no CSP directive governs', () => {
  const rels = (html: string) =>
    [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('link')].map((link) =>
      link.getAttribute('rel'),
    );

  it('drops every link relation that is not a stylesheet or an icon', () => {
    const hostile = [
      '<link rel="dns-prefetch" href="//d4t4.attacker.example">',
      '<link rel="preconnect" href="https://d4t4.attacker.example">',
      '<link rel="prefetch" href="https://d4t4.attacker.example/x">',
      '<link rel="prerender" href="https://d4t4.attacker.example/x">',
      '<link rel="stylesheet dns-prefetch" href="https://cdn.jsdelivr.net/a.css">',
      '<link rel="DNS-Prefetch" href="//d4t4.attacker.example">',
      '<link href="//d4t4.attacker.example">',
    ].join('');

    expect(rels(sanitizeHtmlForSandbox(`${hostile}<p>kept</p>`))).toEqual([]);
    expect(rels(buildSandboxSrcDoc(`${hostile}<p>kept</p>`))).toEqual([]);
    expect(sanitizeHtmlForSandbox(`${hostile}<p>kept</p>`)).toContain('kept');
  });

  it('keeps the stylesheets and icons a page loads from the CDN hosts', () => {
    const html =
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/a.css"><link rel="icon" href="data:,"><p>x</p>';

    expect(rels(sanitizeHtmlForSandbox(html))).toEqual(['stylesheet', 'icon']);
  });

  it('tells the artifact frame not to prefetch DNS', () => {
    expect(buildSandboxSrcDoc('<p>x</p>')).toContain(
      '<meta http-equiv="x-dns-prefetch-control" content="off">',
    );
  });
});
