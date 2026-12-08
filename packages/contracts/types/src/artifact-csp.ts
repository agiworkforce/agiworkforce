/**
 * Canonical Content-Security-Policy for rendered artifacts.
 *
 * Three surfaces enforce this policy and must never drift apart: the dedicated
 * cross-origin renderer (`infrastructure/sandbox/index.html`, whose meta tag is
 * also replayed as a header by the desktop artifact scheme), and the same-page
 * `srcDoc` fallbacks in `apps/web` and `@agiworkforce/unified-chat`. They all
 * derive from this module so the isolation argument's "identical policy" claim
 * stays true by construction.
 *
 * @module artifact-csp
 * @packageDocumentation
 */

export const ARTIFACT_SCRIPT_CDN_HOSTS = [
  'https://unpkg.com',
  'https://cdn.jsdelivr.net',
  'https://cdnjs.cloudflare.com',
  'https://esm.sh',
] as const;

export const ARTIFACT_WEBRTC_CSP_DIRECTIVE = "webrtc 'block'";

function artifactCspDirectives(ownOrigin: boolean, extraScriptSources: readonly string[]): string {
  const self = ownOrigin ? ["'self'"] : [];
  return [
    "default-src 'none'",
    `script-src ${[
      ...self,
      "'unsafe-inline'",
      "'unsafe-eval'",
      ...ARTIFACT_SCRIPT_CDN_HOSTS,
      ...extraScriptSources,
    ].join(' ')}`,
    `style-src ${[...self, "'unsafe-inline'", ...ARTIFACT_SCRIPT_CDN_HOSTS].join(' ')}`,
    `img-src ${[...self, 'data:', 'blob:', ...ARTIFACT_SCRIPT_CDN_HOSTS].join(' ')}`,
    `font-src ${[...self, 'data:', ...ARTIFACT_SCRIPT_CDN_HOSTS].join(' ')}`,
    'media-src data: blob:',
    "connect-src 'none'",
    // The renderer mounts artifacts in a nested `<iframe srcdoc>`; `about:srcdoc`
    // is matched against `frame-src` as `'self'`, and inherits this policy.
    `frame-src ${ownOrigin ? "'self'" : "'none'"}`,
    "child-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    // connect-src does not govern ICE candidate gathering, so STUN and TURN
    // lookups would reach any host without this. Engines that ignore it still
    // get ARTIFACT_WEBRTC_GUARD_SOURCE.
    ARTIFACT_WEBRTC_CSP_DIRECTIVE,
  ].join('; ');
}

export function buildArtifactCspContent(extraScriptSources: readonly string[] = []): string {
  return artifactCspDirectives(false, extraScriptSources);
}

export const ARTIFACT_CSP_CONTENT = buildArtifactCspContent();

export const ARTIFACT_RENDERER_CSP_CONTENT = artifactCspDirectives(true, []);

/**
 * The extra policy an artifact's own document carries on top of the inherited
 * one. A nested frame would be a fresh realm whose WebRTC constructors the
 * guard below never saw.
 */
export const ARTIFACT_FRAME_CSP_CONTENT = "frame-src 'none'";

/**
 * Script that must run in an artifact document before any artifact script.
 *
 * It removes every WebRTC constructor from the window, so ICE gathering cannot
 * carry data to a STUN or TURN host in an engine that ignores `webrtc 'block'`.
 * A same-origin child document (an `about:blank` frame, which no `frame-src`
 * blocks) is a fresh realm with its own constructors, so the script also guards
 * every child window the moment it becomes reachable: through the frame
 * element getters, after each DOM insertion API returns, on every load event,
 * and from a mutation observer. It keeps its own references to the built-ins it
 * calls, so an artifact that replaces them later cannot switch it off.
 *
 * The renderer (`infrastructure/sandbox/index.html`) repeats this text line for
 * line; `artifact-csp.test.ts` keeps the two identical. It must never contain a
 * single quote, a backslash or a closing script tag.
 */
