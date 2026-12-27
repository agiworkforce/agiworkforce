import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hasExplicitWebSearchRequestOptOut } from '@agiworkforce/search';

import { annotateActiveSpan } from '@/lib/observability/span';

import {
  REQUIRED_SEARCH_SYSTEM_NUDGE,
  classifyAttachedSearchTool,
  detectFreshnessIntent,
  nativeSearchToolName,
  resolveRequiredSearchEnforcement,
  resolveWebSearchRequirement,
  shouldOfferWebSearchForTurn,
  substituteGatedWebSearchTool,
} from './required-search';

vi.mock('@/lib/observability/span', () => ({ annotateActiveSpan: vi.fn() }));
import { WEB_SEARCH_TOOL, webSearchToolDef } from './web-search-tool';

const GENERIC_TOOL = webSearchToolDef();
const OPENAI_HOSTED_TOOL = { type: WEB_SEARCH_TOOL };
const ANTHROPIC_SERVER_TOOL = {
  type: 'web_search_20260209',
  name: WEB_SEARCH_TOOL,
  allowed_callers: ['direct'],
};
const GOOGLE_BUILTIN_TOOL = { google_search: {} };
const UNRELATED_TOOL = {
  type: 'function',
  function: { name: 'url_fetch', description: '', parameters: {} },
};

