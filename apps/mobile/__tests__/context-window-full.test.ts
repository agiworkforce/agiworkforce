import { CONTEXT_WINDOW_FULL_CODE } from '@agiworkforce/types';
import {
  CONTEXT_FULL_COPY,
  contextWindowFullDetailsFromBody,
  contextWindowFullFailureDetails,
  contextWindowFullState,
  contextWindowFullText,
  planRefusesFullChats,
  threadHoldsLocalOrOwnKeyMessages,
  refusedTurnDraft,
} from '@/src/features/chat/contextWindowFull';
import { offersModelSwitch } from '@/services/apiErrors';
import type { ChatMessage } from '@/types/chat';

function row(id: string, fields: Partial<ChatMessage>): ChatMessage {
  return {
    id,
    conversationId: 'c1',
    role: 'assistant',
    content: '',
    createdAt: '2026-12-05T10:00:00.000Z',
    ...fields,
  } as ChatMessage;
}

function refused(contextWindow?: { continue_with_summary: boolean; show_upgrade_cta: boolean }) {
  return row('a2', {
    metadata: {
      streamError: {
        message: 'This chat is full. Start a new chat to keep going.',
        code: CONTEXT_WINDOW_FULL_CODE,
        ...(contextWindow ? { contextWindow } : {}),
      },
    },
  });
}

const refusalBody = {
  error: {
    type: 'invalid_request_error',
    code: CONTEXT_WINDOW_FULL_CODE,
    message: 'This chat is full. Start a new chat to keep going.',
    context_window: { continue_with_summary: true, show_upgrade_cta: true },
  },
};

describe('context window full: the refusal', () => {
  it('reads the server details from the error envelope', () => {
    expect(contextWindowFullDetailsFromBody(refusalBody)).toEqual({
      continue_with_summary: true,
      show_upgrade_cta: true,
    });
    expect(contextWindowFullDetailsFromBody({ error: { code: 'x' } })).toBeUndefined();
    expect(contextWindowFullDetailsFromBody(undefined)).toBeUndefined();
  });

  it('keeps the details on the refused row only for this code', () => {
    expect(
      contextWindowFullFailureDetails({ code: CONTEXT_WINDOW_FULL_CODE, body: refusalBody }),
    ).toEqual({ contextWindow: { continue_with_summary: true, show_upgrade_cta: true } });
    expect(
      contextWindowFullFailureDetails({ code: 'message_too_long', body: refusalBody }),
    ).toEqual({});
  });

  it('offers no model switch: the cap is the plan, not the model', () => {
    expect(offersModelSwitch(CONTEXT_WINDOW_FULL_CODE)).toBe(false);
  });
});

