import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { fireEvent, render, screen } from '@testing-library/react';
import { JSDOM, VirtualConsole } from 'jsdom';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ARTIFACT_RUNTIME_ERROR_FORWARD_INTERVAL_MS,
  ARTIFACT_RUNTIME_ERROR_MAX_COUNT,
  ARTIFACT_RUNTIME_ERROR_MAX_FORWARDS,
  ARTIFACT_RUNTIME_ERROR_MAX_LINE,
  ARTIFACT_RUNTIME_ERROR_MAX_MESSAGE_CHARS,
  parseArtifactRuntimeError,
  type ArtifactRuntimeError,
} from '@agiworkforce/types';

import { buildArtifactRenderPayload } from '@/features/chat/components/artifacts/artifact-render';
import { ArtifactRuntimeErrorNotice } from '@/features/chat/components/artifacts/ArtifactRuntimeErrorNotice';
import { SandboxedIframe } from '@/features/chat/components/SandboxedIframe';

const REPO_ROOT = join(__dirname, '..', '..', '..', '..');
const RENDERER = readFileSync(join(REPO_ROOT, 'infrastructure', 'sandbox', 'index.html'), 'utf8');
// The W06 dashboard as the model first wrote it: its script stops on load.
const W06_DASHBOARD = readFileSync(
  join(
    __dirname,
    '..',
    '..',
    'app/api/llm/v1/chat/completions/__tests__/fixtures/w06-dashboard-script-does-not-parse.html',
  ),
  'utf8',
);
const SANDBOX_ORIGIN = 'https://sandbox.agiworkforce.com';

function rendererSlice(start: string, end: string): string {
  const from = RENDERER.indexOf(start);
  const to = RENDERER.indexOf(end, from);
  expect(from).toBeGreaterThan(0);
  expect(to).toBeGreaterThan(from);
  return RENDERER.slice(from, to);
}

function rendererShim(): (html: string) => string {
  return runInNewContext(
    `${rendererSlice('function installAgiRuntime(', 'function rejectPendingRuntime')}; withRuntimeShim;`,
  ) as (html: string) => string;
}

interface ShellRelay {
  relayRuntimeError(data: unknown): void;
  resetRuntimeErrors(): void;
  limits: Record<string, number>;
}

/** The renderer's own relay, with its clock, timers and parent post under test control. */
function shellRelay() {
  const posted: unknown[] = [];
  const clock = { now: 0 };
  const timers: Array<{ at: number; run: () => void }> = [];
  const relay = runInNewContext(
    `${rendererSlice('const RUNTIME_ERROR_MAX_MESSAGE_CHARS', 'function reportRenderError')}
    ({
      relayRuntimeError,
      resetRuntimeErrors,
      limits: {
        message: RUNTIME_ERROR_MAX_MESSAGE_CHARS,
        line: RUNTIME_ERROR_MAX_LINE,
        count: RUNTIME_ERROR_MAX_COUNT,
        interval: RUNTIME_ERROR_FORWARD_INTERVAL_MS,
        forwards: RUNTIME_ERROR_MAX_FORWARDS,
      },
    });`,
    {
      postToParent: (message: unknown) => posted.push(message),
      Date: { now: () => clock.now },
      setTimeout: (run: () => void, wait: number) => {
        timers.push({ at: clock.now + wait, run });
        return timers.length;
      },
      clearTimeout: () => undefined,
    },
  ) as ShellRelay;
  const advance = (ms: number) => {
    clock.now += ms;
    for (const timer of timers.splice(0)) {
      if (timer.at <= clock.now) timer.run();
      else timers.push(timer);
    }
  };
  return { relay, posted, advance };
}