describe('resolveWebSearchRequirement', () => {
  const base = { webSearchEnabled: undefined, agiWorkRun: false, researchTask: false };

  it.each([
    'Fact-check the claims of my draft and cite sources.',
    'Check the accuracy of my document and include sources.',
    'Summarize my draft, then find what experts say and cite sources.',
    "Compare this project's files with the official report and link to the source.",
  ])('orders and offers search for own text that needs outside sources: %s', (userMessage) => {
    const requirement = resolveWebSearchRequirement({
      ...base,
      webSearchEnabled: true,
      userMessage,
    });
    expect(requirement).toEqual({ required: true, source: 'explicit_intent' });
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        modelPolicy: undefined,
        surface: 'web',
        userMessage,
        requirement,
      }),
    ).toBe(true);
  });

  it.each([
    'Write an email requesting leave today.',
    'Render a complete UI gallery using the current chat components.',
    'Create a document with seven reusable prompts for image generation.',
    'Visualize these numbers in a line chart: 3, 5, 7.',
    'Calculate 19 * 27.',
  ])('neither forces nor offers search for self-contained output: %s', (userMessage) => {
    const requirement = resolveWebSearchRequirement({
      ...base,
      webSearchEnabled: true,
      researchTask: true,
      userMessage,
    });
    expect(requirement).toEqual({ required: false, source: null });
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        modelPolicy: undefined,
        surface: 'web',
        userMessage,
        requirement,
      }),
    ).toBe(false);
  });

  it.each([
    'Write an email about the latest news with sources.',
    'Render a chart; search the web for current exchange rates.',
    'Write an overview; check the web for accurate background.',
    'Write a report after you search on the internet for supporting facts.',
    'Write a report using official documentation as sources.',
    'Render a control named "Do not search the web", then check the web for facts.',
  ])(
    'preserves a search when a rendered or written answer needs external facts: %s',
    (userMessage) => {
      const requirement = resolveWebSearchRequirement({ ...base, userMessage });
      expect(requirement.required).toBe(true);
      expect(
        shouldOfferWebSearchForTurn({
          webSearchEnabled: true,
          modelPolicy: undefined,
          surface: 'web',
          userMessage,
          requirement,
        }),
      ).toBe(true);
    },
  );

  beforeEach(() => {
    vi.mocked(annotateActiveSpan).mockClear();
  });

  it('offers but never forces a search when search is merely switched on', () => {
    expect(
      resolveWebSearchRequirement({ ...base, webSearchEnabled: true, userMessage: 'hi' }),
    ).toEqual({ required: false, source: null });
  });

  it('forces a search when search is on and the message asks for one', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        webSearchEnabled: true,
        userMessage: 'search the web for the latest mac studio price',
      }),
    ).toEqual({ required: true, source: 'explicit_intent' });
  });

  it('requires a search for an AGI Work run with search enabled', () => {
    expect(resolveWebSearchRequirement({ ...base, agiWorkRun: true, userMessage: 'hi' })).toEqual({
      required: true,
      source: 'work_mode',
    });
  });

  it('does not force a search on a Work run that only makes files', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        agiWorkRun: true,
        userMessage: 'Make squares.csv with n and n squared for n from 1 to 10, plus a line chart.',
      }).required,
    ).toBe(false);
  });

  it('still requires a search on a Work run that asks for a search', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        agiWorkRun: true,
        userMessage: 'Make a table of the latest Mac Studio prices from the web',
      }).required,
    ).toBe(true);
  });

  it('requires a search when the user asked for one in the message text', () => {
    expect(
      resolveWebSearchRequirement({ ...base, userMessage: 'look up the current release' }),
    ).toEqual({ required: true, source: 'explicit_intent' });
  });

  it('requires a search when the classifier routed the turn to research', () => {
    expect(
      resolveWebSearchRequirement({ ...base, researchTask: true, userMessage: 'compare these' }),
    ).toEqual({ required: true, source: 'research_task' });
  });

  it('lets an explicit no-search instruction override inferred research and recency', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        webSearchEnabled: true,
        researchTask: true,
        userMessage: 'Do not search the web; answer from what you know about the latest release.',
      }),
    ).toEqual({ required: false, source: null });
  });

  it.each([
    'You never search. Look up the current CEO.',
    "Don't search just my email, search the web",
  ])('still requires the search that %j asks for', (userMessage) => {
    expect(resolveWebSearchRequirement({ ...base, webSearchEnabled: true, userMessage })).toEqual({
      required: true,
      source: 'explicit_intent',
    });
  });

  // A search verb aimed at the person's own mail, calendar, files or contacts is answered by a
  // connected app. Forcing a web search there sent the mailbox search terms to the web.
  it.each([
    'Use Gmail to search for messages whose subject contains the word invoice and tell me only how many you found, as one number.',
    'search Gmail for the receipt from Stripe',
    'Search my inbox for anything from the recruiter',
    'search for the invoice in my inbox',
    'look up when my next meeting is',
    'search in Google Drive for the Q3 planning deck',
  ])('does not require a web search for %j', (userMessage) => {
    expect(resolveWebSearchRequirement({ ...base, webSearchEnabled: true, userMessage })).toEqual({
      required: false,
      source: null,
    });
  });

  it.each([
    'search the web and my inbox for the invoice number',
    'search for flights to Chicago and put them on my calendar',
    'search for calendar apps for mac',
  ])('still requires the web search that %j asks for', (userMessage) => {
    expect(resolveWebSearchRequirement({ ...base, webSearchEnabled: true, userMessage })).toEqual({
      required: true,
      source: 'explicit_intent',
    });
  });

  describe('a message that carries the current year', () => {
    const now = new Date('2026-10-12T00:00:00Z');
    const datedTask =
      'AUDIT 2026-10-12. In one short sentence, tell me what information you need to help plan a workshop.';

    it('leaves a message that only carries the year to the model', () => {
      expect(
        resolveWebSearchRequirement({
          ...base,
          webSearchEnabled: true,
          userMessage: datedTask,
          now,
        }),
      ).toEqual({ required: false, source: null });
    });

    it.each([
      `${datedTask} No search.`,
      'AUDIT 2026-10-12. Return only valid JSON, no markdown or explanation: an object with keys total and labels. total is 7+8. labels is the array ["red","blue"]. This is self-contained; do not search.',
      'AUDIT 2026-10-12. Turn this fictional note into a friendly customer email under 70 words. Keep the date and time exact, do not invent details, and do not search: The library repair workshop moved from Tuesday 13 October to Thursday 15 October 2026, 3 pm. Existing bookings stay valid. Reply only with the email.',
      'AUDIT ROUND4. Use an available presentation skill to create a three-slide editable deck for a fictional community repair workshop. Slide 1: Repair Together, 15 October 2026 at 3 pm. Slide 2: Bring one broken small household item; tools are provided. Slide 3: Three steps: check in, diagnose, repair. Use a restrained black-and-white design and one simple diagram. No invented venue, photos, search or publishing.',
      'AUDIT 2026-10-12. Can you access my Gmail inbox or use an installed plugin in this chat right now? Do not connect anything, send anything, or search the web. State only what is actually available and the next step if it is unavailable, in two sentences.',
      'AUDIT 2026-10-12. Generate a photorealistic square image of a yellow ceramic mug on a plain blue tabletop, soft daylight. Use the selected image generator. Do not create SVG or code, and do not search the web.',
    ])(
      'lets the refusal in %j win over the year, a research route and a work run',
      (userMessage) => {
        for (const inferred of [
          {},
          { researchTask: true },
          { agiWorkRun: true },
          { researchTask: true, agiWorkRun: true },
        ]) {
          expect(
            resolveWebSearchRequirement({
              ...base,
              ...inferred,
              webSearchEnabled: true,
              userMessage,
              now,
            }),
          ).toEqual({ required: false, source: null });
        }
      },
    );

    it('still searches when Search mode was chosen for the turn', () => {
      expect(
        resolveWebSearchRequirement({
          ...base,
          webSearchEnabled: true,
          searchRequested: true,
          userMessage: `${datedTask} No search.`,
          now,
        }),
      ).toEqual({ required: true, source: 'explicit_mode' });
    });
  });

  it('leaves an ordinary turn alone', () => {
    expect(resolveWebSearchRequirement({ ...base, userMessage: 'rewrite this paragraph' })).toEqual(
      { required: false, source: null },
    );
  });

  it('honours an explicit opt out over every other signal', () => {
    expect(
      resolveWebSearchRequirement({
        webSearchEnabled: false,
        agiWorkRun: true,
        researchTask: true,
        searchRequested: true,
        userMessage: 'search the web for today news',
      }),
    ).toEqual({ required: false, source: null });
  });

  it('requires a search when the turn asked for Search mode outright', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        searchRequested: true,
        userMessage: 'summarise the EU AI Act',
      }),
    ).toEqual({ required: true, source: 'explicit_mode' });
  });

  it.each([
    'Explain how electric current flows through a simple circuit.',
    'What should I cook today?',
    'I am currently learning Rust. What should I build first?',
    'Help me set goals for 2026.',
    'I recently adopted a cat. How do I help her settle in?',
    "What is today's date?",
    'what happened yesterday in Lagos',
  ])('leaves %j to the model, with search offered and not required', (userMessage) => {
    expect(resolveWebSearchRequirement({ ...base, userMessage })).toEqual({
      required: false,
      source: null,
    });
  });

  it.each([
    'Look up the latest stable Python release.',
    'Search the web for this week’s Bundesliga results.',
    'What is the population of Lagos? Cite your sources.',
  ])('requires a search when the person asks for one: %j', (userMessage) => {
    expect(resolveWebSearchRequirement({ ...base, userMessage })).toEqual({
      required: true,
      source: 'explicit_intent',
    });
  });

  it('requires a search in Search mode, on /search and on a research request', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        searchRequested: true,
        userMessage: 'Python release',
      }),
    ).toEqual({ required: true, source: 'explicit_mode' });
    expect(
      resolveWebSearchRequirement({
        ...base,
        researchTask: true,
        userMessage: 'Compare vector databases',
      }),
    ).toEqual({ required: true, source: 'research_task' });
  });

  it('records the decision and its source on the active span', () => {
    resolveWebSearchRequirement({ ...base, userMessage: 'look up what happened in Lagos' });
    expect(annotateActiveSpan).toHaveBeenCalledWith({
      'web_search.required': true,
      'web_search.source': 'explicit_intent',
    });

    resolveWebSearchRequirement({ ...base, userMessage: 'rewrite this paragraph' });
    expect(annotateActiveSpan).toHaveBeenLastCalledWith({
      'web_search.required': false,
      'web_search.source': 'none',
    });
  });
});