describe('context window full: the card state', () => {
  const base = {
    temporary: false,
    planTier: 'free',
    purchasesAvailable: true,
    holdsLocalOrOwnKeyMessages: false,
  };

  it('shows nothing unless the last row is a settled refusal', () => {
    expect(contextWindowFullState({ ...base, latestMessage: undefined })).toBeNull();
    expect(contextWindowFullState({ ...base, latestMessage: row('a', {}) })).toBeNull();
    expect(
      contextWindowFullState({ ...base, latestMessage: { ...refused(), isStreaming: true } }),
    ).toBeNull();
    expect(
      contextWindowFullState({
        ...base,
        latestMessage: row('a', { metadata: { streamError: { message: 'x', code: 'other' } } }),
      }),
    ).toBeNull();
  });

  it("follows the server's answer when the row carries it", () => {
    const state = contextWindowFullState({
      ...base,
      latestMessage: refused({ continue_with_summary: true, show_upgrade_cta: false }),
    });
    expect(state).toEqual({ continueWithSummary: true, showUpgrade: false });
  });

  it('falls back to the plan rules for a row synced without the details', () => {
    expect(contextWindowFullState({ ...base, latestMessage: refused() })).toEqual({
      continueWithSummary: true,
      showUpgrade: true,
    });
  });

  it('never offers Upgrade in a build that sells nothing', () => {
    const state = contextWindowFullState({
      ...base,
      purchasesAvailable: false,
      latestMessage: refused({ continue_with_summary: true, show_upgrade_cta: true }),
    });
    expect(state?.showUpgrade).toBe(false);
    expect(contextWindowFullText(state!)).toBe(CONTEXT_FULL_COPY.full);
  });

  it('opens a blank chat with no summary from a temporary chat', () => {
    const state = contextWindowFullState({
      ...base,
      temporary: true,
      latestMessage: refused({ continue_with_summary: true, show_upgrade_cta: true }),
    });
    expect(state?.continueWithSummary).toBe(false);
    expect(contextWindowFullText(state!)).toBe(CONTEXT_FULL_COPY.full);
  });

  it('offers no New chat for a thread holding own-key or local messages, and says why', () => {
    const thread = [
      row('u1', { role: 'user', content: 'hi' }),
      row('a1', { content: 'hello', metadata: { privacyMode: 'byok' } }),
      refused({ continue_with_summary: true, show_upgrade_cta: true }),
    ];
    expect(threadHoldsLocalOrOwnKeyMessages(thread)).toBe(true);
    expect(
      threadHoldsLocalOrOwnKeyMessages([row('a', { metadata: { privacyMode: 'managed' } })]),
    ).toBe(false);
    const state = contextWindowFullState({
      ...base,
      latestMessage: thread.at(-1),
      holdsLocalOrOwnKeyMessages: true,
    });
    expect(state).toEqual({
      continueWithSummary: false,
      showUpgrade: true,
      holdsLocalOrOwnKey: true,
    });
    expect(contextWindowFullText(state!)).toBe(CONTEXT_FULL_COPY.localOrOwnKey);
  });

  it.each([
    ['a local runtime id on the message', { model: 'ollama/fixture-local-model' }],
    ['a local model id on the message', { model: 'local:ollama/fixture-local-model' }],
    [
      'a local runtime id in the message metadata',
      { metadata: { model: 'ollama/fixture-local-model' } },
    ],
    ['an own-key-only provider id on the message', { model: 'nvidia/fixture-model' }],
  ])('reads %s as the server does', (_label, fields) => {
    expect(
      threadHoldsLocalOrOwnKeyMessages([
        row('a0', { metadata: { privacyMode: 'managed' } }),
        row('a1', fields as Partial<ChatMessage>),
      ]),
    ).toBe(true);
  });

  it("counts the chat's own model", () => {
    const managed = [row('a0', { metadata: { privacyMode: 'managed' } })];
    expect(threadHoldsLocalOrOwnKeyMessages(managed, 'local:ollama/fixture-local-model')).toBe(
      true,
    );
    expect(threadHoldsLocalOrOwnKeyMessages(managed, null)).toBe(false);
  });

  it('reads as one short clause in every case, with no count or meter', () => {
    expect(contextWindowFullText({ continueWithSummary: true, showUpgrade: true })).toBe(
      'This chat is full.',
    );
    expect(contextWindowFullText({ continueWithSummary: false, showUpgrade: false })).toBe(
      'This chat is full.',
    );
    for (const text of Object.values(CONTEXT_FULL_COPY)) expect(text).not.toMatch(/\d/);
  });
});

describe('context window full: around the card', () => {
  it('carries the refused question to the new chat as a draft', () => {
    const thread = [
      row('u1', { role: 'user', content: 'first' }),
      row('a1', { content: 'answer' }),
      row('u2', { role: 'user', content: 'the refused question' }),
      refused(),
    ];
    expect(refusedTurnDraft(thread)).toBe('the refused question');
    expect(refusedTurnDraft(thread.slice(0, 2))).toBeUndefined();
  });

  it('hides the getting-long hint only on plans that refuse a full chat', () => {
    expect(planRefusesFullChats('free')).toBe(true);
    expect(planRefusesFullChats('premium')).toBe(false);
    expect(planRefusesFullChats('premium')).toBe(false);
    expect(planRefusesFullChats('byok')).toBe(false);
  });
});
