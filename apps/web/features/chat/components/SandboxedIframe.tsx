'use client';

import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  useSyncExternalStore,
} from 'react';
import { useTheme } from 'next-themes';

import {
  ARTIFACT_CSP_CONTENT,
  ARTIFACT_WEBRTC_GUARD_SCRIPT,
  parseArtifactRuntimeError,
  withoutDeclarativeShadowRoots,
  type ArtifactRuntimeError,
} from '@agiworkforce/types';

import {
  findOpeningTags,
  insertAfterOpeningTag,
} from '@agiworkforce/unified-chat/artifact-sandbox';

import {
  getSandboxOrigin,
  isFromSandbox,
  parseArtifactRuntimeRequest,
  parsePickerSelection,
  parseRuntimeRequestId,
  postPickerModeToSandbox,
  postRenderToSandbox,
  postRuntimeResponseToSandbox,
  type ArtifactPickerSelection,
  type ArtifactRenderPayload,
  type ArtifactRuntimeHost,
  type SandboxIncomingMessage,
} from '@/lib/artifact-sandbox';

const subscribeClient = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

const SANDBOX_CONNECT_TIMEOUT_MS = 3000;
const SANDBOX_DOCUMENT_TIMEOUT_MS = 15_000;

export const ARTIFACT_RENDER_FAILURE_MESSAGE =
  'The preview could not start. Review the source or try again.';

const RUNTIME_UNAVAILABLE_MESSAGE =
  'AI and saved data are available once this app is published and opened by a signed-in viewer.';
const RUNTIME_REQUEST_UNSUPPORTED_MESSAGE = 'This app sent a request the page cannot run.';
const RUNTIME_REQUEST_FAILED_MESSAGE = 'The request failed. Try again.';

const FALLBACK_MESSAGE_MARKER = '__agiArtifactSandbox';

const FALLBACK_ERROR_REPORTER = `<script>
(function () {
  var reported = false;
  function report(message) {
    if (reported) return;
    reported = true;
    try {
      parent.postMessage(
        { ${FALLBACK_MESSAGE_MARKER}: true, type: 'render-error', error: String(message).slice(0, 500) },
        '*'
      );
    } catch (e) {
      return;
    }
  }
  window.addEventListener(
    'error',
    function (event) {
      var target = event && event.target;
      if (target && target !== window && target.tagName) {
        if (String(target.tagName).toUpperCase() === 'SCRIPT') {
          report('Failed to load script: ' + (target.src || 'inline script'));
        }
        return;
      }
      report((event && (event.message || event.error)) || 'Script error');
    },
    true
  );
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason;
    report((reason && reason.message) || reason || 'Unhandled promise rejection');
  });
})();
</script>`;

const SCRIPT_OPEN_LENGTH = '<script'.length;
const SCRIPT_SRC_ATTRIBUTE = /\bsrc\s*=/;
const SCRIPT_CLOSE = /<\/script>/gi;

function hasInlineScript(srcDoc: string): boolean {
  for (const { start, end } of findOpeningTags(srcDoc, 'script')) {
    if (SCRIPT_SRC_ATTRIBUTE.test(srcDoc.slice(start + SCRIPT_OPEN_LENGTH, end - 1))) continue;
    SCRIPT_CLOSE.lastIndex = end;
    return SCRIPT_CLOSE.test(srcDoc);
  }
  return false;
}