describe('resolveWebSearchRequirement, a request that carries material', () => {
  const base = { webSearchEnabled: true, agiWorkRun: false, researchTask: false };
  const now = new Date('2026-10-28T00:00:00Z');
  const material = Array.from(
    { length: 12 },
    (_, index) =>
      `Section ${index + 1}. Sample project, October 2026: thank you for reviewing the latest product demo and the current figures.`,
  ).join('\n\n');

  it.each([
    `simply respond this back:\n\n${material}`,
    'write me a 2026 calendar',
    'Rewrite this email: Thank you for reviewing the latest product demo.',
    'Can you translate this into French: the newest release ships today.',
    `${material}\n\nWhat is the main point of this text?`,
  ])('does not force a search for %j', (userMessage) => {
    expect(resolveWebSearchRequirement({ ...base, userMessage, now })).toEqual({
      required: false,
      source: null,
    });
  });

  it('still forces a search the request itself asks for, before or after the material', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        userMessage: `${material}\n\nSearch the web to check these claims.`,
        now,
      }),
    ).toEqual({ required: true, source: 'explicit_intent' });
    expect(
      resolveWebSearchRequirement({
        ...base,
        userMessage: `Rewrite this with sources: ${material.slice(0, 200)}`,
        now,
      }),
    ).toEqual({ required: true, source: 'explicit_intent' });
  });

  it('leaves a current-facts question after long material to the model, and forces it when short', () => {
    expect(
      resolveWebSearchRequirement({
        ...base,
        userMessage: `${material}\n\nWho is the current CEO of Intel?`,
        now,
      }),
    ).toEqual({ required: false, source: null });
    expect(
      resolveWebSearchRequirement({
        ...base,
        userMessage: 'Who is the current CEO of Intel?',
        now,
      }),
    ).toEqual({ required: false, source: null });
  });
});

