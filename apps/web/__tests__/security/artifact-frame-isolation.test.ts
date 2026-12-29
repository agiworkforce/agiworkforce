import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import createDOMPurify from 'dompurify';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';

import { ARTIFACT_FRAME_CSP_CONTENT, ARTIFACT_WEBRTC_GUARD_SOURCE } from '@agiworkforce/types';

/**
 * S-F25, S-F117, S-F149, S-F72 (artifact half), S-F50. Every artifact used to
 * run on the renderer's one shared origin: an HTML page in a same-origin
 * nested frame, React source in the renderer document itself. Any artifact
 * could read and rewrite another's storage, call the panel artifact's AI
 * bridge, plant cookies on the parent site and navigate the renderer.
 *
 * These tests prove the shape of the renderer: the frame it builds, the
 * document it writes into that frame and the messages it accepts. That the
 * browser then gives the frame an opaque origin is covered by the browser
 * case in apps/web/e2e/artifact-card-panel.spec.ts.
 */

const RENDERER = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'infrastructure', 'sandbox', 'index.html'),
  'utf8',
);
const RENDERER_URL = 'http://localhost:3301/';
const PARENT_ORIGIN = 'http://localhost:3000';

interface Posted {
  type: string;
  [key: string]: unknown;
}

function frameShim(): (html: string) => string {
  const start = RENDERER.indexOf('function installAgiRuntime(');
  const end = RENDERER.indexOf('function rejectPendingRuntime', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return runInNewContext(`${RENDERER.slice(start, end)}; withRuntimeShim;`) as (
    html: string,
  ) => string;
}

function loadRenderer({ purifier = false }: { purifier?: boolean } = {}) {
  const posted: Posted[] = [];
  const parent = { postMessage: vi.fn((message: Posted) => posted.push(message)) };
  const dom = new JSDOM(RENDERER, {
    url: RENDERER_URL,
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole(),
    beforeParse(window) {
      Object.defineProperty(window, 'parent', { value: parent, configurable: true });
      if (purifier) {
        Object.defineProperty(window, 'DOMPurify', {
          value: createDOMPurify(window as unknown as Parameters<typeof createDOMPurify>[0]),
        });
      }
    },
  });
  const { window } = dom;
  const fromParent = (data: unknown) =>
    window.dispatchEvent(
      new window.MessageEvent('message', {
        data,
        origin: PARENT_ORIGIN,
        source: parent as unknown as Window,
      }),
    );
  const fromWindow = (source: unknown, data: unknown, origin = 'null') =>
    window.dispatchEvent(
      new window.MessageEvent('message', { data, origin, source: source as Window }),
    );
  const artifactFrame = () =>
    window.document.querySelector<HTMLIFrameElement>('#root > iframe.artifact-frame');
  return { window, posted, fromParent, fromWindow, artifactFrame };
}

/** Loads a document the way the artifact frame does, with a stand-in renderer as parent. */
function loadArtifactDocument(html: string, beforeParse?: (window: Window) => void) {
  const received: Posted[] = [];
  const renderer = { postMessage: vi.fn((message: Posted) => received.push(message)) };
  const dom = new JSDOM(frameShim()(html), {
    url: 'about:srcdoc',
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole(),
    beforeParse(window) {
      Object.defineProperty(window, 'parent', { value: renderer, configurable: true });
      beforeParse?.(window as unknown as Window);
    },
  });
  const fromRenderer = (data: unknown, source: unknown = renderer) =>
    dom.window.dispatchEvent(
      new dom.window.MessageEvent('message', { data, source: source as Window }),
    );
  return { window: dom.window, received, renderer, fromRenderer };
}

function sandboxTokens(frame: HTMLIFrameElement | null): string[] {
  return (frame?.getAttribute('sandbox') ?? '').split(/\s+/).filter(Boolean).sort();
}

const FRAME_TOKENS = ['allow-forms', 'allow-modals', 'allow-scripts'];

describe('the artifact frame has no shared origin', () => {
  it('mounts an HTML artifact in a frame sandboxed without allow-same-origin', () => {
    const { fromParent, artifactFrame } = loadRenderer();
    fromParent({
      type: 'render',
      kind: 'html',
      html: '<!doctype html><p>hi</p>',
      runScripts: true,
    });

    expect(sandboxTokens(artifactFrame())).toEqual(FRAME_TOKENS);
    expect(artifactFrame()?.getAttribute('srcdoc')).toContain('<p>hi</p>');
  });

  it('builds React in the same kind of frame and never in the renderer', () => {
    const { window, fromParent, artifactFrame } = loadRenderer();
    const source = 'export default function App() { return <p id="probe">probe</p>; }';
    fromParent({ type: 'render', kind: 'react', code: source });

    const frame = artifactFrame();
    expect(sandboxTokens(frame)).toEqual(FRAME_TOKENS);
    const srcdoc = frame?.getAttribute('srcdoc') ?? '';
    expect(srcdoc).toContain('https://unpkg.com/react@');
    expect(srcdoc).toContain('https://unpkg.com/@babel/standalone@');
    expect(srcdoc).toContain(JSON.stringify(source).replace(/</g, '\\u003c'));
    expect(srcdoc).not.toContain('<p id="probe">');
    const rendererScripts = Array.from(window.document.scripts).map((script) => script.src);
    expect(rendererScripts.filter((src) => /react|babel/.test(src))).toEqual([]);
    expect(window.document.getElementById('react-root')).toBeNull();
  });

  it('exposes no runtime bridge or AI runtime on the renderer window', () => {
    const { window } = loadRenderer();
    expect('__agiRuntimeBridge' in window).toBe(false);
    expect('agi' in window).toBe(false);
    expect(RENDERER).not.toContain('__agiRuntimeBridge');
    expect(RENDERER).not.toMatch(/innerHTML\s*=\s*String\(payload\.html/);
  });

  it('never falls back to putting artifact markup into the renderer document', () => {
    const { window, fromParent, artifactFrame } = loadRenderer();
    fromParent({
      type: 'render',
      kind: 'html',
      html: '<!doctype html><button id="go">Go</button>',
      runScripts: true,
    });
    artifactFrame()?.dispatchEvent(new window.Event('load'));
    window.document.dispatchEvent(
      Object.assign(new window.Event('securitypolicyviolation'), {
        effectiveDirective: 'frame-src',
      }),
    );
    expect(window.document.getElementById('go')).toBeNull();
  });

  it('draws markup-only HTML in the renderer only after sanitizing it', () => {
    const sanitized = loadRenderer({ purifier: true });
    sanitized.fromParent({
      type: 'render',
      kind: 'html',
      runScripts: false,
      html: '<button id="go">Go</button><img id="pic" src="data:," onerror="parent.hit = 1"><script>parent.hit = 2</script>',
    });
    const doc = sanitized.window.document;
    expect(doc.getElementById('go')).not.toBeNull();
    expect(doc.getElementById('pic')?.getAttribute('onerror')).toBeNull();
    expect(doc.querySelector('#root script')).toBeNull();

    const unsanitized = loadRenderer();
    unsanitized.fromParent({
      type: 'render',
      kind: 'html',
      runScripts: false,
      html: '<button id="go">Go</button>',
    });
    expect(unsanitized.window.document.getElementById('go')).toBeNull();
    expect(unsanitized.window.document.getElementById('error')?.textContent).toContain(
      'sanitizer unavailable',
    );
  });
});

describe('the runtime guard cannot be skipped by the page', () => {
  it('runs the frame policy, the WebRTC guard and the runtime before any page script', () => {
    const page =
      '<!--<head>--><html><head><script>window.seen = [typeof agi, typeof RTCPeerConnection];</script></head><body></body></html>';
    const { window } = loadArtifactDocument(page, (frame) => {
      Object.defineProperty(frame, 'RTCPeerConnection', {
        value: function RTCPeerConnection() {},
        writable: true,
        configurable: true,
      });
    });
    const doc = window.document;

    expect(doc.scripts[0]?.textContent).toBe(ARTIFACT_WEBRTC_GUARD_SOURCE);
    const policy = doc.querySelector('head > meta[http-equiv="Content-Security-Policy"]');
    expect(policy?.getAttribute('content')).toBe(ARTIFACT_FRAME_CSP_CONTENT);
    expect((window as unknown as { seen: string[] }).seen).toEqual(['object', 'undefined']);
  });

  it('keeps a leading doctype first so the page stays in standards mode', () => {
    const { window } = loadArtifactDocument(
      '<!DOCTYPE html>\n<html><head></head><body></body></html>',
    );
    expect(window.document.compatMode).toBe('CSS1Compat');
    expect(window.document.scripts[0]?.textContent).toBe(ARTIFACT_WEBRTC_GUARD_SOURCE);
  });

  it('guards a frame the page creates before the page can read it', () => {
    const page = `<!doctype html><body><script>
      document.body.appendChild(document.createElement('iframe'));
      window.childDescriptor = Object.getOwnPropertyDescriptor(window[0], 'RTCPeerConnection');
      const host = document.createElement('div');
      document.body.appendChild(host);
      const frame = document.createElement('iframe');
      host.attachShadow({ mode: 'closed' }).appendChild(frame);
      window.shadowDescriptor = Object.getOwnPropertyDescriptor(frame.contentWindow, 'RTCPeerConnection');
    </script></body>`;
    const { window } = loadArtifactDocument(page);
    const seen = window as unknown as Record<string, PropertyDescriptor | undefined>;
    expect(seen['childDescriptor']).toMatchObject({ value: undefined, configurable: false });
    expect(seen['shadowDescriptor']).toMatchObject({ value: undefined, configurable: false });
  });
});

describe('the AI runtime is reached only by message, only from the artifact frame', () => {
  it('forwards a request from its artifact frame and answers that window alone', () => {
    const { fromParent, fromWindow, posted, artifactFrame } = loadRenderer();
    fromParent({
      type: 'render',
      kind: 'html',
      html: '<p>app</p>',
      runScripts: true,
      runtime: true,
    });
    const frameWindow = artifactFrame()?.contentWindow;
    expect(frameWindow).toBeTruthy();
    const answered = vi.spyOn(frameWindow!, 'postMessage');
    const request = { op: 'storage.get', key: 'k', shared: false };

    fromWindow(frameWindow, { type: 'agi-runtime-request', id: 'agi-1', request });
    const forwarded = posted.find((message) => message.type === 'runtime-request');
    expect(forwarded).toEqual({ type: 'runtime-request', id: 'runtime-1', request });

    fromParent({ type: 'runtime-response', id: 'runtime-1', ok: true, value: 'v' });
    expect(answered).toHaveBeenCalledWith(
      { type: 'agi-runtime-response', id: 'agi-1', ok: true, value: 'v' },
      '*',
    );
  });

  it('ignores a request from any other window, or from the frame on a real origin', () => {
    const { window, fromParent, fromWindow, posted, artifactFrame } = loadRenderer();
    fromParent({
      type: 'render',
      kind: 'html',
      html: '<p>app</p>',
      runScripts: true,
      runtime: true,
    });
    const request = { type: 'agi-runtime-request', id: 'agi-1', request: { op: 'complete' } };
    const sibling = new JSDOM('').window;

    fromWindow(sibling, request);
    fromWindow(window, request);
    fromWindow(artifactFrame()?.contentWindow, request, new URL(RENDERER_URL).origin);

    expect(posted.filter((message) => message.type === 'runtime-request')).toEqual([]);
  });

  it('refuses the frame when the parent did not turn the runtime on', () => {
    const { fromParent, fromWindow, posted, artifactFrame } = loadRenderer();
    fromParent({ type: 'render', kind: 'html', html: '<p>app</p>', runScripts: true });
    const frameWindow = artifactFrame()?.contentWindow;
    const answered = vi.spyOn(frameWindow!, 'postMessage');

    fromWindow(frameWindow, {
      type: 'agi-runtime-request',
      id: 'agi-1',
      request: { op: 'complete' },
    });

    expect(posted.filter((message) => message.type === 'runtime-request')).toEqual([]);
    expect(answered).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'agi-runtime-response', id: 'agi-1', ok: false }),
      '*',
    );
  });

  it('gives the page an agi that posts to its parent and hears only its parent', async () => {
    const { window, received, fromRenderer } = loadArtifactDocument('<!doctype html><p>app</p>');
    const agi = (window as unknown as { agi: { storage: { get(key: string): Promise<unknown> } } })
      .agi;

    const value = agi.storage.get('greeting');
    const [request] = received.filter((message) => message.type === 'agi-runtime-request');
    expect(request).toMatchObject({ request: { op: 'storage.get', key: 'greeting' } });

    fromRenderer(
      { type: 'agi-runtime-response', id: request?.['id'], ok: true, value: 'forged' },
      {},
    );
    fromRenderer({ type: 'agi-runtime-response', id: request?.['id'], ok: true, value: 'hello' });
    await expect(value).resolves.toBe('hello');
  });

  it('gives each artifact document its own in-memory storage', () => {
    const first = loadArtifactDocument('<!doctype html><p>a</p>').window;
    first.localStorage.setItem('notes', 'secret');
    (first.sessionStorage as unknown as Record<string, string>)['draft'] = 'x';
    expect(first.localStorage.getItem('notes')).toBe('secret');
    expect(Object.keys(first.localStorage)).toEqual(['notes']);
    expect(first.sessionStorage.getItem('draft')).toBe('x');

    const second = loadArtifactDocument('<!doctype html><p>b</p>').window;
    expect(second.localStorage.getItem('notes')).toBeNull();
    expect(second.localStorage).not.toBe(first.localStorage);
  });
});