export const ARTIFACT_WEBRTC_GUARD_SOURCE = [
  '(function () {',
  '  "use strict";',
  '  var root = window;',
  '  var MARK = Symbol("agi-webrtc-guard");',
  '  var LOCKED = [',
  '    "RTCPeerConnection",',
  '    "webkitRTCPeerConnection",',
  '    "mozRTCPeerConnection",',
  '    "RTCDataChannel",',
  '    "RTCIceTransport"',
  '  ];',
  '  var RTC_PREFIXES = ["RTC", "webkitRTC", "mozRTC"];',
  '  var FRAME_ELEMENTS = [',
  '    "HTMLIFrameElement",',
  '    "HTMLFrameElement",',
  '    "HTMLObjectElement",',
  '    "HTMLEmbedElement"',
  '  ];',
  '  var INSERTING_METHODS = [',
  '    ["Node", "appendChild", "insertBefore", "replaceChild"],',
  '    [',
  '      "Element",',
  '      "append",',
  '      "prepend",',
  '      "before",',
  '      "after",',
  '      "replaceWith",',
  '      "replaceChildren",',
  '      "insertAdjacentElement",',
  '      "insertAdjacentHTML",',
  '      "setHTMLUnsafe"',
  '    ],',
  '    ["CharacterData", "before", "after", "replaceWith"],',
  '    ["DocumentType", "before", "after", "replaceWith"],',
  '    ["Document", "append", "prepend", "replaceChildren", "write", "writeln", "execCommand"],',
  '    ["DocumentFragment", "append", "prepend", "replaceChildren"],',
  '    ["ShadowRoot", "setHTMLUnsafe"],',
  '    ["Range", "insertNode", "surroundContents"]',
  '  ];',
  '  var INSERTING_SETTERS = [',
  '    ["Element", "innerHTML", "outerHTML"],',
  '    ["ShadowRoot", "innerHTML"]',
  '  ];',
  '  var apply = Reflect.apply;',
  '  var defineProperty = Object.defineProperty;',
  '  var getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;',
  '  var getOwnPropertyNames = Object.getOwnPropertyNames;',
  '  var getPrototypeOf = Object.getPrototypeOf;',
  '  function interfacePrototype(win, name) {',
  '    try {',
  '      var constructor = win[name];',
  '      return constructor ? constructor.prototype : null;',
  '    } catch (error) {',
  '      return null;',
  '    }',
  '  }',
  '  function nativeGetter(proto, name) {',
  '    for (var current = proto; current; current = getPrototypeOf(current)) {',
  '      var descriptor = getOwnPropertyDescriptor(current, name);',
  '      if (descriptor) return typeof descriptor.get === "function" ? descriptor.get : null;',
  '    }',
  '    return null;',
  '  }',
  '  function nativeMethod(proto, name) {',
  '    var descriptor = proto ? getOwnPropertyDescriptor(proto, name) : null;',
  '    return descriptor && typeof descriptor.value === "function" ? descriptor.value : null;',
  '  }',
  '  var addListener = nativeMethod(interfacePrototype(root, "EventTarget"), "addEventListener");',
  '  var Observer = root.MutationObserver;',
  '  var observe = nativeMethod(interfacePrototype(root, "MutationObserver"), "observe");',
  '  var nodeTypeOf = nativeGetter(interfacePrototype(root, "Node"), "nodeType");',
  '  var ownerDocumentOf = nativeGetter(interfacePrototype(root, "Node"), "ownerDocument");',
  '  var defaultViewOf = nativeGetter(interfacePrototype(root, "Document"), "defaultView");',
  '  var startContainerOf = nativeGetter(interfacePrototype(root, "Range"), "startContainer");',
  '  function read(getter, target) {',
  '    try {',
  '      return getter ? apply(getter, target, []) : null;',
  '    } catch (error) {',
  '      return null;',
  '    }',
  '  }',
  '  function viewOfDocument(doc) {',
  '    return doc ? read(defaultViewOf, doc) : null;',
  '  }',
  '  function viewOfNode(node) {',
  '    var container = read(startContainerOf, node) || node;',
  '    var doc = read(nodeTypeOf, container) === 9 ? container : read(ownerDocumentOf, container);',
  '    return viewOfDocument(doc);',
  '  }',
  '  function sweep(win) {',
  '    var count = 0;',
  '    try {',
  '      count = win ? win.length : 0;',
  '    } catch (error) {',
  '      return;',
  '    }',
  '    for (var index = 0; index < count; index += 1) {',
  '      try {',
  '        guard(win[index]);',
  '      } catch (error) {',
  '        continue;',
  '      }',
  '    }',
  '  }',
  '  function isRtcName(name) {',
  '    if (typeof name !== "string") return false;',
  '    for (var prefix = 0; prefix < RTC_PREFIXES.length; prefix += 1) {',
  '      var expected = RTC_PREFIXES[prefix];',
  '      var matches = name.length >= expected.length;',
  '      for (var at = 0; matches && at < expected.length; at += 1) {',
  '        if (name[at] !== expected[at]) matches = false;',
  '      }',
  '      if (matches) return true;',
  '    }',
  '    return false;',
  '  }',
  '  function lockName(win, name) {',
  '    try {',
  '      delete win[name];',
  '      defineProperty(win, name, {',
  '        __proto__: null,',
  '        value: undefined,',
  '        writable: false,',
  '        enumerable: false,',
  '        configurable: false',
  '      });',
  '    } catch (error) {',
  '      return;',
  '    }',
  '  }',
  '  function lockGlobals(win) {',
  '    for (var fixed = 0; fixed < LOCKED.length; fixed += 1) lockName(win, LOCKED[fixed]);',
  '    var own;',
  '    try {',
  '      own = getOwnPropertyNames(win);',
  '    } catch (error) {',
  '      return;',
  '    }',
  '    for (var index = 0; index < own.length; index += 1) {',
  '      if (isRtcName(own[index])) lockName(win, own[index]);',
  '    }',
  '  }',
  '  function wrapGetter(proto, name, returnsDocument) {',
  '    var descriptor = proto ? getOwnPropertyDescriptor(proto, name) : null;',
  '    if (!descriptor || typeof descriptor.get !== "function" || !descriptor.configurable) return;',
  '    var original = descriptor.get;',
  '    defineProperty(proto, name, {',
  '      __proto__: null,',
  '      configurable: true,',
  '      enumerable: descriptor.enumerable,',
  '      get: function () {',
  '        var value = apply(original, this, []);',
  '        if (value) guard(returnsDocument ? viewOfDocument(value) : value);',
  '        return value;',
  '      }',
  '    });',
  '  }',
  '  function wrapMethod(proto, name, after) {',
  '    var descriptor = proto ? getOwnPropertyDescriptor(proto, name) : null;',
  '    if (!descriptor || typeof descriptor.value !== "function" || !descriptor.configurable) return;',
  '    var original = descriptor.value;',
  '    defineProperty(proto, name, {',
  '      __proto__: null,',
  '      configurable: true,',
  '      enumerable: descriptor.enumerable,',
  '      writable: true,',
  '      value: function () {',
  '        var result;',
  '        try {',
  '          result = apply(original, this, arguments);',
  '        } finally {',
  '          after(this, result);',
  '        }',
  '        return result;',
  '      }',
  '    });',
  '  }',
  '  function wrapSetter(proto, name) {',
  '    var descriptor = proto ? getOwnPropertyDescriptor(proto, name) : null;',
  '    if (!descriptor || typeof descriptor.set !== "function" || !descriptor.configurable) return;',
  '    var original = descriptor.set;',
  '    defineProperty(proto, name, {',
  '      __proto__: null,',
  '      configurable: true,',
  '      enumerable: descriptor.enumerable,',
  '      get: descriptor.get,',
  '      set: function (value) {',
  '        try {',
  '          apply(original, this, [value]);',
  '        } finally {',
  '          sweep(viewOfNode(this));',
  '        }',
  '      }',
  '    });',
  '  }',
  '  function sweepAfter(target) {',
  '    sweep(viewOfNode(target));',
  '  }',
  '  function guardReturnedDocument(target, doc) {',
  '    guard(viewOfDocument(doc));',
  '  }',
  '  function guard(win) {',
  '    if (!win) return;',
  '    try {',
  '      if (win[MARK] === true) return;',
  '      defineProperty(win, MARK, { __proto__: null, value: true });',
  '    } catch (error) {',
  '      return;',
  '    }',
  '    lockGlobals(win);',
  '    for (var frame = 0; frame < FRAME_ELEMENTS.length; frame += 1) {',
  '      var frameProto = interfacePrototype(win, FRAME_ELEMENTS[frame]);',
  '      try {',
  '        wrapGetter(frameProto, "contentWindow", false);',
  '        wrapGetter(frameProto, "contentDocument", true);',
  '        wrapMethod(frameProto, "getSVGDocument", guardReturnedDocument);',
  '      } catch (error) {',
  '        continue;',
  '      }',
  '    }',
  '    for (var owner = 0; owner < INSERTING_METHODS.length; owner += 1) {',
  '      var methodProto = interfacePrototype(win, INSERTING_METHODS[owner][0]);',
  '      for (var method = 1; method < INSERTING_METHODS[owner].length; method += 1) {',
  '        try {',
  '          wrapMethod(methodProto, INSERTING_METHODS[owner][method], sweepAfter);',
  '        } catch (error) {',
  '          continue;',
  '        }',
  '      }',
  '    }',
  '    for (var setterOwner = 0; setterOwner < INSERTING_SETTERS.length; setterOwner += 1) {',
  '      var setterProto = interfacePrototype(win, INSERTING_SETTERS[setterOwner][0]);',
  '      for (var setter = 1; setter < INSERTING_SETTERS[setterOwner].length; setter += 1) {',
  '        try {',
  '          wrapSetter(setterProto, INSERTING_SETTERS[setterOwner][setter]);',
  '        } catch (error) {',
  '          continue;',
  '        }',
  '      }',
  '    }',
  '    try {',
  '      if (addListener)',
  '        apply(addListener, win, [',
  '          "load",',
  '          function () {',
  '            sweep(win);',
  '          },',
  '          true',
  '        ]);',
  '    } catch (error) {',
  '      sweep(win);',
  '    }',
  '    try {',
  '      if (Observer && observe)',
  '        apply(',
  '          observe,',
  '          new Observer(function () {',
  '            sweep(win);',
  '          }),',
  '          [win.document, { __proto__: null, childList: true, subtree: true }]',
  '        );',
  '    } catch (error) {',
  '      sweep(win);',
  '    }',
  '    sweep(win);',
  '  }',
  '  guard(root);',
  '})();',
].join('\n');

export const ARTIFACT_WEBRTC_GUARD_SCRIPT = `<script>${ARTIFACT_WEBRTC_GUARD_SOURCE}</script>`;

export function extractMetaCspContent(html: string): string | null {
  const meta = html
    .match(/<meta\b[^>]*>/gi)
    ?.find((tag) => /http-equiv\s*=\s*["']Content-Security-Policy["']/i.test(tag));
  const content = meta?.match(/content\s*=\s*"([^"]*)"/i)?.[1];
  if (content === undefined) return null;
  return content.replace(/\s+/g, ' ').trim();
}
