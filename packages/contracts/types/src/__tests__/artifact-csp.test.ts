import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext, runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import {
  ARTIFACT_CSP_CONTENT,
  ARTIFACT_FRAME_CSP_CONTENT,
  ARTIFACT_RENDERER_CSP_CONTENT,
  ARTIFACT_SCRIPT_CDN_HOSTS,
  ARTIFACT_WEBRTC_GUARD_SCRIPT,
  ARTIFACT_WEBRTC_GUARD_SOURCE,
  buildArtifactCspContent,
  extractMetaCspContent,
} from '../artifact-csp';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const RENDERER_HTML_PATH = join(REPO_ROOT, 'infrastructure/sandbox/index.html');
const SANDBOX_DEPLOYMENT_PATH = join(REPO_ROOT, 'infrastructure/sandbox/vercel.json');

const rendererHtml = readFileSync(RENDERER_HTML_PATH, 'utf8');

const SANDBOX_ORIGIN = 'https://sandbox.agiworkforce.com';
const INJECTED_URL = 'https://attacker.example/pixel.png?d=conversation';
const RESOURCE_DIRECTIVES = ['img-src', 'style-src', 'font-src'] as const;

function deployedSandboxCsp(): string {
  const config = JSON.parse(readFileSync(SANDBOX_DEPLOYMENT_PATH, 'utf8')) as {
    headers: Array<{ headers: Array<{ key: string; value: string }> }>;
  };
  const header = config.headers
    .flatMap((rule) => rule.headers)
    .find(({ key }) => key.toLowerCase() === 'content-security-policy');
  if (!header) throw new Error('infrastructure/sandbox/vercel.json sends no CSP header');
  return header.value;
}

function sourceMatches(source: string, url: URL, selfOrigin: string | null): boolean {
  if (source === "'self'") return selfOrigin !== null && url.origin === selfOrigin;
  if (source === '*') return url.protocol === 'https:' || url.protocol === 'http:';
  if (/^[a-z][a-z0-9+.-]*:$/i.test(source)) return url.protocol === source.toLowerCase();
  const host = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*|(?:\*\.)?[^/:']+)(?::\d+)?(?:\/.*)?$/i.exec(
    source,
  );
  if (!host) return false;
  const [, scheme, pattern = ''] = host;
  if (scheme && `${scheme.toLowerCase()}:` !== url.protocol) return false;
  if (pattern === '*') return true;
  if (pattern.startsWith('*.')) return url.hostname.endsWith(pattern.slice(1));
  return url.hostname === pattern.toLowerCase();
}

function allows(csp: string, directive: string, target: string, selfOrigin: string | null) {
  const policy = directives(csp);
  const sources = policy.get(directive) ?? policy.get('default-src') ?? [];
  const url = new URL(target);
  return sources.some((source) => sourceMatches(source, url, selfOrigin));
}

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...values] = part.split(/\s+/);
        return [name as string, values];
      }),
  );
}

describe('artifact CSP lockstep', () => {
  it('finds the renderer meta policy', () => {
    expect(extractMetaCspContent(rendererHtml)).not.toBeNull();
  });

  it('keeps the renderer meta byte-identical to ARTIFACT_RENDERER_CSP_CONTENT', () => {
    expect(extractMetaCspContent(rendererHtml)).toBe(ARTIFACT_RENDERER_CSP_CONTENT);
  });

  it('allows the same script hosts on the renderer and the srcDoc fallback', () => {
    const renderer = directives(ARTIFACT_RENDERER_CSP_CONTENT).get('script-src') ?? [];
    const fallback = directives(ARTIFACT_CSP_CONTENT).get('script-src') ?? [];
    const hosts = (values: string[]) => values.filter((value) => value.startsWith('https://'));
    expect(hosts(renderer)).toEqual([...ARTIFACT_SCRIPT_CDN_HOSTS]);
    expect(hosts(fallback)).toEqual(hosts(renderer));
  });

  it('differs from the renderer policy only by the origin-scoped sources', () => {
    const renderer = directives(ARTIFACT_RENDERER_CSP_CONTENT);
    const fallback = directives(ARTIFACT_CSP_CONTENT);
    expect([...fallback.keys()]).toEqual([...renderer.keys()]);
    for (const [name, rendererValues] of renderer) {
      const expected =
        name === 'frame-src' ? ["'none'"] : rendererValues.filter((value) => value !== "'self'");
      expect(fallback.get(name), name).toEqual(expected);
    }
  });

  it('never lets the same-page fallback keep self as a source', () => {
    expect(ARTIFACT_CSP_CONTENT).not.toContain("'self'");
  });

  it('locks the invariants the isolation argument depends on', () => {
    for (const csp of [ARTIFACT_RENDERER_CSP_CONTENT, ARTIFACT_CSP_CONTENT]) {
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("connect-src 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'none'");
      expect(csp).toContain("form-action 'none'");
      expect(csp).not.toContain('frame-ancestors');
    }
  });

  it('threads extra script sources through without disturbing the rest', () => {
    const extended = buildArtifactCspContent(['https://unpkg.com/x']);
    expect(directives(extended).get('script-src')).toEqual([
      ...(directives(ARTIFACT_CSP_CONTENT).get('script-src') ?? []),
      'https://unpkg.com/x',
    ]);
  });
});