describe('the element picker runs inside the artifact frame', () => {
  it('picks instead of operating, and only when the renderer switches it on', () => {
    const page = '<!doctype html><main><button id="go" type="button">Go now</button></main>';
    const { window, received, fromRenderer } = loadArtifactDocument(page);
    const button = window.document.getElementById('go')!;
    const operated = vi.fn();
    button.addEventListener('click', operated);

    fromRenderer({ type: 'agi-picker', active: true }, {});
    button.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(operated).toHaveBeenCalledOnce();

    fromRenderer({ type: 'agi-picker', active: true });
    button.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(operated).toHaveBeenCalledOnce();
    expect(received.find((message) => message.type === 'picker-selection')).toMatchObject({
      selection: { selector: 'button#go', text: 'Go now' },
    });
  });

  it('still picks in the renderer for markup-only HTML it sanitized and drew itself', () => {
    const { window, fromParent, posted } = loadRenderer({ purifier: true });
    fromParent({
      type: 'render',
      kind: 'html',
      runScripts: false,
      html: '<main><p class="lead intro">Hello</p></main>',
    });
    fromParent({ type: 'picker', active: true });
    window.document
      .querySelector('p')
      ?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(posted.find((message) => message.type === 'picker-selection')).toMatchObject({
      selection: { selector: 'main > p.lead.intro', text: 'Hello' },
    });
  });

  it('forwards a frame selection only while picking, checked and clipped', () => {
    const { fromParent, fromWindow, posted, artifactFrame } = loadRenderer();
    fromParent({ type: 'render', kind: 'html', html: '<p>app</p>', runScripts: true });
    const frameWindow = artifactFrame()?.contentWindow;
    const selection = {
      selector: 'p'.repeat(900),
      text: 'app',
      html: '<p>app</p>',
      rect: { x: 1, y: 2, width: 3, height: 4 },
    };

    fromWindow(frameWindow, { type: 'picker-selection', selection });
    expect(posted.filter((message) => message.type === 'picker-selection')).toEqual([]);

    fromParent({ type: 'picker', active: true });
    fromWindow(frameWindow, { type: 'picker-selection', selection: { ...selection, rect: 'big' } });
    fromWindow(frameWindow, { type: 'picker-selection', selection });
    const forwarded = posted.filter((message) => message.type === 'picker-selection');
    expect(forwarded).toHaveLength(1);
    expect((forwarded[0]?.['selection'] as { selector: string }).selector.length).toBe(300);
  });
});

