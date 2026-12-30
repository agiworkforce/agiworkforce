import { describe, expect, it } from 'vitest';
import {
  AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
  isChineseHqProvider,
} from '@agiworkforce/compliance';
import { getModelMetadataById, getRoutingSlotModel, listChatModels } from '@agiworkforce/types';
import {
  NO_ROUTE_MESSAGE,
  resolveChromeManagedChatRoute,
} from '../src/features/cloud-bridge/managedChatRouting';
import {
  resolveAutoRoute,
  requestsPageAction,
  routingTaskTypeForPageTurn,
} from '@agiworkforce/routing';
import {
  CHAT_BROWSER_TASK_TOOL,
  CHAT_READ_PAGE_TOOL,
} from '../src/features/computer-use/chatBrowserTools';

describe('Chrome Managed Cloud routing', () => {
  it('resolves Auto through the Chrome managed-chat profile', () => {
    const decision = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'Summarize the key points in this page.',
      subscriptionTier: 'free',
      history: [],
    });

    expect(decision.status).toBe('selected');
    if (decision.status === 'selected') {
      expect(decision.modelKey).toBeTruthy();
      expect(decision.harnessId).not.toBe('ollama/chat');
    }
  });

  it('answers a reasoning question in Auto without a provider that needs its own opt-in', () => {
    const decision = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'Prove step by step that the square root of two is irrational.',
      subscriptionTier: 'premium',
      history: [],
    });

    expect(decision).toMatchObject({ status: 'selected', taskType: 'reasoning' });
    if (decision.status !== 'selected') return;
    for (const modelKey of [decision.modelKey, ...decision.fallbacks.map((f) => f.modelKey)]) {
      expect(isChineseHqProvider(getModelMetadataById(modelKey)?.provider ?? '')).toBe(false);
    }
  });

  it('preserves a still-eligible route for cache continuity', () => {
    const first = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'Explain this article.',
      subscriptionTier: 'free',
      history: [],
    });
    expect(first.status).toBe('selected');
    if (first.status !== 'selected') return;

    const next = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'Now make that explanation shorter.',
      subscriptionTier: 'free',
      history: [{ role: 'user', content: 'Explain this article.' }],
      currentModelKey: first.modelKey,
      previousTaskType: first.taskType,
    });

    expect(next.status).toBe('selected');
    if (next.status === 'selected') expect(next.modelKey).toBe(first.modelKey);
  });

  it('routes image attachments only to a model admitted for multimodal input', () => {
    const decision = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'What is shown here?',
      subscriptionTier: 'free',
      history: [],
      attachments: [{ mime: 'image/png', type: 'image' }],
    });

    expect(decision.status).toBe('selected');
    if (decision.status === 'selected') expect(decision.taskType).toBe('multimodal');
  });

  it('routes a browser-task prompt in chat to a model that can drive the browser', () => {
    const decision = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'On this page, scroll to the Climate section and tell me the record high temperature.',
      subscriptionTier: 'ultra',
      history: [],
    });

    expect(decision.status).toBe('selected');
    if (decision.status === 'selected') expect(decision.taskType).toBe('computer-use');
  });

  it('sends a page action with act tools to the computer-use route and keeps a plain question on the general route', () => {
    const tools = [{ function: { name: CHAT_BROWSER_TASK_TOOL } }] as never;
    const action = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'On the careers page open in my tab, click the QA Lead job link.',
      subscriptionTier: 'max',
      history: [],
      tools,
    });
    expect(action.status).toBe('selected');
    if (action.status === 'selected') {
      expect(action.taskType).toBe('computer-use');
      expect(action.modelKey).toBe(getRoutingSlotModel('computer_use_balanced'));
    }
    // The same turn without act tools (the page not yet approved) has nothing to act with, which is
    // why the panel asks for the site before it sends one.
    const toolless = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'On the careers page open in my tab, click the QA Lead job link.',
      subscriptionTier: 'max',
      history: [],
    });
    if (toolless.status === 'selected') expect(toolless.taskType).not.toBe('computer-use');
    const question = resolveChromeManagedChatRoute({
      selection: 'auto',
      text: 'What is the pay range for this role?',
      subscriptionTier: 'max',
      history: [],
      tools,
    });
    expect(question.status).toBe('selected');
    if (question.status === 'selected') {
      expect(['general', 'simple_chat']).toContain(question.taskType);
      expect(question.modelKey).not.toBe(getRoutingSlotModel('computer_use_balanced'));
    }
  });

  it('fails closed for an unknown selection instead of crossing to Local or BYOK', () => {
    const decision = resolveChromeManagedChatRoute({
      selection: 'invented-provider/model',
      text: 'Hello',
      subscriptionTier: 'max',
      history: [],
    });

    expect(decision).toMatchObject({
      status: 'unavailable',
      code: 'unknown_selection',
    });
  });

  describe('a browser-action turn on an account that lacks the model reserved for browser actions', () => {
    const ACTION_TEXT =
      'On this page, scroll to the Climate section and tell me the record high temperature.';

    // Accounts with one chat model, not the reserved one, that Auto can run an ordinary turn on.
    const singleModelAccounts = listChatModels()
      .map((model) => model.id)
      .filter(
        (id) =>
          id !== getRoutingSlotModel('browser_dom') &&
          resolveAutoRoute({
            selection: 'auto',
            taskType: 'general',
            subscriptionTier: 'ultra',
            trustMode: 'managed_cloud',
            admittedModelKeys: new Set([id]),
            excludedProviders: AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
          }).status === 'selected',
      );

    it('still gets a route, from the models the account does have', () => {
      expect(singleModelAccounts.length).toBeGreaterThan(0);
      for (const id of singleModelAccounts) {
        const decision = resolveChromeManagedChatRoute({
          selection: 'auto',
          text: ACTION_TEXT,
          subscriptionTier: 'ultra',
          history: [],
          admittedModelKeys: new Set([id]),
        });
        expect(decision.status === 'selected' && decision.modelKey, id).toBe(id);
      }
    });

    it('takes the second turn of a chat that already acted to a model call', () => {
      for (const id of singleModelAccounts) {
        const decision = resolveChromeManagedChatRoute({
          selection: 'auto',
          text: 'Now add the phone number 555-0142 and click submit on the form.',
          subscriptionTier: 'ultra',
          history: [
            { role: 'user', content: 'Fill this form, do not submit.' },
            { role: 'assistant', content: 'Filled.' },
          ],
          currentModelKey: id,
          previousTaskType: 'agentic',
          admittedModelKeys: new Set([id]),
        });
        expect(decision.status, id).toBe('selected');
      }
    });

    it.each([false, true])(
      'serves the second turn of the QA chat, which the routing contract alone refused (act tools: %s)',
      (withTools) => {
        // Turn 1 was served by the model the browser-action slot names. Turn 2 classifies as
        // reasoning, whose preferred model this account does not have: that used to end the turn
        // with "model … is not available for this account" and no model call.
        const served = getRoutingSlotModel('browser_dom');
        const text = 'Now add the phone number 555-0142 and submit the form.';
        const request = {
          selection: 'auto',
          text,
          subscriptionTier: 'ultra',
          history: [
            { role: 'user' as const, content: 'Fill this form ... do not submit.' },
            { role: 'assistant' as const, content: 'Filled.' },
          ],
          currentModelKey: served,
          previousTaskType: 'agentic' as const,
          admittedModelKeys: new Set([served]),
          ...(withTools
            ? { tools: [{ function: { name: CHAT_BROWSER_TASK_TOOL } }] as never }
            : {}),
        };
        const decision = resolveChromeManagedChatRoute(request);
        expect(decision.status).toBe('selected');
        if (decision.status === 'selected') expect(decision.modelKey).toBe(served);
      },
    );

    it('does not move a model the user named to another one', () => {
      const served = getRoutingSlotModel('browser_dom');
      const named = listChatModels().find((model) => model.id !== served)!;
      const decision = resolveChromeManagedChatRoute({
        selection: named.id,
        text: 'Now add the phone number 555-0142 and submit the form.',
        subscriptionTier: 'ultra',
        history: [],
        admittedModelKeys: new Set([served]),
      });
      expect(decision.status).toBe('unavailable');
    });

    it('never puts a catalog id in the line the user reads when nothing qualifies', () => {
      expect(NO_ROUTE_MESSAGE).not.toMatch(/[a-z]+-\d|gpt|claude|gemini|qwen|llama/i);
      const reserved = getRoutingSlotModel('browser_dom');
      expect(NO_ROUTE_MESSAGE).not.toContain(reserved);
    });
  });

  it('serves a page action on a model the user named, instead of refusing it as unroutable', () => {
    const named = getRoutingSlotModel('browser_dom');
    for (const text of [
      'Find "closedby" on this page and scroll to where it is explained.',
      'Click the apply button and fill in my details.',
    ]) {
      const decision = resolveChromeManagedChatRoute({
        selection: named,
        text,
        subscriptionTier: 'enterprise',
        history: [],
        tools: [{ function: { name: CHAT_BROWSER_TASK_TOOL } }] as never,
        admittedModelKeys: new Set([named]),
      });
      expect(decision.status, text).toBe('selected');
    }
  });

  describe('the intent a page turn states to routing', () => {
    const tools = [{ function: { name: CHAT_BROWSER_TASK_TOOL } }] as never;
    const readOnly = [{ function: { name: CHAT_READ_PAGE_TOOL } }] as never;

    it.each([
      'Now add the phone number 555-0142 and submit the form.',
      'Click the apply button and fill in my details.',
      'Open the first job, then go to its application page.',
      'Scroll down to the "Ecology" section on this page and quote its first sentence.',
      'Find "coral bleaching" on this page.',
      'Search the page for the word reef.',
      'Type "Komodo dragon" into the search box and run the search.',
    ])('treats "%s" as acting on the page', (text) => {
      expect(requestsPageAction(text)).toBe(true);
      expect(routingTaskTypeForPageTurn('simple_chat', { tools, text })).toBe('computer-use');
    });

    it.each([
      'What jobs are listed on this page?',
      'Summarize this article',
      'Is the salary range on this page above 100k?',
    ])('leaves "%s" as a question', (text) => {
      expect(requestsPageAction(text)).toBe(false);
      expect(routingTaskTypeForPageTurn('simple_chat', { tools, text })).toBe('simple_chat');
    });

    it('does not raise a turn that is only offered the read tool', () => {
      expect(
        routingTaskTypeForPageTurn('simple_chat', { tools: readOnly, text: 'Click the button.' }),
      ).toBe('simple_chat');
    });
  });
});
