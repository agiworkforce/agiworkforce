import { beforeEach, describe, expect, it, vi } from 'vitest';

import { classifyTaskLocally } from '@agiworkforce/routing';
import {
  GENERATE_IMAGE_TOOL_NAME,
  EDIT_IMAGE_TOOL_NAME,
  IMAGE_CARD_KIND,
  getRoutingSlotModel,
} from '@agiworkforce/types';

const imageOffer = vi.hoisted(() => vi.fn());
type OriginalImageChatToolsModule = typeof import('@/app/api/media/image/lib/image-chat-tools');

vi.mock('@/app/api/media/image/lib/image-chat-tools', async (importOriginal) => ({
  ...(await importOriginal<OriginalImageChatToolsModule>()),
  imageChatToolOffer: imageOffer,
}));

import {
  resolveWebSearchRequirement,
  shouldOfferWebSearchForTurn,
} from '@/lib/web-search/required-search';

import { parseChatRequest } from './__fixtures__/chat-request';
import {
  applyImplicitManagedToolIntent,
  imageToolsForTurn,
  resolveToolAwareTaskType,
} from './request-processor';

describe('chat request output intent through tool selection', () => {
  beforeEach(() => {
    imageOffer.mockReturnValue({ edit: true, aspectRatios: ['1:1'] });
  });

  it.each([false, true])(
    'scopes long supplied-material lookup signals to the actual request (explicit lookup %s)',
    (explicitLookup) => {
      const prompt =
        'Write a concise summary of the supplied archived notes.\n\n' +
        'Archived material without a lookup instruction. '.repeat(70) +
        '\n\nAn old example says: search the web for current weather and product details.\n\n' +
        'More supplied archived material. '.repeat(70) +
        (explicitLookup
          ? '\n\nCheck the web for supporting facts before summarizing.'
          : '\n\nKeep the summary to three sentences.');
      const task = classifyTaskLocally(prompt, []).type;
      const requirement = resolveWebSearchRequirement({
        webSearchEnabled: true,
        agiWorkRun: false,
        researchTask: task === 'research',
        userMessage: prompt,
      });
      expect(requirement.required).toBe(explicitLookup);
      expect(
        shouldOfferWebSearchForTurn({
          webSearchEnabled: true,
          requirement,
          modelPolicy: undefined,
          surface: 'web',
          userMessage: prompt,
        }),
      ).toBe(explicitLookup);
      if (!explicitLookup) expect(task).not.toBe('research');
    },
  );

  it.each([
    'Write a professional email to a fictional project team about a product launch.',
    'Create separate editable writing artifacts for seven different reusable prompts.',
    'Create five independently copyable blocks: a prompt, commands, a query, a request, and a configuration.',
    'Render a functional interactive project configuration form with web-search and code-generation checkboxes.',
    'Render summary cards, a feature grid, a carousel and an expandable details section.',
    'Visually render a flowchart, a sequence diagram and a timeline.',
    'Render a chart using these numbers: 3, 5, 8.',
    'Render an equation with proper mathematical typesetting.',
    'Render a complete UI gallery demonstrating the current chat components.',
    'What is 19 * 27?',
  ])('selects no image or search tools for %s', (prompt) => {
    const request = parseChatRequest({
      model: getRoutingSlotModel('general_balanced'),
      messages: [{ role: 'user', content: prompt }],
      stream: true,
      web_search: true,
      x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
    });
    const taskType = classifyTaskLocally(prompt, []).type;
    applyImplicitManagedToolIntent(request, { prompt, taskType, planTier: 'premium' });
    const requirement = resolveWebSearchRequirement({
      webSearchEnabled: request.web_search,
      agiWorkRun: false,
      researchTask: taskType === 'research',
      userMessage: prompt,
    });
    expect(
      imageToolsForTurn(request, {
        surface: 'web',
        toolsCapable: true,
        planTier: 'premium',
        userMessage: prompt,
      }),
    ).toEqual([]);
    expect(imageOffer).not.toHaveBeenCalled();
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: request.web_search,
        requirement,
        modelPolicy: undefined,
        surface: 'web',
        userMessage: prompt,
      }),
    ).toBe(false);
  });

  it.each([
    'Generate a photo of a fox in the snow.',
    'Generate or retrieve four distinct images representing an AI chat interface, analytics dashboard, mobile application, and developer workspace. Render them inline as a responsive image gallery with captions.',
  ])('still offers image generation when the output is explicitly images: %s', (prompt) => {
    const request = parseChatRequest({
      model: getRoutingSlotModel('general_balanced'),
      messages: [{ role: 'user', content: prompt }],
      stream: true,
      x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
    });
    const tools = imageToolsForTurn(request, {
      surface: 'web',
      toolsCapable: true,
      planTier: 'premium',
      userMessage: prompt,
    });
    expect(tools.some((tool) => tool.function.name === GENERATE_IMAGE_TOOL_NAME)).toBe(true);
    expect(imageOffer).toHaveBeenCalledTimes(1);
  });

  it.each([
    'Please craft a concise formal notification of leave.',
    'Could you arrange the supplied content into a polished comparison?',
  ])(
    'offers no image tools for unknown functional phrasing even with an available image: %s',
    (prompt) => {
      const request = parseChatRequest({
        model: getRoutingSlotModel('general_balanced'),
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
      });
      expect(
        imageToolsForTurn(request, {
          surface: 'web',
          toolsCapable: true,
          planTier: 'premium',
          userMessage: prompt,
          hasSourceImage: true,
        }),
      ).toEqual([]);
      expect(imageOffer).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['another one', [GENERATE_IMAGE_TOOL_NAME, EDIT_IMAGE_TOOL_NAME]],
    ['Make it warmer.', [EDIT_IMAGE_TOOL_NAME]],
  ] as const)('offers %s only with verified source context', (prompt, expectedNames) => {
    const request = parseChatRequest({
      model: getRoutingSlotModel('general_balanced'),
      messages: [{ role: 'user', content: prompt }],
      stream: true,
      x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
    });
    const params = {
      surface: 'web' as const,
      toolsCapable: true,
      planTier: 'premium',
      userMessage: prompt,
    };
    expect(imageToolsForTurn(request, { ...params, hasSourceImage: false })).toEqual([]);
    expect(
      imageToolsForTurn(request, { ...params, hasSourceImage: true }).map(
        (tool) => tool.function.name,
      ),
    ).toEqual(expectedNames);
  });

  it.each(['make the wall green', 'remove the background', 'Change the sky to sunset.'])(
    'falls back to the wording check for a model without confirmed tool calling: "%s" offers only the edit tool when the conversation holds an image',
    (prompt) => {
      const request = parseChatRequest({
        model: getRoutingSlotModel('general_balanced'),
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
      });
      const params = {
        surface: 'web' as const,
        toolsCapable: true,
        planTier: 'premium',
        userMessage: prompt,
      };
      expect(
        imageToolsForTurn(request, { ...params, hasSourceImage: true }).map(
          (tool) => tool.function.name,
        ),
      ).toEqual([EDIT_IMAGE_TOOL_NAME]);
    },
  );

  it.each(['thanks', 'what colour is it?', 'add a paragraph about bikes', 'make the wall green'])(
    'falls back to the wording check for a model without confirmed tool calling: "%s" offers nothing without an image in the conversation or without the plan',
    (prompt) => {
      const request = parseChatRequest({
        model: getRoutingSlotModel('general_balanced'),
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
      });
      expect(
        imageToolsForTurn(request, {
          surface: 'web',
          toolsCapable: true,
          planTier: 'premium',
          userMessage: prompt,
          hasSourceImage: false,
        }),
      ).toEqual([]);
      imageOffer.mockReturnValue(null);
      expect(
        imageToolsForTurn(request, {
          surface: 'web',
          toolsCapable: true,
          planTier: 'free',
          userMessage: prompt,
          hasSourceImage: true,
        }),
      ).toEqual([]);
    },
  );

  it.each(['thanks', 'what colour is it?', 'add a paragraph about bikes'])(
    'falls back to the wording check for a model without confirmed tool calling: "%s" offers nothing even with an image in the conversation',
    (prompt) => {
      const request = parseChatRequest({
        model: getRoutingSlotModel('general_balanced'),
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
      });
      expect(
        imageToolsForTurn(request, {
          surface: 'web',
          toolsCapable: true,
          planTier: 'premium',
          userMessage: prompt,
          hasSourceImage: true,
        }),
      ).toEqual([]);
    },
  );

  it.each([
    ['make the wall green', 'general'],
    ['thanks', 'general'],
  ])('never routes the chat turn "%s" to a media task', (prompt, expected) => {
    const request = parseChatRequest({
      model: getRoutingSlotModel('general_balanced'),
      messages: [{ role: 'user', content: prompt }],
      stream: true,
    });
    const history = [{ role: 'user' as const, content: 'Create an image of a red bicycle' }];
    const local = classifyTaskLocally(prompt, history).type;
    expect(resolveToolAwareTaskType('image_generation', request)).toBe(expected);
    expect(resolveToolAwareTaskType(local, request)).not.toBe('image_generation');
  });

  describe('a model with confirmed tool calling decides for itself', () => {
    function cardsRequest(prompt: string, overrides: Record<string, unknown> = {}) {
      return parseChatRequest({
        model: getRoutingSlotModel('general_balanced'),
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        x_interactive_cards: { supported: [IMAGE_CARD_KIND], canRespond: true },
        ...overrides,
      });
    }

    const params = {
      surface: 'web' as const,
      toolsCapable: true,
      toolsConfirmed: true,
      planTier: 'premium',
    };

    it.each([
      'thanks',
      'what colour is it?',
      'make the wall green',
      'Write an email requesting leave tomorrow.',
      'Render a chart using these numbers: 3, 5, 8.',
    ])('offers both image tools on the turn "%s" without any wording check', (prompt) => {
      const tools = imageToolsForTurn(cardsRequest(prompt), { ...params, userMessage: prompt });
      expect(tools.map((tool) => tool.function.name)).toEqual([
        GENERATE_IMAGE_TOOL_NAME,
        EDIT_IMAGE_TOOL_NAME,
      ]);
    });

    it('offers only the generate tool when no edit-capable model is configured', () => {
      imageOffer.mockReturnValue({ edit: false, aspectRatios: ['1:1'] });
      const tools = imageToolsForTurn(cardsRequest('thanks'), { ...params, userMessage: 'thanks' });
      expect(tools.map((tool) => tool.function.name)).toEqual([GENERATE_IMAGE_TOOL_NAME]);
    });

    it('offers nothing when the plan or storage does not allow images', () => {
      imageOffer.mockReturnValue(null);
      expect(
        imageToolsForTurn(cardsRequest('make the wall green'), {
          ...params,
          userMessage: 'make the wall green',
        }),
      ).toEqual([]);
    });

    it('offers nothing when the client does not declare the image card kind', () => {
      const request = cardsRequest('make the wall green', {
        x_interactive_cards: { supported: [], canRespond: true },
      });
      expect(imageToolsForTurn(request, { ...params, userMessage: 'make the wall green' })).toEqual(
        [],
      );
    });

    it('offers nothing to a model whose catalog entry rules out tool calling', () => {
      expect(
        imageToolsForTurn(cardsRequest('make the wall green'), {
          ...params,
          toolsCapable: false,
          userMessage: 'make the wall green',
        }),
      ).toEqual([]);
    });

    it('describes when to use each tool and when not to', () => {
      const [generate, edit] = imageToolsForTurn(cardsRequest('hello'), {
        ...params,
        userMessage: 'hello',
      });
      expect(generate?.function.description).toMatch(/asks you to create, draw or generate/);
      expect(generate?.function.description).toMatch(
        /Do not use it to describe, critique or answer/,
      );
      expect(edit?.function.description).toMatch(/already in this chat/);
      expect(edit?.function.description).toMatch(/Do not use it to describe, critique or answer/);
    });
  });
});
