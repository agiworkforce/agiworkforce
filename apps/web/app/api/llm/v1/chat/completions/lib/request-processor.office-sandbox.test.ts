import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { E2B_CHAT_TEMPLATE_ENV, OFFICE_SANDBOX_SKILLS_ENV } from '@/lib/e2b/chat-template';

import {
  applyImplicitManagedToolIntent,
  codeCanReadLongTextFiles,
  type ChatCompletionRequest,
} from './request-processor';

const DECK_PROMPT =
  'Make a five-slide PowerPoint deck introducing a neighborhood composting program.';

function deckTurn(overrides: Partial<ChatCompletionRequest> = {}): ChatCompletionRequest {
  return {
    model: 'catalog-model',
    stream: true,
    messages: [{ role: 'user', content: DECK_PROMPT }],
    ...overrides,
  } as ChatCompletionRequest;
}

function intent(
  request: ChatCompletionRequest,
  planTier: string,
  surface: 'web' | 'cli' = 'web',
  prompt = DECK_PROMPT,
) {
  applyImplicitManagedToolIntent(request, { prompt, taskType: 'agentic', planTier, surface });
  return request;
}

describe('a file-creation turn gets the code sandbox', () => {
  beforeEach(() => {
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    vi.stubEnv('E2B_API_KEY', 'e2b-test-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('turns code execution on for a paid plan once the office template is set', () => {
    vi.stubEnv(E2B_CHAT_TEMPLATE_ENV, 'office-template');
    const request = intent(deckTurn(), 'premium');
    expect(request.office_creation).toBe(true);
    expect(request.code_execution).toBe(true);
  });

  it('leaves the Free plan and a local-only account on the file tool alone', () => {
    vi.stubEnv(E2B_CHAT_TEMPLATE_ENV, 'office-template');
    for (const plan of ['free', 'local-only', 'byok']) {
      const request = intent(deckTurn(), plan);
      expect(request.office_creation, plan).toBe(true);
      expect(request.code_execution, plan).toBeUndefined();
    }
  });

  it('stays off without the office template, a sandbox that can start, or when the switch is 0', () => {
    expect(intent(deckTurn(), 'premium').code_execution).toBeUndefined();
    vi.stubEnv(E2B_CHAT_TEMPLATE_ENV, 'office-template');
    vi.stubEnv('AGI_E2B_EXECUTION', '0');
    expect(intent(deckTurn(), 'premium').code_execution).toBeUndefined();
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    vi.stubEnv(OFFICE_SANDBOX_SKILLS_ENV, '0');
    expect(intent(deckTurn(), 'premium').code_execution).toBeUndefined();
  });

  it('keeps a choice the caller made and a prompt that says not to run code', () => {
    vi.stubEnv(E2B_CHAT_TEMPLATE_ENV, 'office-template');
    expect(intent(deckTurn({ code_execution: false }), 'premium').code_execution).toBe(false);
    expect(
      intent(deckTurn(), 'premium', 'web', `${DECK_PROMPT} Do not run code.`).code_execution,
    ).toBeUndefined();
  });

  it('leaves developer surfaces that run their own file tools alone', () => {
    vi.stubEnv(E2B_CHAT_TEMPLATE_ENV, 'office-template');
    expect(intent(deckTurn(), 'premium', 'cli').code_execution).toBeUndefined();
  });

  it('does nothing on a turn that creates no file', () => {
    vi.stubEnv(E2B_CHAT_TEMPLATE_ENV, 'office-template');
    const prompt = 'What is a good way to start composting at home?';
    const request = intent(
      deckTurn({ messages: [{ role: 'user', content: prompt }] }),
      'premium',
      'web',
      prompt,
    );
    expect(request.office_creation).toBeUndefined();
    expect(request.code_execution).toBeUndefined();
  });
});

describe('a text file too long to send whole gets the code sandbox (E2E-65)', () => {
  const QUESTION = 'Which route had the most late runs?';
  const streamed = { stream: true } as ChatCompletionRequest;
  const read = (
    request: ChatCompletionRequest,
    planTier: string,
    surface: 'web' | 'cli' = 'web',
    prompt = QUESTION,
  ) => codeCanReadLongTextFiles(request, { surface, planTier, prompt });

  beforeEach(() => {
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
    vi.stubEnv('E2B_API_KEY', 'e2b-test-key');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lets code read the file on a paid plan whose sandbox can start', () => {
    expect(read(streamed, 'premium')).toBe(true);
  });

  it('keeps the file whole on Free, the developer surfaces, an opt-out, a caller choice and no sandbox', () => {
    expect(read(streamed, 'free')).toBe(false);
    expect(read(streamed, 'premium', 'cli')).toBe(false);
    expect(read(streamed, 'premium', 'web', `${QUESTION} Do not run code.`)).toBe(false);
    expect(read({ ...streamed, code_execution: false }, 'premium')).toBe(false);
    vi.stubEnv('AGI_E2B_EXECUTION', '0');
    expect(read(streamed, 'premium')).toBe(false);
  });

  it('turns code execution on for a file left to the sandbox, keeping a caller choice', () => {
    const turn = (overrides: Partial<ChatCompletionRequest> = {}) => {
      const request = {
        model: 'catalog-model',
        stream: true,
        messages: [{ role: 'user', content: QUESTION }],
        ...overrides,
      } as ChatCompletionRequest;
      applyImplicitManagedToolIntent(request, {
        prompt: QUESTION,
        taskType: 'general',
        planTier: 'premium',
        surface: 'web',
        textFileLeftToSandbox: true,
      });
      return request;
    };
    expect(turn().code_execution).toBe(true);
    expect(turn({ code_execution: false }).code_execution).toBe(false);
  });
});