const TAG_OPEN = /<[a-z]/gi;
const EVENT_ATTRIBUTE = /[\s/"']on[a-z]+\s*=/i;
const URL_ATTRIBUTE_BEFORE_VALUE = /(?:href|src|action)\s*=\s*$/i;
const UNQUOTED_SCRIPT_URL = /(?:href|src|action)\s*=\s*javascript:/i;
const SCRIPT_URL = /^\s*javascript:/i;
const SCRIPT_URL_WINDOW = 32;

/** An `onclick` or a `javascript:` link is a script too, and is blocked the same way. */
function hasScriptAttribute(srcDoc: string): boolean {
  TAG_OPEN.lastIndex = 0;
  for (let tag = TAG_OPEN.exec(srcDoc); tag; tag = TAG_OPEN.exec(srcDoc)) {
    let outsideValues = '';
    let quote = '';
    let index = tag.index + 1;
    for (; index < srcDoc.length; index += 1) {
      const char = srcDoc[index]!;
      if (quote) {
        if (char === quote) quote = '';
        continue;
      }
      if (char === '>') break;
      if (char === '"' || char === "'") {
        const value = srcDoc.slice(index + 1, index + 1 + SCRIPT_URL_WINDOW);
        if (
          SCRIPT_URL.test(value) &&
          URL_ATTRIBUTE_BEFORE_VALUE.test(outsideValues.slice(-SCRIPT_URL_WINDOW))
        ) {
          return true;
        }
        quote = char;
      }
      outsideValues += char;
    }
    if (index >= srcDoc.length) return false;
    if (EVENT_ATTRIBUTE.test(outsideValues) || UNQUOTED_SCRIPT_URL.test(outsideValues)) return true;
    TAG_OPEN.lastIndex = index + 1;
  }
  return false;
}

/**
 * A srcdoc document inherits the embedding page's Content Security Policy, and
 * this app's CSP requires a nonce for inline script. An artifact's own scripts
 * carry none, so every one of them is blocked - the layout renders, native
 * inputs still move because the browser moves them, and nothing recomputes.
 *
 * That is worse than refusing to render: it is a convincing replica of a
 * working tool. The separate sandbox origin exists precisely to escape this,
 * because a document loaded by src carries its own CSP.
 */
export function fallbackWillRunScripts(srcDoc: string): boolean {
  return !hasInlineScript(srcDoc) && !hasScriptAttribute(srcDoc);
}

/**
 * The canonical artifact policy, then the WebRTC guard, then the error reporter.
 * The page's inherited nonce policy blocks every inline script here today; these
 * hold the same line as the other artifact surfaces wherever that policy is
 * absent. A second policy can only narrow the one the document already carries.
 */
const FALLBACK_DOCUMENT_GUARDS =
  `<meta http-equiv="Content-Security-Policy" content="${ARTIFACT_CSP_CONTENT}">` +
  ARTIFACT_WEBRTC_GUARD_SCRIPT +
  FALLBACK_ERROR_REPORTER;

/**
 * Placed immediately after `<head>` when one exists, so the guards run before
 * any of the artifact's scripts, after `<html>` otherwise, and prepended for
 * bare fragments.
 */
export function withFallbackDocumentGuards(source: string): string {
  if (!source) return source;
  const srcDoc = withoutDeclarativeShadowRoots(source);
  return (
    insertAfterOpeningTag(srcDoc, 'head', FALLBACK_DOCUMENT_GUARDS) ??
    insertAfterOpeningTag(srcDoc, 'html', `<head>${FALLBACK_DOCUMENT_GUARDS}</head>`) ??
    `${FALLBACK_DOCUMENT_GUARDS}${srcDoc}`
  );
}

export interface SandboxedIframePicker {
  active: boolean;
  onSelect: (selection: ArtifactPickerSelection) => void;
  onCancel: () => void;
  onUnavailable: () => void;
}

export interface SandboxedIframeProps {
  payload: ArtifactRenderPayload;
  fallbackSrcDoc: string;
  title: string;
  className?: string;
  style?: React.CSSProperties;
  refreshKey?: number;
  onRenderError?: (error: string) => void;
  /**
   * The page's own scripts failed while it ran. An older sandbox renderer never
   * sends this, and the page then simply shows no status.
   */
  onRuntimeError?: (error: ArtifactRuntimeError) => void;
  runtime?: ArtifactRuntimeHost;
  picker?: SandboxedIframePicker;
}

export function SandboxedIframe({
  payload,
  fallbackSrcDoc,
  title,
  className,
  style: styleProp,
  refreshKey = 0,
  onRenderError,
  onRuntimeError,
  runtime,
  picker,
}: SandboxedIframeProps) {
  const { resolvedTheme } = useTheme();
  const style = useMemo<React.CSSProperties | undefined>(
    () =>
      resolvedTheme === 'dark' || resolvedTheme === 'light'
        ? { ...styleProp, colorScheme: resolvedTheme }
        : styleProp,
    [styleProp, resolvedTheme],
  );
  const pickerRef = useRef(picker);
  const runtimeErrorRef = useRef(onRuntimeError);
  useLayoutEffect(() => {
    pickerRef.current = picker;
    runtimeErrorRef.current = onRuntimeError;
  });
  const pickerActive = picker?.active === true;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const sandboxOrigin = getSandboxOrigin();
  const renderPayload = useMemo<ArtifactRenderPayload>(
    () => (runtime ? { ...payload, runtime: true } : payload),
    [payload, runtime],
  );
  const fallbackDocument = useMemo(
    () => withFallbackDocumentGuards(fallbackSrcDoc),
    [fallbackSrcDoc],
  );
  const [useFallback, setUseFallback] = useState(false);
  const clientReady = useSyncExternalStore(subscribeClient, clientSnapshot, serverSnapshot);
  const [frameOwner, setFrameOwner] = useState({
    payload,
    runtime,
    refreshKey,
    sandboxOrigin,
    epoch: 0,
  });
  if (
    frameOwner.payload !== payload ||
    frameOwner.runtime !== runtime ||
    frameOwner.refreshKey !== refreshKey ||
    frameOwner.sandboxOrigin !== sandboxOrigin
  ) {
    setFrameOwner({ payload, runtime, refreshKey, sandboxOrigin, epoch: frameOwner.epoch + 1 });
  }

  const runtimeGenerationRef = useRef(0);
  useLayoutEffect(() => {
    runtimeGenerationRef.current += 1;
    return () => {
      runtimeGenerationRef.current += 1;
    };
  }, [frameOwner.epoch, useFallback]);

  const connectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sandboxConnectedRef = useRef(false);
  const documentLoadedRef = useRef(false);
  const postedPayloadRef = useRef<ArtifactRenderPayload | null>(null);

  useLayoutEffect(() => {
    sandboxConnectedRef.current = false;
    documentLoadedRef.current = false;
    postedPayloadRef.current = null;
    setUseFallback(false);
    return () => {
      if (connectTimeoutRef.current) {
        clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }
    };
  }, [frameOwner.epoch]);

  const markConnected = useCallback(() => {
    sandboxConnectedRef.current = true;
    if (connectTimeoutRef.current) {
      clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
  }, []);

  const activateFallback = useCallback(() => {
    if (!sandboxConnectedRef.current) {
      setUseFallback(true);
    }
  }, []);

  const armDeadline = useCallback(
    (milliseconds: number) => {
      if (connectTimeoutRef.current) clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = setTimeout(activateFallback, milliseconds);
    },
    [activateFallback],
  );

  useLayoutEffect(() => {
    if (!sandboxOrigin) return undefined;
    const onMessage = (event: MessageEvent) => {
      // Origin alone is not enough: any window that can reach this one can post
      // to it, so a nested frame or an opener on the sandbox origin could
      // otherwise report render errors and runtime requests for this frame.
      if (!event.source || event.source !== iframeRef.current?.contentWindow) return;
      if (!isFromSandbox(event)) return;
      const data = event.data as SandboxIncomingMessage | undefined;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'sandbox-ready' && iframeRef.current) {
        markConnected();
        try {
          postRenderToSandbox(iframeRef.current, renderPayload);
          postedPayloadRef.current = renderPayload;
        } catch {
          // ignore · payload re-posts on the onLoad path below
        }
      } else if (data.type === 'render-complete') {
        // A fast frame can announce ready before this effect subscribes.
        // Its response to onLoad's render is also an authenticated handshake.
        markConnected();
        if (pickerRef.current?.active && iframeRef.current) {
          postPickerModeToSandbox(iframeRef.current, true);
        }
      } else if (data.type === 'picker-selection') {
        const selection = parsePickerSelection(data.selection);
        if (selection && pickerRef.current?.active) pickerRef.current.onSelect(selection);
      } else if (data.type === 'picker-cancel') {
        if (pickerRef.current?.active) pickerRef.current.onCancel();
      } else if (data.type === 'runtime-error') {
        const runtimeError = parseArtifactRuntimeError(data);
        if (runtimeError) runtimeErrorRef.current?.(runtimeError);
      } else if (data.type === 'render-error') {
        markConnected();
        console.error('[artifact-preview] render failed', data.error ?? 'unknown render error');
        onRenderError?.(ARTIFACT_RENDER_FAILURE_MESSAGE);
      } else if (data.type === 'runtime-request') {
        const id = parseRuntimeRequestId(data.id);
        const frame = iframeRef.current;
        if (!id || !frame) return;
        const request = parseArtifactRuntimeRequest(data.request);
        if (!runtime || !request) {
          postRuntimeResponseToSandbox(frame, {
            id,
            ok: false,
            error: runtime ? RUNTIME_REQUEST_UNSUPPORTED_MESSAGE : RUNTIME_UNAVAILABLE_MESSAGE,
          });
          return;
        }
        const generation = runtimeGenerationRef.current;
        const stillOwned = () =>
          runtimeGenerationRef.current === generation && iframeRef.current === frame;
        runtime.handle(request).then(
          (value) => {
            if (stillOwned())
              postRuntimeResponseToSandbox(frame, { id, ok: true, value: value ?? null });
          },
          (error: unknown) => {
            if (stillOwned())
              postRuntimeResponseToSandbox(frame, {
                id,
                ok: false,
                error: error instanceof Error ? error.message : RUNTIME_REQUEST_FAILED_MESSAGE,
              });
          },
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sandboxOrigin, renderPayload, onRenderError, runtime, markConnected]);

  const onLoad = useCallback(() => {
    if (!sandboxOrigin || !iframeRef.current) return;
    documentLoadedRef.current = true;
    if (!sandboxConnectedRef.current) armDeadline(SANDBOX_CONNECT_TIMEOUT_MS);
    try {
      postRenderToSandbox(iframeRef.current, renderPayload);
      postedPayloadRef.current = renderPayload;
    } catch {
      // ignore
    }
  }, [sandboxOrigin, renderPayload, armDeadline]);

  useEffect(() => {
    const frame = iframeRef.current;
    if (!sandboxOrigin || !frame || !sandboxConnectedRef.current) return;
    if (postedPayloadRef.current === renderPayload) return;
    try {
      postRenderToSandbox(frame, renderPayload);
      postedPayloadRef.current = renderPayload;
    } catch {
      // ignore · the next sandbox-ready or onLoad posts the current payload
    }
  }, [sandboxOrigin, renderPayload]);

  const onError = useCallback(() => {
    activateFallback();
  }, [activateFallback]);

  const usingFallback = !sandboxOrigin || useFallback;

  useEffect(() => {
    if (usingFallback) {
      if (pickerActive) pickerRef.current?.onUnavailable();
      return;
    }
    const frame = iframeRef.current;
    if (!frame || !sandboxConnectedRef.current) return;
    postPickerModeToSandbox(frame, pickerActive);
  }, [pickerActive, usingFallback]);
  const scriptsAreDead = useMemo(
    () => usingFallback && !fallbackWillRunScripts(fallbackSrcDoc),
    [usingFallback, fallbackSrcDoc],
  );
  useEffect(() => {
    if (!usingFallback || !onRenderError) return undefined;
    const onFallbackMessage = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || !event.source || event.source !== frame.contentWindow) return;
      const data = event.data as
        { [FALLBACK_MESSAGE_MARKER]?: boolean; type?: string; error?: string } | undefined;
      if (!data || typeof data !== 'object' || data[FALLBACK_MESSAGE_MARKER] !== true) return;
      if (data.type !== 'render-error') return;
      console.error(
        '[artifact-preview] fallback render failed',
        data.error || 'The artifact failed to render.',
      );
      onRenderError(ARTIFACT_RENDER_FAILURE_MESSAGE);
    };
    window.addEventListener('message', onFallbackMessage);
    return () => window.removeEventListener('message', onFallbackMessage);
  }, [usingFallback, onRenderError]);

  useEffect(() => {
    if (!clientReady || !sandboxOrigin || useFallback || sandboxConnectedRef.current)
      return undefined;
    // Network navigation and the post-load handshake have separate budgets.
    // A cold protected/CDN document must not be aborted after only three seconds.
    armDeadline(
      documentLoadedRef.current ? SANDBOX_CONNECT_TIMEOUT_MS : SANDBOX_DOCUMENT_TIMEOUT_MS,
    );
    return () => {
      if (connectTimeoutRef.current) {
        clearTimeout(connectTimeoutRef.current);
        connectTimeoutRef.current = null;
      }
    };
  }, [clientReady, sandboxOrigin, useFallback, armDeadline, frameOwner.epoch]);

  // A server-rendered frame can finish before hydration attaches onLoad/message
  // handlers. Start the untrusted document only after the client owns them.
  if (!clientReady)
    return (
      <div role="status" className={className} style={style}>
        Loading preview…
      </div>
    );

  if (sandboxOrigin && !useFallback) {
    return (
      <iframe
        ref={iframeRef}
        key={frameOwner.epoch}
        src={`${sandboxOrigin}/`}
        title={title}
        sandbox="allow-scripts allow-same-origin allow-forms"
        className={className}
        style={style}
        onLoad={onLoad}
        onError={onError}
      />
    );
  }

  return (
    <>
      {scriptsAreDead ? (
        <div
          role="status"
          data-testid="artifact-scripts-blocked"
          className="border-b border-border bg-background px-3 py-2 text-base text-foreground"
        >
          <span>
            This artifact&rsquo;s scripts cannot run here, so what you see below is its layout only
            - controls will not calculate or update. Open its source to read what it does.
          </span>
        </div>
      ) : null}
      <iframe
        ref={iframeRef}
        key={`fallback-${refreshKey}`}
        title={title}
        srcDoc={fallbackDocument}
        sandbox="allow-scripts allow-modals"
        className={className}
        style={style}
      />
    </>
  );
}