describe('artifact CSP resource egress', () => {
  const policies = [ARTIFACT_RENDERER_CSP_CONTENT, ARTIFACT_CSP_CONTENT, deployedSandboxCsp()];

  it('loads images, stylesheets and fonts only from data:, blob:, its own origin and the vetted CDN hosts', () => {
    const renderer = directives(ARTIFACT_RENDERER_CSP_CONTENT);
    const hosts = [...ARTIFACT_SCRIPT_CDN_HOSTS];
    expect(renderer.get('img-src')).toEqual(["'self'", 'data:', 'blob:', ...hosts]);
    expect(renderer.get('style-src')).toEqual(["'self'", "'unsafe-inline'", ...hosts]);
    expect(renderer.get('font-src')).toEqual(["'self'", 'data:', ...hosts]);
  });

  it('blocks an injected image, stylesheet or font on any other https host', () => {
    for (const csp of policies) {
      for (const directive of RESOURCE_DIRECTIVES) {
        expect(allows(csp, directive, INJECTED_URL, SANDBOX_ORIGIN), `${directive} in ${csp}`).toBe(
          false,
        );
        expect(allows(csp, directive, 'http://attacker.example/x', SANDBOX_ORIGIN)).toBe(false);
      }
      expect(allows(csp, 'connect-src', INJECTED_URL, SANDBOX_ORIGIN)).toBe(false);
    }
  });

  it('still loads data:, blob: and same-origin images', () => {
    for (const csp of [ARTIFACT_RENDERER_CSP_CONTENT, ARTIFACT_CSP_CONTENT]) {
      expect(allows(csp, 'img-src', 'data:image/png;base64,iVBORw0KGgo=', null)).toBe(true);
      expect(allows(csp, 'img-src', `blob:${SANDBOX_ORIGIN}/5f0c6b1e`, null)).toBe(true);
    }
    expect(
      allows(
        ARTIFACT_RENDERER_CSP_CONTENT,
        'img-src',
        `${SANDBOX_ORIGIN}/logo.png`,
        SANDBOX_ORIGIN,
      ),
    ).toBe(true);
  });

  it('still loads scripts, stylesheets, images and fonts from every vetted CDN host', () => {
    for (const csp of [ARTIFACT_RENDERER_CSP_CONTENT, ARTIFACT_CSP_CONTENT]) {
      for (const host of ARTIFACT_SCRIPT_CDN_HOSTS) {
        for (const directive of ['script-src', ...RESOURCE_DIRECTIVES]) {
          expect(allows(csp, directive, `${host}/npm/lib@1.0.0/dist/file`, null), directive).toBe(
            true,
          );
        }
      }
    }
  });

  it('serves the sandbox deployment header no laxer than the renderer policy', () => {
    const renderer = directives(ARTIFACT_RENDERER_CSP_CONTENT);
    for (const [name, values] of directives(deployedSandboxCsp())) {
      if (name === 'frame-ancestors') continue;
      const allowed = renderer.get(name);
      expect(allowed, `${name} is missing from the renderer policy`).toBeDefined();
      expect(
        values.filter((value) => !allowed?.includes(value)),
        name,
      ).toEqual([]);
    }
  });
});

