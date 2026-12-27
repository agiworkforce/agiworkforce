/**
 * The chat webview must never make a user read a provider's own error text as
 * the headline. The lead's dev-host run surfaced
 * "[deepseek] API error (HTTP 400): Invalid 'tools[12].function.name': ..."
 * in a red box under "Activity 1 action · 1 error"; that string is now the
 * Details disclosure and the headline is a sentence.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { requireCatalogModel } from './catalogModelFixtures';
import { ACCOUNT_REFUSAL_TEXT_MAX_LENGTH } from '../utils/accountRefusal';

import {
  presentChatError,
  presentTurnFailure,
  presentUnfinishedTurn,
} from '../features/sidebar-webview/errorPresentation';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

const DEEPSEEK_400 =
  "[deepseek] API error (HTTP 400): Invalid 'tools[12].function.name': string does not match pattern. Expected a string that matches the pattern '^[a-zA-Z0-9_-]+$'.";

describe('presentTurnFailure', () => {
  const base = { message: '[deepseek] boom', provider: 'deepseek', retryable: false } as const;

  it('shows a local rejection in the headline before any provider call', () => {
    const message = 'A UserPromptSubmit hook blocked this message. Local review required.';
    expect(
      presentTurnFailure({ code: 'invalid_request', message, retryable: false, action: 'none' }),
    ).toEqual({ category: 'runtime', headline: message, retryable: false });
  });

  it('offers a provider sign-in for a missing credential, without matching on prose', () => {
    const presentation = presentTurnFailure({
      ...base,
      code: 'provider_auth_missing',
      action: 'sign_in_provider',
    });

    expect(presentation.headline).toBe('AGI has no DeepSeek key to run this with.');
    expect(presentation.category).toBe('sign-in');
    expect(presentation.action).toEqual({
      kind: 'sign-in-provider',
      label: 'Sign in to DeepSeek',
      provider: 'deepseek',
    });
    expect(presentation.retryable).toBe(false);
    expect(presentation.detail).toBe('[deepseek] boom');
  });

  it('asks for the AGI account rather than a vendor key when no session exists', () => {
    const presentation = presentTurnFailure({
      ...base,
      code: 'account_signed_out',
      action: 'sign_in_account',
    });

    expect(presentation.headline).toBe('Sign in to AGI to run this model on your plan.');
    expect(presentation.category).toBe('sign-in');
    expect(presentation.action).toEqual({ kind: 'sign-in-account', label: 'Sign in to AGI' });
  });

  it.each(['provider_auth_missing', 'provider_auth_invalid'])(
    'routes an older CLI’s %s for Managed Cloud to account sign-in',
    (code) => {
      const presentation = presentTurnFailure({
        ...base,
        code,
        provider: 'managed_cloud',
        action: 'sign_in_provider',
      });

      expect(presentation.headline).toBe('Sign in to AGI to run this model on your plan.');
      expect(presentation.action).toMatchObject({ kind: 'sign-in-account' });
    },
  );

  it('offers the plan when the account is signed in but excludes the model', () => {
    const presentation = presentTurnFailure({
      ...base,
      code: 'plan_excludes_model',
      action: 'upgrade_plan',
    });

    expect(presentation.headline).toBe('Your plan does not include this model.');
    expect(presentation.category).toBe('subscription');
    expect(presentation.action).toEqual({ kind: 'upgrade-plan', label: 'Upgrade your plan' });
  });

  it('separates a rejected credential from a missing one, because the remedy differs', () => {
    expect(
      presentTurnFailure({ ...base, code: 'provider_auth_invalid', action: 'sign_in_provider' })
        .headline,
    ).toBe('Your DeepSeek key was rejected.');
  });

  it('carries the runtime own retryable flag rather than guessing from the text', () => {
    const limited = presentTurnFailure({
      ...base,
      code: 'provider_rate_limited',
      retryable: true,
      action: 'retry',
    });

    // The limit belongs to the provider's traffic, not to the reader's
    // account: blaming the account sent readers to check billing that was
    // fine.
    expect(limited.headline).toBe(
      'DeepSeek is taking too many requests right now. Try again in a moment, or switch model.',
    );
    expect(limited.category).toBe('rate-limit');
    expect(limited.retryable).toBe(true);
    expect(limited.action).toEqual({ kind: 'switch-model', label: 'Switch model' });
  });

  it('states a wait only when the provider asked for one, and never a figure of its own', () => {
    const silent = presentTurnFailure({
      ...base,
      code: 'provider_rate_limited',
      retryable: true,
      action: 'retry',
    });
    expect(silent.headline).not.toMatch(/\d/u);

    const asked = presentTurnFailure({
      ...base,
      code: 'provider_rate_limited',
      retryable: true,
      action: 'retry',
      retryAfterSeconds: 45,
    });
    expect(asked.headline).toBe(
      'DeepSeek is taking too many requests right now. Try again in about 45 seconds.',
    );

    expect(
      presentTurnFailure({
        ...base,
        code: 'provider_rate_limited',
        retryable: true,
        action: 'retry',
        retryAfterSeconds: 7_200,
      }).headline,
    ).toContain('about 2 hours');

    // Past a day the figure is clock skew, and a reader who waits it out and
    // fails again stops believing the next one.
    expect(
      presentTurnFailure({
        ...base,
        code: 'provider_rate_limited',
        retryable: true,
        action: 'retry',
        retryAfterSeconds: 90_000,
      }).headline,
    ).not.toMatch(/\d/u);
  });

  it('quotes the id the host logged, and invents none when there is none', () => {
    expect(
      presentTurnFailure({
        ...base,
        code: 'provider_unavailable',
        retryable: true,
        action: 'retry',
        requestId: 'req_7f3a',
      }).headline,
    ).toBe('DeepSeek could not answer. Reference: req_7f3a');

    expect(
      presentTurnFailure({
        ...base,
        code: 'provider_unavailable',
        retryable: true,
        action: 'retry',
      }).headline,
    ).not.toContain('Reference');
  });

  it('tells apart the failures a reader would take a different next step on', () => {
    const headlines = (
      [
        'provider_rate_limited',
        'free_allowance_exhausted',
        'usage_limit_reached',
        'provider_unavailable',
        'stream_interrupted',
        'context_window_exceeded',
        'output_limit_reached',
        'refused_by_safety',
        'interrupted',
      ] as const
    ).map((code) => presentTurnFailure({ ...base, code, action: 'none' }).headline);

    expect(new Set(headlines).size).toBe(headlines.length);
    for (const headline of headlines) {
      expect(headline).not.toBe("AGI couldn't finish the reply.");
    }
  });

  it('names the remedy when a model on this machine was loaded with too little', () => {
    const tooLong = { ...base, code: 'context_window_exceeded', action: 'none' as const };
    const figures = 'LM Studio loaded fixture-model with 8,192 tokens of context.';
    expect(
      presentTurnFailure({ ...tooLong, provider: 'lmstudio', message: figures }),
    ).toMatchObject({
      headline:
        'This chat is longer than what LM Studio loaded the model for. Raise the context length in LM Studio and load the model again: coding needs about 25,000 tokens or more.',
      detail: figures,
    });
    expect(presentTurnFailure({ ...tooLong, provider: 'ollama' }).headline).toContain(
      'Raise the context length in Ollama',
    );
    for (const provider of ['deepseek', undefined]) {
      expect(
        presentTurnFailure({ ...tooLong, ...(provider === undefined ? {} : { provider }) })
          .headline,
      ).toBe('This conversation is longer than the model can read at once.');
    }
  });

  it('names the context in German when a CLI sends no figures', () => {
    const env = vscode.env as unknown as { language: string };
    const language = env.language;
    env.language = 'de';
    const { headline } = presentTurnFailure({
      ...base,
      code: 'context_window_exceeded',
      action: 'none',
      provider: 'lmstudio',
    });
    env.language = language;
    expect(headline).toMatch(
      /^Dieser Chat ist länger als der Kontext, mit dem LM Studio das Modell geladen hat\./u,
    );
  });

  it('gives the figures of a local overflow and its one remedy in the reader’s language', () => {
    const localContext = {
      provider: 'lmstudio',
      model: 'fixture-model',
      state: 'exceeded' as const,
      loadedTokens: 8_192,
      neededTokens: 12_800,
      remedy: 'raise-context-for-coding' as const,
    };
    const failure = {
      ...base,
      code: 'context_window_exceeded',
      action: 'none' as const,
      provider: 'lmstudio',
      message: 'LM Studio loaded fixture-model with 8,192 tokens of context.',
      localContext,
    };
    const presented = presentTurnFailure(failure);
    expect(presented.headline).toBe(
      'LM Studio loaded fixture-model with 8,192 tokens of context, and this chat needs about 12,800. Raise the context length in LM Studio and load the model again: coding needs about 25,000 tokens or more.',
    );
    expect(presented.detail).toBeUndefined();

    const atMost = presentTurnFailure({
      ...failure,
      localContext: { ...localContext, remedy: 'choose-another-model' },
    }).headline;
    expect(atMost).not.toContain('Raise the context length');
    expect(atMost).toContain('the most this model holds');

    const env = vscode.env as unknown as { language: string };
    const language = env.language;
    env.language = 'de';
    const german = presentTurnFailure(failure);
    env.language = language;
    expect(german.headline).toContain('8.192');
    expect(german.headline).toContain('12.800');
    expect(german.headline).toContain('Kontext');
    expect(german.headline).not.toContain('Raise');
    expect(german.detail).toBeUndefined();
  });

  it('says a spent free allowance is shared by the plan, not a limit on the reader', () => {
    const spent = presentTurnFailure({
      ...base,
      code: 'free_allowance_exhausted',
      action: 'none',
    });

    expect(spent.headline).toBe(
      "The free model has used up the allowance everyone on the Free plan shares, so this is not a limit on your account. It resets on the provider's schedule.",
    );
    expect(spent.retryable).toBe(false);
    expect(spent.action).toEqual({ kind: 'switch-model', label: 'Switch model' });
  });

  it('separates a connection that ended part way through from a provider that never answered', () => {
    expect(
      presentTurnFailure({ ...base, code: 'stream_interrupted', retryable: true, action: 'retry' })
        .headline,
    ).toBe('DeepSeek stopped replying part way through.');
    expect(
      presentTurnFailure({
        ...base,
        code: 'provider_unavailable',
        retryable: true,
        action: 'retry',
      }).headline,
    ).toBe('DeepSeek could not answer.');
  });

  it('never blames the reader for a limit their own account did not set', () => {
    // A provider throttling its own traffic says nothing about the reader, so
    // the sentence mentions neither their account nor their plan.
    expect(
      presentTurnFailure({ ...base, code: 'provider_rate_limited', action: 'none' }).headline,
    ).not.toMatch(/your account|your plan/iu);
    // A shared allowance does mention the account, to say it is not the cause.
    expect(
      presentTurnFailure({ ...base, code: 'free_allowance_exhausted', action: 'none' }).headline,
    ).toContain('not a limit on your account');
    // The one limit that really is the reader's own says so plainly.
    expect(
      presentTurnFailure({ ...base, code: 'usage_limit_reached', action: 'none' }).headline,
    ).toBe(
      'You have reached a usage limit on your account. Check your usage to see when it resets.',
    );
  });

  it('offers a model switch beside Retry when the provider cannot answer', () => {
    const down = presentTurnFailure({
      ...base,
      code: 'provider_unavailable',
      retryable: true,
      action: 'retry',
    });

    expect(down.headline).toBe('DeepSeek could not answer.');
    expect(down.action).toEqual({ kind: 'switch-model', label: 'Switch model' });

    const offline = presentTurnFailure({
      ...base,
      code: 'network',
      retryable: true,
      action: 'retry',
    });
    expect(offline.action).toBeUndefined();
    expect(offline.headline).toBe("Couldn't reach DeepSeek. Check your connection and try again.");
  });

  it('names AGI Cloud, not "the provider", when the managed route cannot be reached', () => {
    const managed = presentTurnFailure({
      code: 'network',
      message: 'connection reset',
      provider: 'managed_cloud',
      retryable: true,
      action: 'retry',
    });
    expect(managed.headline).toBe("Couldn't reach AGI Cloud. Check your connection and try again.");

    const byok = presentTurnFailure({
      code: 'network',
      message: 'connection reset',
      provider: 'anthropic',
      retryable: true,
      action: 'retry',
    });
    expect(byok.headline).toBe("Couldn't reach Anthropic. Check your connection and try again.");
  });

  it('offers nothing at all for an interrupt', () => {
    const stopped = presentTurnFailure({
      code: 'interrupted',
      message: 'stopped',
      retryable: false,
      action: 'none',
    });

    expect(stopped.headline).toBe('The turn was stopped.');
    expect(stopped.action).toBeUndefined();
    expect(stopped.retryable).toBe(false);
  });

  it('names the provider by its catalog name, never by the id the CLI printed', () => {
    expect(
      presentTurnFailure({ ...base, code: 'provider_unavailable', action: 'none' }).headline,
    ).toBe('DeepSeek could not answer.');
    expect(
      presentTurnFailure({
        code: 'provider_unavailable',
        message: 'down',
        retryable: true,
        action: 'retry',
      }).headline,
    ).toBe('the provider could not answer.');
  });

  it('sends an unnamed code to the same sentence as an unclassified string', () => {
    expect(
      presentTurnFailure({ code: 'unknown', message: 'x', retryable: false, action: 'none' })
        .headline,
    ).toBe("AGI couldn't finish the reply.");
  });
});

describe('presentChatError', () => {
  it.each([
    ['[deepseek] API error (HTTP 401): bad key', 'sign-in', false],
    ['[deepseek] API error (HTTP 402): quota', 'subscription', false],
    ['[deepseek] API error (HTTP 429): slow down', 'rate-limit', true],
    ['[deepseek] API error (HTTP 503): upstream', 'provider', true],
    [DEEPSEEK_400, 'provider', false],
    ['[anthropic] Authentication failed: token expired', 'sign-in', false],
    ['[openai] Rate limited, retry after 30s', 'rate-limit', true],
    ['[openai] Stream error: connection reset', 'provider', true],
    ["Tool 'bash' failed: exit status 2", 'tool', false],
    ['Network error (https://api.deepseek.com): dns failure', 'network', true],
    [
      `Context overflow for model '${requireCatalogModel('deepseek').id}': 200000 tokens exceeds limit of 128000`,
      'provider',
      false,
    ],
    ['Cloud chat requires pro plan. Reason: monthly quota', 'subscription', false],
    ['Configuration error: agi.toml is not valid', 'runtime', false],
  ])(
    'rewords the CLI failure %s and files the raw text under Details',
    (raw, category, retryable) => {
      const presented = presentChatError(raw);

      expect(presented.category).toBe(category);
      expect(presented.retryable).toBe(retryable);
      expect(presented.detail).toBe(raw);
      expect(presented.headline).not.toBe(raw);
      expect(presented.headline.length).toBeLessThan(110);
    },
  );

  it.each([
    ['Writing the patch failed: EACCES: permission denied', 'permission', false],
    ['The request failed, reason: ECONNREFUSED', 'network', true],
    ['The AGI local runtime is unavailable.', 'runtime', false],
  ])('classifies the loose failure %s and keeps its text', (raw, category, retryable) => {
    const presented = presentChatError(raw);

    expect(presented.category).toBe(category);
    expect(presented.retryable).toBe(retryable);
    expect(presented.headline).not.toBe(raw);
    expect(presented.detail).toBe(raw);
  });

  it.each([
    ['[deepseek] API error (HTTP 401): bad key', 'Your DeepSeek key was rejected.'],
    [
      '[deepseek] API error (HTTP 429): slow down',
      'DeepSeek is rate limiting requests. Try again in a moment.',
    ],
    [DEEPSEEK_400, 'DeepSeek rejected the request.'],
    ['[deepseek] Authentication failed: token expired', 'Your DeepSeek key was rejected.'],
    [
      'Network error (https://api.deepseek.com): dns failure',
      "Couldn't reach the model provider. Check your connection and try again.",
    ],
    ['The AGI local runtime is unavailable.', "AGI's local runtime isn't running."],
    [
      'Configuration error: agi.toml is not valid',
      "AGI's local runtime could not read its settings.",
    ],
  ])('writes the approved sentence for %s', (raw, headline) => {
    expect(presentChatError(raw).headline).toBe(headline);
  });

  it('names the provider the user chose when the failure text does not', () => {
    const presented = presentChatError(
      'Network error (https://api.deepseek.com): dns failure',
      'DeepSeek',
    );

    expect(presented.headline).toBe(
      "Couldn't reach DeepSeek. Check your connection and try again.",
    );
  });

  it('never uses an internal name in a headline', () => {
    const internals = /developer runtime|trust boundary|app-server|webview|BYOK/i;
    const samples = [
      '[deepseek] API error (HTTP 500): upstream',
      '[deepseek] Authentication failed: token expired',
      'Network error (https://api.deepseek.com): dns failure',
      'Configuration error: agi.toml is not valid',
      'The AGI local runtime is unavailable.',
      "Tool 'bash' failed: exit status 2",
      '',
    ];

    for (const sample of samples) {
      expect(presentChatError(sample).headline).not.toMatch(internals);
    }
  });

  it('names the provider from the catalog, not the id the CLI printed', () => {
    const presented = presentChatError(DEEPSEEK_400);

    expect(presented.headline).toBe('DeepSeek rejected the request.');
    expect(presented.headline).not.toContain('deepseek]');
    expect(presented.headline).not.toContain('tools[12]');
    expect(presented.headline).not.toContain('HTTP');
  });

  it('keeps an unmatched extension sentence as its own headline, with no Details', () => {
    const presented = presentChatError('No active editor for diagnostics.');

    expect(presented.category).toBe('unknown');
    expect(presented.headline).toBe('No active editor for diagnostics.');
    expect(presented.detail).toBeUndefined();
    expect(presented.retryable).toBe(false);
  });

  it('hides anything machine-shaped behind Details even when it matches no rule', () => {
    const raw = '{"error":{"code":"unknown","message":"something went wrong upstream"}}';
    const presented = presentChatError(raw);

    expect(presented.headline).toBe("AGI couldn't finish the reply.");
    expect(presented.detail).toBe(raw);
  });

  it('never returns an empty headline', () => {
    expect(presentChatError('   ').headline).toBe("AGI couldn't finish the reply.");
  });

  it.each([
    [
      'an incident lockdown',
      {
        code: 'FORBIDDEN',
        message: 'This workspace is locked down while an incident is investigated.',
      },
      'permission',
    ],
    [
      'a workspace policy',
      { code: 'surface_not_allowed', message: 'Your workspace does not allow this client.' },
      'permission',
    ],
    [
      'a plan limit',
      {
        code: 'developer_surface_plan_required',
        message: 'Your plan does not include this client.',
      },
      'subscription',
    ],
  ])('shows the server wording for %s without offering a sign-in', (_case, error, category) => {
    const presented = presentChatError(
      `[agi-cloud] API error (HTTP 403): ${JSON.stringify({ error })}`,
    );

    expect(presented.headline).toBe(error.message);
    expect(presented.category).toBe(category);
    expect(presented.retryable).toBe(false);
    expect(presented.action).toBeUndefined();
  });

  it('never offers a sign-in for an account the server refuses, only its sentence', () => {
    const presented = presentChatError(
      `[agi-cloud] API error (HTTP 403): ${JSON.stringify({
        error: {
          code: 'account_unavailable',
          message: 'Your account has been suspended.',
          details: { reason: 'suspended', recoveryPath: '/appeal' },
        },
      })}`,
    );

    expect(presented.headline).toBe('Your account has been suspended.');
    expect(presented.category).toBe('permission');
    expect(presented.retryable).toBe(false);
    expect(presented.action).toBeUndefined();
  });

  it('bounds the server wording of a refusal to one short line', () => {
    const presented = presentChatError(
      `[agi-cloud] API error (HTTP 403): ${JSON.stringify({
        error: { code: 'FORBIDDEN', message: `Locked.\n${'x'.repeat(5_000)}` },
      })}`,
    );

    expect(presented.headline.startsWith('Locked. x')).toBe(true);
    expect(presented.headline).not.toContain('\n');
    expect(Array.from(presented.headline)).toHaveLength(ACCOUNT_REFUSAL_TEXT_MAX_LENGTH);
    expect(presented.category).toBe('permission');
  });

  it('shows the server wording for an outage and lets the user retry', () => {
    const presented = presentChatError(
      '[agi-cloud] API error (HTTP 503): {"error":{"code":"SERVICE_UNAVAILABLE","message":"Service temporarily unavailable"}}',
    );

    expect(presented.headline).toBe('Service temporarily unavailable');
    expect(presented.retryable).toBe(true);
    expect(presented.action).toBeUndefined();
  });

  it('keeps a long boundary refusal readable instead of burying it', () => {
    const refusal =
      'AGI will not continue a Local developer session onto your key, Managed Cloud, or Auto routing without a reviewed handoff. Use New Chat for a fresh provider session, or create a reviewed continuation in the AGI CLI.';

    const presented = presentChatError(refusal);

    expect(presented.headline).toBe(refusal);
    expect(presented.detail).toBeUndefined();
  });
});

function boot(): ReturnType<typeof vi.fn> {
  const html = getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({ toString: () => uri.toString() }),
    } as never,
    { toString: () => 'file:///mock/extension', fsPath: '/mock/extension' } as never,
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'premium',
    false,
    'queue',
  );
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const postMessage = vi.fn();
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const inline = Array.from(parsed.querySelectorAll('script')).find((script) =>
    script.textContent?.includes('acquireVsCodeApi()'),
  );
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inline?.textContent ?? '')();
  postMessage.mockClear();
  return postMessage;
}

function deliver(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }));
}

function sendTurn(text: string): void {
  const input = document.getElementById('userInput') as HTMLTextAreaElement;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  (document.getElementById('sendBtn') as HTMLButtonElement).click();
}

function errorBlock(): HTMLElement | null {
  return document.querySelector('.message.error');
}

describe('the chat webview error block', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('offers the action the runtime named, and posts the provider with it', () => {
    const postMessage = boot();
    deliver({
      type: 'error',
      payload: presentTurnFailure({
        code: 'provider_auth_missing',
        message: '[deepseek] Authentication failed: No API key found.',
        provider: 'deepseek',
        retryable: false,
        action: 'sign_in_provider',
      }),
    });

    const button = errorBlock()?.querySelector(
      '[data-action="sign-in-provider"]',
    ) as HTMLButtonElement | null;
    expect(button?.textContent).toBe('Sign in to DeepSeek');

    postMessage.mockClear();
    button?.click();
    expect(postMessage).toHaveBeenCalledWith({
      origin: 'chat',
      epoch: 0,
      type: 'resolveTurnFailure',
      payload: { kind: 'sign-in-provider', provider: 'deepseek' },
    });
  });

  it('goes on with the work when the turn ran out of steps', () => {
    const postMessage = boot();
    deliver({
      type: 'turnUnfinished',
      payload: presentUnfinishedTurn({ message: 'Out of steps.', code: 'step_limit_reached' }),
    });
    const goOn = errorBlock()?.querySelector(
      '[data-action="continue-turn"]',
    ) as HTMLButtonElement | null;
    expect(goOn?.textContent).toBe('Continue');

    goOn?.click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'sendMessage',
        payload: expect.objectContaining({ text: 'Continue' }),
      }),
    );
    expect(errorBlock()).toBeNull();
  });

  const cutOffConversation = {
    threadId: 'thread-1',
    title: 'Developer session',
    trustMode: 'byok',
    transcriptTruncated: false,
    messages: [
      { role: 'user', text: 'Go' },
      { role: 'assistant', text: 'Halfway' },
    ],
    unfinishedTurn: presentUnfinishedTurn({
      message: 'Out of steps.',
      code: 'step_limit_reached',
    }),
  };
  const goOnButtons = () => document.querySelectorAll('[data-action="continue-turn"]');

  it('offers to go on from a stored turn that ran out of steps, once', () => {
    const postMessage = boot();
    deliver({ type: 'conversationLoaded', payload: cutOffConversation });
    expect(errorBlock()?.querySelector('.error-headline')?.textContent).toContain('step limit');
    deliver({ type: 'turnUnfinished', payload: cutOffConversation.unfinishedTurn });
    deliver({ type: 'transcriptRefreshed', payload: { conversation: cutOffConversation } });
    expect(goOnButtons()).toHaveLength(1);

    (goOnButtons()[0] as HTMLButtonElement).click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'sendMessage',
        payload: expect.objectContaining({ text: 'Continue' }),
      }),
    );
    expect(goOnButtons()).toHaveLength(0);
  });

  it.each([
    ['a typed message', () => sendTurn('Do something else')],
    [
      'a queued message starting',
      () =>
        deliver({
          type: 'turnStarted',
          payload: { queued: true, queueRemaining: 0, clientMessageId: 'msg-9', text: 'Next' },
        }),
    ],
    [
      'a message the editor sent',
      () => deliver({ type: 'sentContext', payload: { clientMessageId: 'msg-9', entries: [] } }),
    ],
    ['a running turn picked up again', () => deliver({ type: 'turnResumed' })],
  ])('stops offering to go on after %s', (_what, happen) => {
    boot();
    deliver({ type: 'conversationLoaded', payload: cutOffConversation });
    expect(goOnButtons()).toHaveLength(1);
    happen();
    expect(goOnButtons()).toHaveLength(0);
  });

  it('only says so when an answer was cut for a reason going on does not mend', () => {
    boot();
    deliver({
      type: 'turnUnfinished',
      payload: presentUnfinishedTurn({ message: 'Too long.', code: 'output_limit_reached' }),
    });
    expect(errorBlock()?.querySelector('.error-headline')?.textContent).toContain('maximum length');
    expect(errorBlock()?.querySelector('button')).toBeNull();
  });

  it('offers no action button when the runtime named none', () => {
    boot();
    deliver({
      type: 'error',
      payload: presentTurnFailure({
        code: 'interrupted',
        message: 'stopped',
        retryable: false,
        action: 'none',
      }),
    });

    expect(errorBlock()?.querySelector('[data-action]')).toBeNull();
  });

  it('leads with the sentence and keeps the provider text collapsed', () => {
    boot();
    deliver({ type: 'error', payload: presentChatError(DEEPSEEK_400) });

    const block = errorBlock();
    expect(block?.querySelector('.error-headline')?.textContent).toBe(
      'DeepSeek rejected the request.',
    );
    expect(block?.dataset.category).toBeUndefined();
    expect(block?.getAttribute('data-error-category')).toBe('provider');

    const toggle = block?.querySelector('.error-details-toggle') as HTMLButtonElement | null;
    const detailText = block?.querySelector('.error-detail-text') as HTMLElement | null;
    expect(toggle).not.toBeNull();
    expect(toggle?.textContent).toContain('Details');
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(detailText?.hidden).toBe(true);
    expect(detailText?.textContent).toBe(DEEPSEEK_400);
  });

  it('does not offer Retry before any turn has been sent', () => {
    boot();

    deliver({ type: 'error', payload: presentChatError('[openai] Rate limited, retry after 30s') });

    expect(errorBlock()?.querySelector('.error-retry')).toBeNull();
  });

  it('offers Retry for a transient failure and withholds it for a rejected request', () => {
    boot();
    sendTurn('count to three');

    deliver({ type: 'error', payload: presentChatError(DEEPSEEK_400) });
    expect(errorBlock()?.querySelector('.error-retry')).toBeNull();

    deliver({ type: 'error', payload: presentChatError('[openai] Rate limited, retry after 30s') });
    const blocks = document.querySelectorAll('.message.error');
    expect(blocks[blocks.length - 1]?.querySelector('.error-retry')).not.toBeNull();
  });

  it('resends the same turn under a fresh id and clears the error block', () => {
    const postMessage = boot();
    sendTurn('count to three');
    const first = postMessage.mock.calls.find(([msg]) => msg.type === 'sendMessage')?.[0] as {
      payload: { text: string; clientMessageId: string };
    };
    postMessage.mockClear();

    deliver({
      type: 'error',
      payload: presentChatError('Network error (https://x): dns failure', 'DeepSeek'),
    });
    (errorBlock()?.querySelector('.error-retry') as HTMLButtonElement).click();

    const resend = postMessage.mock.calls.find(([msg]) => msg.type === 'sendMessage')?.[0] as {
      payload: { text: string; clientMessageId: string; followUpBehavior?: string };
    };
    expect(resend.payload.text).toBe('count to three');
    expect(resend.payload.clientMessageId).not.toBe(first.payload.clientMessageId);
    expect(resend.payload.followUpBehavior).toBeUndefined();
    expect(errorBlock()).toBeNull();
  });

  it('forgets the turn when the conversation changes, so Retry cannot revive it', () => {
    boot();
    sendTurn('count to three');

    deliver({ type: 'conversationCleared' });
    deliver({
      type: 'error',
      payload: presentChatError('Network error (https://x): dns failure', 'DeepSeek'),
    });

    expect(errorBlock()?.querySelector('.error-retry')).toBeNull();
  });
});
