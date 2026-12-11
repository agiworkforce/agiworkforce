import { describe, expect, it } from 'vitest';
import { CONTEXT_WINDOW_FULL_CODE, classifyManagedQuotaErrorCode } from '@agiworkforce/types';
import {
  contextWindowFullMessage,
  contextWindowNewChatWithSummaryLabel,
  contextWindowUpgradeLabel,
  continuedFromLabel,
  readContextWindowFullDetails,
  resolveContextWindowAlmostFull,
  resolveContextWindowFull,
} from '../context-window-full';

describe('resolveContextWindowFull', () => {
  it('answers only the full-chat code', () => {
    expect(
      resolveContextWindowFull({
        errorCode: 'message_too_long',
        isTemporary: false,
        planTier: 'free',
      }),
    ).toBeNull();
    expect(
      resolveContextWindowFull({ errorCode: undefined, isTemporary: false, planTier: 'free' }),
    ).toBeNull();
  });

  it('is never a managed quota block, so no surface turns it into an Upgrade-only paywall', () => {
    expect(classifyManagedQuotaErrorCode(CONTEXT_WINDOW_FULL_CODE)).toBeNull();
  });

  it('offers a summary and Upgrade on Free, from the catalog when the server details are absent', () => {
    expect(
      resolveContextWindowFull({
        errorCode: CONTEXT_WINDOW_FULL_CODE,
        isTemporary: false,
        planTier: 'free',
      }),
    ).toEqual({ continueWithSummary: true, showUpgrade: true });
  });

  it('offers no summary for a temporary chat', () => {
    expect(
      resolveContextWindowFull({
        errorCode: CONTEXT_WINDOW_FULL_CODE,
        isTemporary: true,
        planTier: 'free',
      })?.continueWithSummary,
    ).toBe(false);
  });

  it('offers no Upgrade on a plan whose chats are bounded only by the model', () => {
    expect(
      resolveContextWindowFull({
        errorCode: CONTEXT_WINDOW_FULL_CODE,
        isTemporary: false,
        planTier: 'max',
      })?.showUpgrade,
    ).toBe(false);
  });

  it('prefers the details the server stated', () => {
    expect(
      resolveContextWindowFull({
        errorCode: CONTEXT_WINDOW_FULL_CODE,
        details: { continue_with_summary: false, show_upgrade_cta: false },
        isTemporary: false,
        planTier: 'free',
      }),
    ).toEqual({ continueWithSummary: false, showUpgrade: false });
  });
});

describe('a full chat holding Local or own-key messages', () => {
  it('offers no New chat over the server details, since the server refuses to summarize it', () => {
    expect(
      resolveContextWindowFull({
        errorCode: CONTEXT_WINDOW_FULL_CODE,
        details: { continue_with_summary: true, show_upgrade_cta: true },
        isTemporary: false,
        planTier: 'free',
        holdsLocalOrOwnKeyMessages: true,
      }),
    ).toEqual({ continueWithSummary: false, showUpgrade: true, holdsLocalOrOwnKey: true });
  });

  it('keeps New chat on a temporary chat, whose new chat carries no summary', () => {
    expect(
      resolveContextWindowFull({
        errorCode: CONTEXT_WINDOW_FULL_CODE,
        isTemporary: true,
        planTier: 'free',
        holdsLocalOrOwnKeyMessages: true,
      })?.holdsLocalOrOwnKey,
    ).toBeUndefined();
  });

  it('says why in one line, with no count or reset time', () => {
    const text = contextWindowFullMessage({
      continueWithSummary: false,
      showUpgrade: true,
      holdsLocalOrOwnKey: true,
    });
    expect(text).toBe("Full. This chat can't be summarized.");
    expect(text).not.toMatch(/\d|%|reset/i);
  });
});

describe('resolveContextWindowAlmostFull', () => {
  const notice = { stage: 'almost_full', continue_with_summary: true, show_upgrade_cta: true };

  it('reads the notice the server put on an answered turn', () => {
    expect(resolveContextWindowAlmostFull({ notice, isTemporary: false })).toEqual({
      stage: 'almost_full',
      continueWithSummary: true,
      showUpgrade: true,
    });
  });

  it('answers nothing without a well-formed almost-full notice', () => {
    for (const value of [
      null,
      undefined,
      'almost_full',
      [],
      { stage: 'full', continue_with_summary: true, show_upgrade_cta: true },
      { stage: 'almost_full', continue_with_summary: 'yes', show_upgrade_cta: true },
      { continue_with_summary: true, show_upgrade_cta: true },
    ]) {
      expect(resolveContextWindowAlmostFull({ notice: value, isTemporary: false })).toBeNull();
    }
  });

  it('offers no summary for a chat holding Local or own-key messages', () => {
    expect(
      resolveContextWindowAlmostFull({
        notice,
        isTemporary: false,
        holdsLocalOrOwnKeyMessages: true,
      }),
    ).toEqual({
      stage: 'almost_full',
      continueWithSummary: false,
      showUpgrade: true,
      holdsLocalOrOwnKey: true,
    });
  });

  it('says so in one short clause with no count, percentage or reset time', () => {
    const message = contextWindowFullMessage(
      resolveContextWindowAlmostFull({ notice, isTemporary: false })!,
    );
    expect(message).toBe('This chat is almost full.');
    expect(message).not.toMatch(/\d|%/);
    expect(contextWindowNewChatWithSummaryLabel()).toBe('New chat with summary');
    expect(contextWindowUpgradeLabel()).toBe('Upgrade to continue here');
  });
});

describe('readContextWindowFullDetails', () => {
  it('rejects a malformed body', () => {
    expect(readContextWindowFullDetails(null)).toBeNull();
    expect(readContextWindowFullDetails({ continue_with_summary: 'yes' })).toBeNull();
    expect(readContextWindowFullDetails([true, true])).toBeNull();
  });
});

describe('contextWindowFullMessage', () => {
  it('reads as one short clause for every variant, with no count, percentage or reset time', () => {
    const variants = [
      { continueWithSummary: true, showUpgrade: true },
      { continueWithSummary: true, showUpgrade: false },
      { continueWithSummary: false, showUpgrade: true },
      { continueWithSummary: false, showUpgrade: false },
    ].map(contextWindowFullMessage);
    for (const text of variants) {
      expect(text).toBe('This chat is full.');
      expect(text).not.toMatch(/\d|%|reset/i);
    }
  });
});

describe('continuedFromLabel', () => {
  it('links the original by its title', () => {
    expect(continuedFromLabel({ conversationId: 'c1', title: 'Trip plan' })).toEqual({
      before: 'Continued from ',
      linkText: 'Trip plan',
      after: '',
    });
  });

  it('names an earlier chat with no link once the original is gone', () => {
    expect(continuedFromLabel({ conversationId: null, title: null })).toEqual({
      before: 'Continued from an earlier chat',
      linkText: null,
      after: '',
    });
    expect(continuedFromLabel({ conversationId: null, title: 'Trip plan' }).linkText).toBeNull();
  });

  it('links an untitled original by the whole line', () => {
    expect(continuedFromLabel({ conversationId: 'c1', title: '  ' })).toEqual({
      before: '',
      linkText: 'Continued from an earlier chat',
      after: '',
    });
  });
});
