import { describe, expect, it } from 'vitest';

import { EXPLICIT_ARTIFACT_MARKER_FOR } from '@agiworkforce/artifacts';
import { SYSTEM_PROMPT_CACHE_BOUNDARY } from '@agiworkforce/provider-protocol';

import { createManagedOfficeFileToolDefinition } from '@/lib/services/managed-office-file-service';
import {
  CHAT_SYSTEM_PROMPT_PINNED_VERSION,
  CHAT_SYSTEM_PROMPT_VERSIONS,
  chatSystemPromptSections,
} from '@/lib/prompts/chat-system-prompt';

import {
  buildCapabilityPreamble,
  chatSystemPromptDescribesProductCapabilities,
  extractToolNames,
} from './capability-preamble';

/** The wording these tests read is version 6's, which stays in the manifest as the version to restore. */
const V6 = { promptSelection: { variants: { 'chat.system': 6 } } };

describe('capability preamble', () => {
  it.each(CHAT_SYSTEM_PROMPT_VERSIONS.map(({ version }) => version))(
    'preserves the default published inventory bytes for version %s',
    (version) => {
      const input = {
        tools: [{ type: 'function', function: { name: 'skill' } }],
        now: new Date('2026-11-01T12:00:00.000Z'),
        promptSelection: { variants: { 'chat.system': version } },
      };
      expect(buildCapabilityPreamble({ ...input, includeToolInventory: true })).toBe(
        buildCapabilityPreamble(input),
      );
    },
  );

  it.each([CHAT_SYSTEM_PROMPT_PINNED_VERSION, 8])(
    'can defer the inventory without dropping other version %s guidance',
    (version) => {
      const sections = chatSystemPromptSections(version);
      const preamble = buildCapabilityPreamble({
        tools: [{ type: 'function', function: { name: 'web_search' } }],
        promptSelection: { variants: { 'chat.system': version } },
        includeToolInventory: false,
      });

      expect(preamble).not.toContain(sections['tools_heading']);
      expect(preamble).not.toContain(sections['tools_reality']);
      expect(preamble).toContain(sections['search']);
      expect(preamble).toContain(sections['identity']);
    },
  );

  it('does not freeze a no-tools declaration when inventory is deferred', () => {
    const preamble = buildCapabilityPreamble({ tools: [], includeToolInventory: false });
    expect(preamble).not.toContain(
      chatSystemPromptSections(CHAT_SYSTEM_PROMPT_PINNED_VERSION)['no_tools'],
    );
  });

  it('extracts function and provider-native tools without duplicates', () => {
    expect(
      extractToolNames([
        { type: 'function', function: { name: 'execute_code' } },
        { type: 'web_search_20250305', name: 'web_search' },
        { type: 'web_search' },
        { google_search: {} },
        { type: 'function', function: { name: 'execute_code' } },
        null,
      ]),
    ).toEqual(['execute_code', 'web_search']);
  });

  it.each([
    ['OpenAI Responses', { type: 'web_search' }],
    ['Google grounding', { google_search: {} }],
  ])('describes automatic search for %s hosted-tool requests', (_provider, tool) => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      tools: [tool],
    });

    expect(preamble).toContain('- web_search, search the live web and cite what you find');
    expect(preamble).toContain('Web search is available on this turn');
    expect(preamble).not.toContain('No tools are available on this turn');
  });

  it('tells the model that automatic search and downloadable deliverables are available', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      now: new Date('2026-07-25T12:00:00.000Z'),
      tools: [
        { type: 'function', function: { name: 'web_search' } },
        { type: 'function', function: { name: 'execute_code' } },
        { type: 'function', function: { name: 'write_file' } },
      ],
    });

    expect(preamble).toContain('The current UTC date and time is 2026-07-25T12:00:00.000Z');
    expect(preamble).toContain('Web search is available on this turn');
    expect(preamble).toContain('create the actual file');
    expect(preamble).toContain('attached as downloads');
    expect(preamble).toContain('Artifacts panel');
    expect(preamble).toContain('Do not claim that you cannot attach files');
  });

  it('does not present the UTC calendar date as the user’s local date', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      now: new Date('2026-07-26T02:19:00.000Z'),
      timeZone: 'America/Chicago',
      tools: [{ type: 'function', function: { name: 'web_search' } }],
    });

    expect(preamble).toContain('2026-07-26T02:19:00.000Z');
    expect(preamble).toContain('2026-07-25 21:19:00 (America/Chicago)');
    expect(preamble).toContain('Use that local calendar date for "today"');
    expect(preamble).toContain("derive that place's local calendar date and time");
    expect(preamble).toContain('never reuse the UTC calendar date as though it were local');
    expect(preamble).not.toContain("Today's date is 2026-07-26");
  });

  it('ignores an invalid browser time zone', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      now: new Date('2026-07-26T02:19:00.000Z'),
      timeZone: 'America/Not_Real',
      tools: [],
    });

    expect(preamble).toContain('2026-07-26T02:19:00.000Z');
    expect(preamble).not.toContain('The user’s browser reports');
  });

  it('does not promise search, files, or a sandbox when the request has no tools', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      now: new Date('2026-07-25T12:00:00.000Z'),
      tools: [],
    });

    expect(preamble).toContain('No tools are available on this turn');
    expect(preamble).not.toContain('Web search is available on this turn');
    expect(preamble).not.toContain('attached as downloads');
  });

  it('does not promise file attachment for search-only turns', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      tools: [{ type: 'function', function: { name: 'web_search' } }],
    });

    expect(preamble).toContain('Web search is available on this turn');
    expect(preamble).not.toContain('attached as downloads');
  });

  it('asks a search turn for bracketed markers on every sourced claim, named outlet included', () => {
    const preamble = String(
      buildCapabilityPreamble({
        servingModel: null,
        ...V6,
        surface: 'web',
        tools: [{ google_search: {} }],
      }),
    );

    expect(preamble).toContain('[1]');
    expect(preamble).toContain('naming an outlet in prose or italics is not a citation');
    expect(preamble).toContain('in the order the tools returned them');
  });

  it('asks for no citation markers on a turn with neither search nor fetch', () => {
    const preamble = String(
      buildCapabilityPreamble({
        servingModel: null,
        ...V6,
        surface: 'web',
        tools: [{ type: 'function', function: { name: 'write_file' } }],
      }),
    );

    expect(preamble).not.toContain('[1]');
  });

  it('describes create_office_file with exactly the formats its schema accepts', () => {
    const definition = createManagedOfficeFileToolDefinition();
    const formats = (
      definition.function.parameters.properties.format as { enum: readonly string[] }
    ).enum;

    // chat.system@6 names its formats in frozen text; the pinned version
    // renders them from the tool schema, which is what customers are served.
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      promptSelection: { variants: { 'chat.system': CHAT_SYSTEM_PROMPT_PINNED_VERSION } },
      surface: 'web',
      tools: [definition],
    });
    const officeLine = (preamble ?? '')
      .split('\n')
      .find((line) => line.startsWith('- create_office_file'));

    expect(officeLine).toBeDefined();
    for (const format of formats) {
      expect(officeLine).toContain(`.${format}`);
    }
    for (const format of ['docx', 'xlsx', 'pptx']) {
      if (formats.includes(format)) continue;
      expect(officeLine).not.toContain(`.${format}`);
    }
  });

  it('discloses a "Run code" turn whose execution tool was dropped, even when other tools ran', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      tools: [{ type: 'function', function: { name: 'web_search' } }],
      codeExecutionUnavailable: true,
    });

    expect(preamble).toContain('"Run code"');
    expect(preamble).toContain('code execution is not available');
    expect(preamble).toContain('never report output');
  });

  it.each([
    ['Anthropic', { type: 'code_execution_20260120', name: 'code_execution' }, 'code_execution'],
    ['Google', { code_execution: {} }, 'code_execution'],
    ['OpenAI', { type: 'code_interpreter', container: { type: 'auto' } }, 'code_interpreter'],
  ])(
    'never tells the model it cannot run code when %s attached a hosted execution tool',
    (_provider, tool, expectedName) => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        ...V6,
        surface: 'web',
        tools: [tool],
      });

      expect(extractToolNames([tool])).toEqual([expectedName]);
      expect(preamble).not.toContain('No tools are available on this turn');
      expect(preamble).toContain(`- ${expectedName}, run code in a hosted sandbox`);
      expect(preamble).toContain('Code execution is already enabled.');
    },
  );

  it('does not claim code execution on a turn that only got search', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      ...V6,
      surface: 'web',
      tools: [{ type: 'function', function: { name: 'web_search' } }],
    });

    expect(preamble).not.toContain('Code execution is already enabled.');
  });

  describe('the pinned version', () => {
    const pinned = chatSystemPromptSections(CHAT_SYSTEM_PROMPT_PINNED_VERSION);
    const render = (tools: unknown[], extra: Record<string, unknown> = {}) =>
      String(buildCapabilityPreamble({ servingModel: null, surface: 'web', tools, ...extra }));

    it('tells a search turn it can search and asks for markers, and a no-tool turn neither', () => {
      const search = render([{ type: 'function', function: { name: 'web_search' } }]);
      expect(search).toContain(pinned['search']);
      expect(search).toContain(pinned['citations']);
      expect(search).not.toContain(pinned['no_tools']);
      const none = render([]);
      expect(none).toContain(pinned['no_tools']);
      expect(none).not.toContain(pinned['search']);
    });

    it.each([
      ['Anthropic', { type: 'code_execution_20260120', name: 'code_execution' }],
      ['Google', { code_execution: {} }],
      ['OpenAI', { type: 'code_interpreter', container: { type: 'auto' } }],
    ])('says code runs when %s attached a hosted execution tool', (_provider, tool) => {
      const preamble = render([tool]);
      expect(preamble).toContain(pinned['code_execution']);
      expect(preamble).not.toContain(pinned['no_tools']);
    });

    it('names the file formats of the file tool the turn was actually offered', () => {
      const definition = createManagedOfficeFileToolDefinition();
      const formats = (
        definition.function.parameters.properties.format as { enum: readonly string[] }
      ).enum;
      const officeLine = render([definition], { includeToolInventory: true })
        .split('\n')
        .find((line) => line.startsWith('- create_office_file'));
      for (const format of formats) expect(officeLine).toContain(`.${format}`);
    });

    it('does not present the UTC calendar date as the local date', () => {
      const preamble = render([], {
        now: new Date('2026-07-26T02:19:00.000Z'),
        timeZone: 'America/Chicago',
      });
      expect(preamble).toContain('2026-07-25 21:19:00 (America/Chicago)');
      expect(preamble).toContain(pinned['time_rules']);
    });
  });

  it('stays silent about code execution when the turn actually got the tool', () => {
    const preamble = buildCapabilityPreamble({
      servingModel: null,
      surface: 'web',
      tools: [{ type: 'function', function: { name: 'execute_code' } }],
      codeExecutionUnavailable: false,
    });

    expect(preamble).not.toContain('"Run code"');
  });

  describe('cache prefix stability', () => {
    it('puts the ever-changing timestamp after the cache boundary, not before it', () => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        now: new Date('2026-07-25T12:03:00.000Z'),
        tools: [{ type: 'function', function: { name: 'web_search' } }],
      });

      expect(preamble).toContain(SYSTEM_PROMPT_CACHE_BOUNDARY);
      const [before, after] = String(preamble).split(SYSTEM_PROMPT_CACHE_BOUNDARY);
      expect(before).not.toContain('The current UTC date and time is');
      expect(after).toContain('The current UTC date and time is');
    });

    it('rounds the timestamp down to the coarse granularity', () => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        now: new Date('2026-07-25T12:03:47.812Z'),
        tools: [],
      });

      expect(preamble).toContain('The current UTC date and time is 2026-07-25T12:03:00.000Z');
    });

    it('keeps the portion before the boundary byte-identical across two turns of one conversation', () => {
      const turnOne = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        now: new Date('2026-07-25T12:03:00.000Z'),
        tools: [{ type: 'function', function: { name: 'web_search' } }],
      });
      const turnTwo = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        now: new Date('2026-07-25T12:41:00.000Z'),
        tools: [{ type: 'function', function: { name: 'web_search' } }],
      });

      const stableOne = String(turnOne).split(SYSTEM_PROMPT_CACHE_BOUNDARY)[0];
      const stableTwo = String(turnTwo).split(SYSTEM_PROMPT_CACHE_BOUNDARY)[0];
      expect(stableOne).toBe(stableTwo);
      expect(turnOne).not.toBe(turnTwo);
    });
  });

  /**
   * AGI-27: the sandbox now holds the turn's attachments, but a file the model
   * does not know about is no better than one that is not there. It was writing
   * the attachment back in with write_file, which costs the user an approval,
   * so the prompt has to name the paths the bytes actually landed on.
   */
  describe('attachments staged in the sandbox', () => {
    const executionTool = { type: 'function', function: { name: 'execute_code' } };

    it('names the path of every attachment the sandbox holds', () => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        tools: [executionTool],
        attachmentSandboxPaths: ['/home/user/sales.csv', '/home/user/notes.txt'],
      });

      expect(preamble).toContain('already in the sandbox');
      expect(preamble).toContain('- /home/user/sales.csv');
      expect(preamble).toContain('- /home/user/notes.txt');
      expect(preamble).toContain('Do not re-create an attached file with write_file');
    });

    /**
     * A provider's own hosted interpreter runs in its own container, which has
     * never seen these files. Naming the paths there would send the model to
     * read a file that is not on that disk.
     */
    it('stays silent when the turn routed to a provider-native interpreter', () => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        tools: [{ type: 'code_interpreter', container: { type: 'auto' } }],
        attachmentSandboxPaths: ['/home/user/sales.csv'],
      });

      expect(preamble).toContain('code_interpreter');
      expect(preamble).not.toContain('/home/user/sales.csv');
    });

    it('stays silent when the execution tool could not be attached at all', () => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        tools: [executionTool],
        codeExecutionUnavailable: true,
        attachmentSandboxPaths: ['/home/user/sales.csv'],
      });

      expect(preamble).not.toContain('/home/user/sales.csv');
    });

    it('says nothing about staging on a turn with no attachments', () => {
      const preamble = buildCapabilityPreamble({
        servingModel: null,
        surface: 'web',
        tools: [executionTool],
        attachmentSandboxPaths: [],
      });

      expect(preamble).not.toContain('already in the sandbox');
    });
  });

  describe('chat system prompt version 5', () => {
    const v5 = { promptSelection: { variants: { 'chat.system': 5 } } };
    const officeTool = { type: 'function', function: { name: 'create_office_file' } };
    const searchTool = { type: 'function', function: { name: 'web_search' } };

    it('tells a turn with tools but no search that search is unavailable', () => {
      const preamble = String(buildCapabilityPreamble({ tools: [officeTool], ...v5 }));

      expect(preamble).toContain('Web search is not available on this turn.');
      expect(preamble).not.toContain('Web search is available on this turn');
      expect(preamble).toContain('No sources were retrieved on this turn');
      expect(preamble).toContain('do not cite privacy, safety, policy or the law');
    });

    it('never carries both search statements on a search turn', () => {
      const preamble = String(buildCapabilityPreamble({ tools: [searchTool], ...v5 }));

      expect(preamble).toContain('Web search is available on this turn');
      expect(preamble).not.toContain('Web search is not available on this turn.');
      expect(preamble).not.toContain('No sources were retrieved on this turn');
      expect(preamble).toContain('[1]');
    });

    it('keeps the zero-tool notice for a turn with no tools', () => {
      const preamble = String(buildCapabilityPreamble({ tools: [], ...v5 }));

      expect(preamble).toContain('No tools are available on this turn');
      expect(preamble).not.toContain('Web search is not available on this turn.');
      expect(preamble).toContain('No sources were retrieved on this turn');
    });

    it('states the memory state only when the caller knows it', () => {
      expect(buildCapabilityPreamble({ tools: [], memory: 'off', ...v5 })).toContain(
        'Memory is off for this conversation',
      );
      expect(buildCapabilityPreamble({ tools: [], memory: 'on', ...v5 })).toContain(
        'remove it with forget_memory when that tool is listed',
      );
      expect(buildCapabilityPreamble({ tools: [], ...v5 })).not.toMatch(/Memory is o/);
    });

    it('keeps the new sections ahead of the cache boundary', () => {
      const [stable] = String(
        buildCapabilityPreamble({ tools: [officeTool], memory: 'off', ...v5 }),
      ).split(SYSTEM_PROMPT_CACHE_BOUNDARY);

      expect(stable).toContain('Web search is not available on this turn.');
      expect(stable).toContain('Memory is off for this conversation');
    });

    it('leaves version 1 untouched by the memory state and the new sections', () => {
      const v1 = { promptSelection: { variants: { 'chat.system': 1 } } };
      const plain = buildCapabilityPreamble({ tools: [officeTool], ...v1 });

      expect(buildCapabilityPreamble({ tools: [officeTool], memory: 'off', ...v1 })).toBe(plain);
      expect(plain).not.toContain('Web search is not available on this turn.');
    });
  });

  describe('chat system prompt version 7', () => {
    const v7 = { promptSelection: { variants: { 'chat.system': 7 } } };
    const officeTool = { type: 'function', function: { name: 'create_office_file' } };
    const searchTool = { type: 'function', function: { name: 'web_search' } };

    it.each([
      ['no tools', []],
      ['tools without search', [officeTool]],
      ['search', [searchTool]],
    ])(
      'tells a %s turn how to write an artifact, with the markers the package derives',
      (_case, tools) => {
        const preamble = String(buildCapabilityPreamble({ tools, artifacts: true, ...v7 }));

        expect(preamble).toContain(
          `first line of the block is its marker: ${EXPLICIT_ARTIFACT_MARKER_FOR.html}`,
        );
        expect(preamble).toContain(`${EXPLICIT_ARTIFACT_MARKER_FOR.react} for jsx`);
        expect(preamble).toContain(`${EXPLICIT_ARTIFACT_MARKER_FOR.mermaid} for mermaid`);
        expect(preamble).not.toMatch(/\{[a-z][A-Za-z]*Marker\}/);
        expect(preamble).toContain('language email');
      },
    );

    it('says nothing about artifacts on a surface that does not render them', () => {
      const preamble = String(buildCapabilityPreamble({ tools: [], ...v7 }));

      expect(preamble).not.toContain('Artifacts panel');
    });

    it('sends the runtime text unless the caller turns it off, and connectors only when allowed', () => {
      const runtime = 'window.agi.complete(prompt) sends one text prompt';
      const connectors = "connectors: ['google_calendar']";

      expect(buildCapabilityPreamble({ tools: [], ...v7 })).toContain(runtime);
      expect(buildCapabilityPreamble({ tools: [], ...v7 })).not.toContain(connectors);
      expect(buildCapabilityPreamble({ tools: [], artifactRuntime: false, ...v7 })).not.toContain(
        runtime,
      );
      expect(buildCapabilityPreamble({ tools: [], artifactConnectors: true, ...v7 })).toContain(
        connectors,
      );
    });

    it('lists only the capabilities the caller passes, and distinguishes them from this turn', () => {
      const preamble = String(
        buildCapabilityPreamble({
          tools: [],
          productCapabilities: [
            'canChat',
            'canUploadFiles',
            'canUseWebSearch',
            'canUseMarketplace',
          ],
          ...v7,
        }),
      );

      expect(preamble).toContain('What this app offers this user');
      expect(preamble).toContain('- read files the user attaches');
      expect(preamble).toContain('- search the web and cite its sources');
      expect(preamble).not.toContain('generate images');
      expect(preamble).toContain('turning on Run code');
      expect(buildCapabilityPreamble({ tools: [], ...v7 })).not.toContain('What this app offers');
      expect(preamble).not.toContain('- build interactive pages');
      expect(
        buildCapabilityPreamble({
          tools: [],
          artifacts: true,
          productCapabilities: ['canChat'],
          ...v7,
        }),
      ).toContain('- build interactive pages');
    });

    it('no longer opens a tool-less turn with the code it cannot run', () => {
      const preamble = String(buildCapabilityPreamble({ tools: [], ...v7 }));

      expect(preamble).toContain('write the answer, the code or the artifact directly');
      expect(preamble).not.toContain('No tools are available on this turn');
    });

    it('leaves earlier versions untouched by the new turn state', () => {
      const v6 = { promptSelection: { variants: { 'chat.system': 6 } } };
      const plain = buildCapabilityPreamble({ tools: [officeTool], ...v6 });

      expect(
        buildCapabilityPreamble({
          tools: [officeTool],
          artifacts: true,
          artifactConnectors: true,
          productCapabilities: ['canChat'],
          ...v6,
        }),
      ).toBe(plain);
    });
  });
});