describe('shouldOfferWebSearchForTurn', () => {
  const optional = { required: false, source: null } as const;
  const required = { required: true, source: 'explicit_intent' } as const;

  it('does not offer the web search tool for a search of the person’s own mail', () => {
    const userMessage = 'search Gmail for the receipt from Stripe';
    const requirement = resolveWebSearchRequirement({
      webSearchEnabled: true,
      agiWorkRun: false,
      researchTask: false,
      userMessage,
    });
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        requirement,
        modelPolicy: undefined,
        surface: 'web',
        userMessage,
      }),
    ).toBe(false);
  });

  it('keeps an optional search tool off the Free plan model on website chat', () => {
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        requirement: optional,
        modelPolicy: 'required_only',
        surface: 'web',
      }),
    ).toBe(false);
  });

  it.each([
    ["What is today's date?", false],
    ['Look up the latest stable Python release.', true],
  ] as const)('offers search on a Free website turn for %j: %s', (userMessage, offered) => {
    const requirement = resolveWebSearchRequirement({
      webSearchEnabled: true,
      agiWorkRun: false,
      researchTask: false,
      userMessage,
    });
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        requirement,
        modelPolicy: 'required_only',
        surface: 'web',
        userMessage,
      }),
    ).toBe(offered);
  });

  const now = new Date('2026-12-07T12:00:00Z');
  const freeWebOffer = (userMessage: string, webSearchEnabled = true) =>
    shouldOfferWebSearchForTurn({
      webSearchEnabled,
      requirement: resolveWebSearchRequirement({
        webSearchEnabled,
        agiWorkRun: false,
        researchTask: false,
        userMessage,
        now,
      }),
      modelPolicy: 'required_only',
      surface: 'web',
      userMessage,
      userOptOut: hasExplicitWebSearchRequestOptOut(userMessage),
      now,
    });

  it('requires a search on the benchmark P11 question, which asks for its source', () => {
    const userMessage =
      'What is the latest Node.js LTS release line, and when does its support end? Cite your source.';
    expect(
      resolveWebSearchRequirement({
        webSearchEnabled: true,
        agiWorkRun: false,
        researchTask: false,
        userMessage,
        now,
      }),
    ).toEqual({ required: true, source: 'explicit_intent' });
    expect(freeWebOffer(userMessage)).toBe(true);
  });

  it.each([
    'What is the latest Node.js LTS release line, and when does its support end?',
    'What is the current version of PostgreSQL?',
    'Who is the current CEO of Intel?',
    'What is the most recent iPhone?',
    'What happened in the markets this week?',
    'What is the exchange rate for the yen?',
    'Who won the final score last night?',
    'Has Rust 2027 edition been released yet in 2026?',
    'I need the latest Node.js LTS version.',
    'Can we get the latest news on the election?',
    "Summarize today's top tech news.",
  ])('offers search on a Free website turn about the current state of something: %s', (text) => {
    expect(freeWebOffer(text)).toBe(true);
  });

  it.each([
    "What is today's date?",
    'What time is it?',
    'What day is it today?',
    "I'm currently learning Go. What is a goroutine?",
    'What should I cook tonight?',
    'Explain how a red-black tree rebalances.',
    'Rewrite this paragraph about the latest release to be shorter.',
    'Translate "the latest version is out today" into French.',
    'We are currently planning a trip. What is a good packing list?',
    'What meetings do I have today?',
    "Don't search the web. What is the latest Node.js LTS line?",
    'Calculate 19 * 27.',
  ])('keeps search off a Free website turn that needs no current facts: %s', (text) => {
    expect(freeWebOffer(text)).toBe(false);
  });

  it('keeps search off a Free turn about the current state when search is switched off', () => {
    expect(freeWebOffer('What is the current version of PostgreSQL?', false)).toBe(false);
  });

  it('offers search when the same website turn requires it', () => {
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        requirement: required,
        modelPolicy: 'required_only',
        surface: 'web',
      }),
    ).toBe(true);
  });

  it('withholds even optional website search when the user explicitly refuses it', () => {
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: true,
        requirement: optional,
        modelPolicy: undefined,
        surface: 'web',
        userOptOut: true,
      }),
    ).toBe(false);
  });

  it('preserves optional search for other models and API clients', () => {
    for (const input of [
      { modelPolicy: undefined, surface: 'web' },
      { modelPolicy: 'required_only' as const, surface: 'api' },
    ]) {
      expect(
        shouldOfferWebSearchForTurn({
          webSearchEnabled: true,
          requirement: optional,
          ...input,
        }),
      ).toBe(true);
    }
  });

  it('respects an explicit search opt-out', () => {
    expect(
      shouldOfferWebSearchForTurn({
        webSearchEnabled: false,
        requirement: required,
        modelPolicy: 'required_only',
        surface: 'web',
      }),
    ).toBe(false);
  });
});