/** Loads a page the way the renderer's nested frame does, with a stand-in parent. */
function runInArtifactFrame(content: string): unknown[] {
  const payload = buildArtifactRenderPayload('html', content);
  if (payload.kind !== 'html' || typeof payload.html !== 'string') {
    throw new Error('expected an html render payload');
  }
  const received: unknown[] = [];
  const parent = { postMessage: (message: unknown) => received.push(message) };
  const dom = new JSDOM(rendererShim()(payload.html), {
    runScripts: 'dangerously',
    url: `${SANDBOX_ORIGIN}/`,
    virtualConsole: new VirtualConsole(),
    beforeParse(window) {
      Object.defineProperty(window, 'parent', { value: parent, configurable: true });
    },
  });
  dom.window.close();
  return received;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the renderer relays an artifact runtime error under the shared limits', () => {
  it('repeats the shared limits exactly', () => {
    expect(shellRelay().relay.limits).toEqual({
      message: ARTIFACT_RUNTIME_ERROR_MAX_MESSAGE_CHARS,
      line: ARTIFACT_RUNTIME_ERROR_MAX_LINE,
      count: ARTIFACT_RUNTIME_ERROR_MAX_COUNT,
      interval: ARTIFACT_RUNTIME_ERROR_FORWARD_INTERVAL_MS,
      forwards: ARTIFACT_RUNTIME_ERROR_MAX_FORWARDS,
    });
  });

  it('drops a report that is malformed, oversized or carries page content', () => {
    const { relay, posted } = shellRelay();
    const report = { type: 'agi-artifact-runtime-error', message: 'boom', line: 3, count: 1 };
    for (const bad of [
      { ...report, html: document.body.outerHTML },
      { ...report, message: 'x'.repeat(ARTIFACT_RUNTIME_ERROR_MAX_MESSAGE_CHARS + 1) },
      { ...report, count: 0 },
      { ...report, line: -4 },
      { ...report, type: 'render-error' },
      'boom',
    ]) {
      relay.relayRuntimeError(bad);
    }
    expect(posted).toEqual([]);
  });

  it('keeps the first error, raises only the count, and forwards at a bounded rate', () => {
    const { relay, posted, advance } = shellRelay();
    const report = (message: string, count: number) => ({
      type: 'agi-artifact-runtime-error',
      message,
      line: 12,
      count,
    });
    relay.relayRuntimeError(report('first', 1));
    relay.relayRuntimeError(report('second', 2));
    relay.relayRuntimeError(report('third', 3));
    expect(posted).toEqual([{ type: 'runtime-error', message: 'first', line: 12, count: 1 }]);

    advance(ARTIFACT_RUNTIME_ERROR_FORWARD_INTERVAL_MS);
    expect(posted.at(-1)).toEqual({ type: 'runtime-error', message: 'first', line: 12, count: 3 });

    for (let count = 4; count < 100; count += 1) {
      relay.relayRuntimeError(report('flood', count));
      advance(ARTIFACT_RUNTIME_ERROR_FORWARD_INTERVAL_MS);
    }
    expect(posted).toHaveLength(ARTIFACT_RUNTIME_ERROR_MAX_FORWARDS);

    relay.resetRuntimeErrors();
    relay.relayRuntimeError(report('next render', 1));
    expect(posted.at(-1)).toMatchObject({ message: 'next render', count: 1 });
  });
});

describe('the W06 dashboard, run headlessly the way the renderer runs it', () => {
  it('reports its load error up every hop to the host status', () => {
    const fromFrame = runInArtifactFrame(W06_DASHBOARD);
    expect(fromFrame).toEqual([
      expect.objectContaining({
        type: 'agi-artifact-runtime-error',
        message: "Unexpected identifier 'ofPlaceholder'",
        count: 1,
      }),
    ]);

    const { relay, posted } = shellRelay();
    for (const report of fromFrame) relay.relayRuntimeError(report);
    expect(posted).toHaveLength(1);
    const forwarded = parseArtifactRuntimeError(posted[0]);
    expect(forwarded).toMatchObject({ message: "Unexpected identifier 'ofPlaceholder'", count: 1 });

    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', SANDBOX_ORIGIN);
    const onRuntimeError = vi.fn<(error: ArtifactRuntimeError) => void>();
    const onRenderError = vi.fn();
    const { container } = render(
      createElement(SandboxedIframe, {
        title: 'Spoke & Co. operations',
        payload: { type: 'render', kind: 'html', html: '<p>page</p>' },
        fallbackSrcDoc: '<!doctype html><p>fallback</p>',
        onRenderError,
        onRuntimeError,
      }),
    );
    const source = container.querySelector('iframe')?.contentWindow ?? null;
    window.dispatchEvent(
      new MessageEvent('message', { data: posted[0], origin: SANDBOX_ORIGIN, source }),
    );

    expect(onRuntimeError).toHaveBeenCalledWith(forwarded);
    expect(onRenderError).not.toHaveBeenCalled();

    const onFix = vi.fn();
    render(createElement(ArtifactRuntimeErrorNotice, { error: forwarded!, onFix }));
    expect(screen.getByTestId('artifact-runtime-error').textContent).toContain(
      "This page hit an error: Unexpected identifier 'ofPlaceholder'",
    );
    fireEvent.click(screen.getByRole('button', { name: 'Fix' }));
    expect(onFix).toHaveBeenCalledTimes(1);
  });

  it('is not heard from any other origin or window, or in a shape the schema refuses', () => {
    vi.stubEnv('NEXT_PUBLIC_SANDBOX_ORIGIN', SANDBOX_ORIGIN);
    const onRuntimeError = vi.fn();
    const { container } = render(
      createElement(SandboxedIframe, {
        title: 'Artifact preview',
        payload: { type: 'render', kind: 'html', html: '<p>page</p>' },
        fallbackSrcDoc: '<!doctype html><p>fallback</p>',
        onRuntimeError,
      }),
    );
    const source = container.querySelector('iframe')?.contentWindow ?? null;
    const report = { type: 'runtime-error', message: 'boom', line: 1, count: 1 };
    window.dispatchEvent(
      new MessageEvent('message', { data: report, origin: 'https://evil.example', source }),
    );
    window.dispatchEvent(
      new MessageEvent('message', { data: report, origin: SANDBOX_ORIGIN, source: window }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { ...report, page: '<body>…</body>' },
        origin: SANDBOX_ORIGIN,
        source,
      }),
    );
    expect(onRuntimeError).not.toHaveBeenCalled();
  });

  it('shows no status and no Fix where the host cannot send a turn', () => {
    render(
      createElement(ArtifactRuntimeErrorNotice, {
        error: { message: 'boom', line: null, count: 2 },
      }),
    );
    expect(screen.getByTestId('artifact-runtime-error').textContent).toContain('(2 errors)');
    expect(screen.queryByRole('button', { name: 'Fix' })).toBeNull();
  });
});