describe('chatSystemPromptDescribesProductCapabilities', () => {
  it('is true only for a version that renders the product overview', () => {
    const select = (version: number) => ({ variants: { 'chat.system': version } });

    expect(chatSystemPromptDescribesProductCapabilities(select(7))).toBe(true);
    expect(chatSystemPromptDescribesProductCapabilities(select(6))).toBe(false);
    expect(chatSystemPromptDescribesProductCapabilities(select(9))).toBe(false);
  });
});

describe('rich inline blocks per surface', () => {
  const versionsWithUnavailableText = CHAT_SYSTEM_PROMPT_VERSIONS.filter(
    ({ sections }) =>
      sections['inline_blocks'] !== undefined &&
      sections['inline_blocks_unavailable'] !== undefined,
  ).map(({ version }) => version);

  it('has a published version that says inline blocks are unavailable on some surfaces', () => {
    expect(versionsWithUnavailableText.length).toBeGreaterThan(0);
  });

  describe.each(versionsWithUnavailableText)('chat system prompt version %s', (version) => {
    const sections = chatSystemPromptSections(version);
    const preambleFor = (surface: 'web' | 'desktop' | 'mobile' | 'chrome' | 'vscode' | 'cli') =>
      String(
        buildCapabilityPreamble({
          tools: [],
          surface,
          artifacts: true,
          promptSelection: { variants: { 'chat.system': version } },
        }),
      );

    it.each(['web', 'desktop', 'mobile'] as const)(
      'tells the model on %s which fenced blocks render inline',
      (surface) => {
        const preamble = preambleFor(surface);

        expect(preamble).toContain(String(sections['inline_blocks']));
        expect(preamble).not.toContain(String(sections['inline_blocks_unavailable']));
      },
    );

    it.each(['chrome', 'vscode', 'cli'] as const)(
      'tells the model on %s that rich inline blocks are not shown',
      (surface) => {
        const preamble = preambleFor(surface);

        expect(preamble).toContain(String(sections['inline_blocks_unavailable']));
        expect(preamble).not.toContain(String(sections['inline_blocks']));
      },
    );
  });
});

describe('product facts on a turn whose caller does not know the account', () => {
  const gmail = {
    userTexts: ['Can you read my Gmail and connect it here?'],
    assistantTexts: [],
    attachments: false,
  };

  it('claims nothing about connecting for a schedule or Slack reply, and still names Gmail as coming soon', () => {
    const preamble = buildCapabilityPreamble({
      tools: [],
      surface: 'slack',
      conversation: gmail,
      promptSelection: { variants: { 'chat.system': 33 } },
    });

    expect(preamble).toMatch(/Coming soon as apps to connect in chat[^\n]*\bGmail\b/u);
    expect(preamble).not.toContain('Connecting apps is not available here');
    expect(preamble).not.toContain('No app can be connected');
  });

  it('tells a plan-locked account which apps a paid plan connects', () => {
    const preamble = buildCapabilityPreamble({
      tools: [],
      surface: 'web',
      conversation: gmail,
      productCapabilities: [],
      planLockedFeatures: ['canUseConnectors'],
      promptSelection: { variants: { 'chat.system': 33 } },
    });

    expect(preamble).toContain('Apps a paid plan can connect');
  });
});