describe('a React render error is relayed once, and only for a React frame', () => {
  it('reports the first error from the React frame and nothing from an HTML frame', () => {
    const html = loadRenderer();
    html.fromParent({ type: 'render', kind: 'html', html: '<p>x</p>', runScripts: true });
    html.fromWindow(html.artifactFrame()?.contentWindow, {
      type: 'agi-artifact-render-error',
      message: 'forged',
    });
    expect(html.posted.filter((message) => message.type === 'render-error')).toEqual([]);

    const react = loadRenderer();
    react.fromParent({ type: 'render', kind: 'react', code: 'export default 5;' });
    const frameWindow = react.artifactFrame()?.contentWindow;
    react.fromWindow(frameWindow, { type: 'agi-artifact-render-error', message: 'first' });
    react.fromWindow(frameWindow, { type: 'agi-artifact-render-error', message: 'second' });
    expect(react.posted.filter((message) => message.type === 'render-error')).toEqual([
      { type: 'render-error', error: 'first' },
    ]);
  });
});

/**
 * Seen in Chromium on 2026-12-29: `frame-src 'none'` does not stop a `srcdoc`
 * or a `javascript:` child, and each is a realm of its own that the outer guard
 * cannot reach, so the child has to start with the guard itself.
 */
describe('a window an artifact makes inside itself (S-F50)', () => {
  const GUARD_LINES = `<!DOCTYPE html><script>${ARTIFACT_WEBRTC_GUARD_SOURCE}</script>`;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('starts every srcdoc child with the guard, however it got there', async () => {
    const { window } = loadArtifactDocument(
      '<body><iframe id="parsed" srcdoc="<p>one</p>"></iframe></body>',
    );
    const { document } = window;
    const made = document.createElement('iframe');
    made.srcdoc = '<p>two</p>';
    document.body.append(made);
    const shadow = document.createElement('div').attachShadow({ mode: 'closed' });
    document.body.append(shadow.host);
    const hidden = document.createElement('iframe');
    shadow.append(hidden);
    await settle();
    hidden.setAttribute('srcdoc', '<p>three</p>');
    await settle();

    const parsed = document.getElementById('parsed') as HTMLIFrameElement;
    expect(parsed.getAttribute('srcdoc')).toBe(`${GUARD_LINES}<p>one</p>`);
    expect(made.getAttribute('srcdoc')).toBe(`${GUARD_LINES}<p>two</p>`);
    expect(hidden.getAttribute('srcdoc')).toBe(`${GUARD_LINES}<p>three</p>`);
  });

  it('makes no shadow root that a clone would copy, whatever the artifact asks', () => {
    const asked: Array<ShadowRootInit & { clonable?: boolean }> = [];
    const { window } = loadArtifactDocument('<body></body>', (own) => {
      const elements = (own as unknown as { Element: typeof Element }).Element.prototype;
      const native = elements.attachShadow;
      elements.attachShadow = function (init) {
        asked.push(init);
        return native.call(this, init);
      };
    });
    const attach = (init: unknown) =>
      window.document.createElement('div').attachShadow(init as ShadowRootInit);

    const shadow = attach({ mode: 'open', delegatesFocus: true, clonable: true });
    let reads = 0;
    attach({
      mode: 'closed',
      get clonable() {
        reads += 1;
        return true;
      },
    });

    expect(shadow.mode).toBe('open');
    expect(asked).toEqual([
      { mode: 'open', delegatesFocus: true, clonable: false },
      { mode: 'closed', clonable: false },
    ]);
    expect(reads).toBe(0);
    expect(() => attach(undefined)).toThrow();
  });

  it('removes a child at a script address and leaves an empty one alone', async () => {
    const { window } = loadArtifactDocument(
      '<body><iframe id="script" src="java&#10;script:void 0"></iframe><iframe id="empty"></iframe></body>',
    );
    await settle();

    expect(window.document.getElementById('script')).toBeNull();
    expect(window.document.getElementById('empty')).not.toBeNull();
  });

  it('keeps closed shadow roots out of the markup, where no script could see a child', async () => {
    const root = '<template shadowRootMode="closed"><iframe srcdoc="x"></iframe></template>';
    expect(frameShim()(`<div>${root}</div>`).toLowerCase()).not.toContain(
      '<template shadowrootmode',
    );

    const { window } = loadArtifactDocument('<body><iframe id="child"></iframe></body>');
    const child = window.document.getElementById('child') as HTMLIFrameElement;
    child.setAttribute('srcdoc', root);
    await settle();
    expect(child.getAttribute('srcdoc')).toBe('');
  });
});