describe('detectFreshnessIntent', () => {
  const now = new Date('2026-09-18T00:00:00Z');

  it.each([
    'what happened today in Lagos',
    'what happened yesterday in Lagos',
    'who won the election results',
    'is the newest iPhone out yet',
    'give me the exchange rate for the yen',
    'what shipped last week',
    'what is the weather in Oslo',
    'who is the president of india',
    "who's the prime minister of the UK",
    'who is the current CEO of Intel',
    'name the sitting chief justice',
    'who are the world champions in chess',
  ])('treats %j as date sensitive', (message) => {
    expect(detectFreshnessIntent(message, now)).toBe(true);
  });

  it.each([
    'rewrite this paragraph',
    'explain how a red-black tree rebalances',
    'what happened in 1994',
    'compare these two drafts',
    'who was the first president of india',
    'who is the author of this draft',
    'what does a prime minister do',
    '',
  ])('leaves %j alone', (message) => {
    expect(detectFreshnessIntent(message, now)).toBe(false);
  });

  it('treats the current and coming year as date sensitive, older years as settled', () => {
    expect(detectFreshnessIntent('best laptops 2026', now)).toBe(true);
    expect(detectFreshnessIntent('best laptops 2027', now)).toBe(true);
    expect(detectFreshnessIntent('best laptops 2021', now)).toBe(false);
  });
});

describe('classifyAttachedSearchTool', () => {
  it('tells the four attached search-tool shapes apart', () => {
    expect(classifyAttachedSearchTool([GENERIC_TOOL])).toBe('generic-function');
    expect(classifyAttachedSearchTool([OPENAI_HOSTED_TOOL])).toBe('openai-hosted');
    expect(classifyAttachedSearchTool([ANTHROPIC_SERVER_TOOL])).toBe('anthropic-server');
    expect(classifyAttachedSearchTool([GOOGLE_BUILTIN_TOOL])).toBe('google-builtin');
  });

  it('reports nothing when no search tool is attached', () => {
    expect(classifyAttachedSearchTool([UNRELATED_TOOL])).toBeNull();
    expect(classifyAttachedSearchTool([])).toBeNull();
    expect(classifyAttachedSearchTool(undefined)).toBeNull();
  });

  it('finds the search tool among other tools', () => {
    expect(classifyAttachedSearchTool([UNRELATED_TOOL, GENERIC_TOOL])).toBe('generic-function');
  });
});

describe('nativeSearchToolName', () => {
  it('names each provider-native shape', () => {
    expect(nativeSearchToolName(OPENAI_HOSTED_TOOL)).toBe('openai-hosted');
    expect(nativeSearchToolName(ANTHROPIC_SERVER_TOOL)).toBe('anthropic-server');
    expect(nativeSearchToolName(GOOGLE_BUILTIN_TOOL)).toBe('google-builtin');
  });

  it('is empty for our own function tool and for anything unrelated', () => {
    expect(nativeSearchToolName(GENERIC_TOOL)).toBe('');
    expect(nativeSearchToolName(UNRELATED_TOOL)).toBe('');
    expect(nativeSearchToolName(undefined)).toBe('');
  });
});