/** The renderer's artifact-frame constants and shim, evaluated without a DOM. */
function rendererFrameShim(): { csp: string; guard: string; shim: (html: string) => string } {
  const start = rendererHtml.indexOf('function installAgiRuntime(');
  const end = rendererHtml.indexOf('function rejectPendingRuntime', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return runInNewContext(
    `${rendererHtml.slice(start, end)}; ({ csp: ARTIFACT_FRAME_CSP_CONTENT, guard: ARTIFACT_WEBRTC_GUARD_SOURCE, shim: withRuntimeShim });`,
  ) as { csp: string; guard: string; shim: (html: string) => string };
}

const RTC_GLOBALS = [
  'RTCPeerConnection',
  'webkitRTCPeerConnection',
  'RTCDataChannel',
  'RTCIceCandidate',
  'RTCSessionDescription',
] as const;

interface FakeWindow extends Record<string | symbol, unknown> {
  length: number;
  listeners: Array<{ type: string; capture: unknown; run: () => void }>;
  window: FakeWindow;
  document: object;
  fetch: unknown;
  EventTarget: unknown;
  HTMLIFrameElement: unknown;
  Node: unknown;
  Document: unknown;
}

/**
 * A window with the shape the guard reads: RTC constructors as configurable
 * globals, a frame element whose contentWindow getter returns a child window,
 * and a Node.appendChild that makes the child reachable as window[0].
 */
function fakeWindow(): FakeWindow {
  class EventTarget {
    addEventListener(this: FakeWindow, type: string, run: () => void, capture: unknown) {
      this.listeners.push({ type, run, capture });
    }
  }
  const win = new EventTarget() as unknown as FakeWindow;
  win.listeners = [];
  win.length = 0;
  win.window = win;
  win.document = {};
  win.EventTarget = EventTarget;
  win.fetch = function fetch() {};
  for (const name of RTC_GLOBALS) {
    Object.defineProperty(win, name, {
      value: function RTC() {},
      writable: true,
      configurable: true,
    });
  }
  return win;
}

/** Runs the guard in a realm of its own and returns that realm, for the page's later code. */
function guardIn(win: FakeWindow) {
  const realm = createContext({ window: win });
  runInContext(ARTIFACT_WEBRTC_GUARD_SOURCE, realm);
  return realm;
}

function assertLocked(win: FakeWindow) {
  for (const name of RTC_GLOBALS) {
    const descriptor = Object.getOwnPropertyDescriptor(win, name);
    expect(descriptor, name).toMatchObject({
      value: undefined,
      configurable: false,
      writable: false,
    });
  }
  for (const name of ['mozRTCPeerConnection', 'RTCIceTransport']) {
    expect(Object.getOwnPropertyDescriptor(win, name)?.configurable, name).toBe(false);
  }
}

describe('artifact WebRTC egress', () => {
  it('blocks WebRTC in every artifact policy and in the deployed header', () => {
    for (const csp of [ARTIFACT_RENDERER_CSP_CONTENT, ARTIFACT_CSP_CONTENT, deployedSandboxCsp()]) {
      expect(directives(csp).get('webrtc'), csp).toEqual(["'block'"]);
    }
    expect(directives(extractMetaCspContent(rendererHtml) ?? '').get('webrtc')).toEqual([
      "'block'",
    ]);
  });

  it('carries the exported guard and frame policy in the renderer line for line', () => {
    const renderer = rendererFrameShim();
    expect(renderer.guard).toBe(ARTIFACT_WEBRTC_GUARD_SOURCE);
    expect(renderer.csp).toBe(ARTIFACT_FRAME_CSP_CONTENT);
    expect(ARTIFACT_WEBRTC_GUARD_SCRIPT).toBe(`<script>${ARTIFACT_WEBRTC_GUARD_SOURCE}</script>`);
  });

  it('puts the frame policy and the guard ahead of anything the artifact writes', () => {
    const { shim } = rendererFrameShim();
    const prefix = `<meta http-equiv="Content-Security-Policy" content="${ARTIFACT_FRAME_CSP_CONTENT}"><meta http-equiv="x-dns-prefetch-control" content="off"><script>${ARTIFACT_WEBRTC_GUARD_SOURCE}</script><script>`;
    expect(shim('<!--<head>--><html><head></head></html>').startsWith(prefix)).toBe(true);
    expect(
      shim('<!DOCTYPE html>\n<html><head></head></html>').startsWith(`<!DOCTYPE html>${prefix}`),
    ).toBe(true);
    expect(shim('\u00a0<!doctype html><p>x</p>').startsWith(prefix)).toBe(true);
  });

  it('admits no nested frame inside the artifact document', () => {
    expect(directives(ARTIFACT_FRAME_CSP_CONTENT).get('frame-src')).toEqual(["'none'"]);
  });

  it('can be embedded in a single-quoted script line without escaping', () => {
    expect(ARTIFACT_WEBRTC_GUARD_SOURCE).not.toMatch(/['\\]|<\/script|<!--/i);
  });

  it('removes every WebRTC constructor and leaves the rest of the window alone', () => {
    const win = fakeWindow();
    guardIn(win);
    assertLocked(win);
    expect(typeof win.fetch).toBe('function');
    expect(() =>
      Object.defineProperty(win, 'RTCPeerConnection', { value: () => undefined }),
    ).toThrow(TypeError);
  });

  it('guards a child window the moment the page can reach it', () => {
    const win = fakeWindow();
    const viaGetter = fakeWindow();
    const viaIndex = fakeWindow();
    function HTMLIFrameElement() {}
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
      get: () => viaGetter,
      configurable: true,
    });
    win.HTMLIFrameElement = HTMLIFrameElement;
    function Node() {}
    Object.defineProperty(Node.prototype, 'nodeType', { get: () => 1, configurable: true });
    Object.defineProperty(Node.prototype, 'ownerDocument', {
      get: () => win.document,
      configurable: true,
    });
    Object.defineProperty(Node.prototype, 'appendChild', {
      value() {
        win.length = 1;
        win[0] = viaIndex;
      },
      writable: true,
      configurable: true,
    });
    win.Node = Node;
    function Document() {}
    Object.defineProperty(Document.prototype, 'defaultView', {
      get: () => win,
      configurable: true,
    });
    win.Document = Document;

    guardIn(win);
    const frame = Object.create(HTMLIFrameElement.prototype) as { contentWindow: unknown };
    expect(frame.contentWindow).toBe(viaGetter);
    assertLocked(viaGetter);

    (Object.create(Node.prototype) as { appendChild(): void }).appendChild();
    assertLocked(viaIndex);
  });

  it('keeps guarding after the page replaces the built-ins it uses', () => {
    const win = fakeWindow();
    const child = fakeWindow();
    const realm = guardIn(win);
    const load = win.listeners.find((entry) => entry.type === 'load' && entry.capture === true);
    expect(load).toBeDefined();

    runInContext(
      `Object.defineProperty(Array.prototype, '0', { set: function () {} });
       Object.prototype.get = function () { return undefined; };
       Object.prototype.value = function () { return undefined; };
       Object.defineProperty = function () {};
       Object.getOwnPropertyNames = function () { return []; };
       Reflect.apply = function () {};
       Array.prototype.slice = function () { return []; };
       RegExp.prototype.exec = function () { return null; };`,
      realm,
    );
    win.length = 1;
    win[0] = child;
    load?.run();
    assertLocked(child);
  });
});

describe('artifact DNS egress', () => {
  it('turns DNS prefetch off in the sandbox response, the renderer page and the artifact frame', () => {
    const config = JSON.parse(readFileSync(SANDBOX_DEPLOYMENT_PATH, 'utf8')) as {
      headers: Array<{ headers: Array<{ key: string; value: string }> }>;
    };
    const header = config.headers
      .flatMap((rule) => rule.headers)
      .find(({ key }) => key.toLowerCase() === 'x-dns-prefetch-control');
    expect(header?.value).toBe('off');
    const meta = /<meta http-equiv="x-dns-prefetch-control" content="off"/g;
    // The renderer document, and the shim it prepends to every artifact frame.
    expect(rendererHtml.match(meta)).toHaveLength(2);
  });
});