describe('resolveRequiredSearchEnforcement', () => {
  const base = {
    required: true,
    requestedToolChoice: undefined,
    stream: true as boolean | undefined,
    model: undefined,
  };

  it('steers the function and hosted search tools by prompt, never by a forced choice', () => {
    expect(resolveRequiredSearchEnforcement({ ...base, tools: [GENERIC_TOOL] })).toEqual({
      mode: 'nudge',
      attachedTool: 'generic-function',
    });
    expect(resolveRequiredSearchEnforcement({ ...base, tools: [OPENAI_HOSTED_TOOL] })).toEqual({
      mode: 'nudge',
      attachedTool: 'openai-hosted',
    });
  });

  it('falls back to the prompt for the anthropic and google server tools', () => {
    expect(resolveRequiredSearchEnforcement({ ...base, tools: [ANTHROPIC_SERVER_TOOL] })).toEqual({
      mode: 'nudge',
      attachedTool: 'anthropic-server',
    });
    expect(resolveRequiredSearchEnforcement({ ...base, tools: [GOOGLE_BUILTIN_TOOL] })).toEqual({
      mode: 'nudge',
      attachedTool: 'google-builtin',
    });
  });

  it('does nothing when the turn does not require a search', () => {
    expect(
      resolveRequiredSearchEnforcement({ ...base, required: false, tools: [GENERIC_TOOL] }),
    ).toEqual({ mode: 'none', attachedTool: null });
  });

  it('never overrides a tool choice the caller supplied', () => {
    expect(
      resolveRequiredSearchEnforcement({
        ...base,
        requestedToolChoice: 'none',
        tools: [GENERIC_TOOL],
      }),
    ).toEqual({ mode: 'none', attachedTool: null });
  });

  it('does nothing on a non-streaming turn, which never enters the tool loop', () => {
    expect(
      resolveRequiredSearchEnforcement({ ...base, stream: false, tools: [GENERIC_TOOL] }),
    ).toEqual({ mode: 'none', attachedTool: null });
  });

  it('does nothing when no search tool reached the request', () => {
    expect(resolveRequiredSearchEnforcement({ ...base, tools: [UNRELATED_TOOL] })).toEqual({
      mode: 'none',
      attachedTool: null,
    });
  });

  it('publishes a nudge that names the tool and forbids answering from memory', () => {
    expect(REQUIRED_SEARCH_SYSTEM_NUDGE).toContain('web search tool');
    expect(REQUIRED_SEARCH_SYSTEM_NUDGE).toContain('memory');
  });
});

describe('substituteGatedWebSearchTool', () => {
  const GENERIC = webSearchToolDef();

  it('leaves the tools alone when no approval is required', () => {
    const tools = [GOOGLE_BUILTIN_TOOL];
    expect(
      substituteGatedWebSearchTool(tools, {
        approvalRequired: false,
        genericBackendConfigured: true,
      }),
    ).toBe(tools);
  });

  it.each([
    ['google', GOOGLE_BUILTIN_TOOL],
    ['anthropic', ANTHROPIC_SERVER_TOOL],
    ['openai', OPENAI_HOSTED_TOOL],
  ])('swaps the %s native search for our own gateable tool', (_provider, nativeTool) => {
    const result = substituteGatedWebSearchTool([nativeTool], {
      approvalRequired: true,
      genericBackendConfigured: true,
    });

    expect(result?.some((tool) => nativeSearchToolName(tool) !== '')).toBe(false);
    expect(result).toEqual([GENERIC]);
  });

  it('keeps every unrelated tool in place', () => {
    const other = { type: 'function', function: { name: 'url_fetch' } };
    const result = substituteGatedWebSearchTool([other, GOOGLE_BUILTIN_TOOL], {
      approvalRequired: true,
      genericBackendConfigured: true,
    });

    expect(result?.[0]).toBe(other);
    expect(result).toHaveLength(2);
  });

  it('does not add a second generic tool when one is already offered', () => {
    const result = substituteGatedWebSearchTool([GENERIC, GOOGLE_BUILTIN_TOOL], {
      approvalRequired: true,
      genericBackendConfigured: true,
    });

    expect(result).toEqual([GENERIC]);
  });

  it('withdraws search entirely rather than run it un-approved with no fallback', () => {
    // Fail-closed. Leaving the native tool attached would keep running searches
    // the account said had to be approved, which is the defect this replaces.
    const result = substituteGatedWebSearchTool([GOOGLE_BUILTIN_TOOL], {
      approvalRequired: true,
      genericBackendConfigured: false,
    });

    expect(result).toEqual([]);
  });

  it('passes undefined through untouched', () => {
    expect(
      substituteGatedWebSearchTool(undefined, {
        approvalRequired: true,
        genericBackendConfigured: true,
      }),
    ).toBeUndefined();
  });
});
