import { describe, expect, it } from 'vitest';
import { orderInteractiveCards } from '@agiworkforce/types';
import { COUNCIL_MESSAGE_METADATA_KEY, readCouncilMessageReference } from '../council';
import { readPersistedInteractiveCards } from '../interactive-cards';
import { SERVER_OWNED_MESSAGE_METADATA_KEYS } from '../replayed-tool-trust';

import {
  MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
  ManagedCloudMessageMetadataSchema,
  managedCloudMetadataLength,
} from '../conversations';
import {
  METADATA_TRUNCATED_KEY,
  PERSISTED_METADATA_MAX_SNIPPET_CHARS,
  PERSISTED_METADATA_MAX_SOURCES,
  PERSISTED_METADATA_MAX_THINKING_CHARS,
  PERSISTED_METADATA_MAX_TOOLS,
  projectPersistedMessageMetadata,
} from '../message-metadata-projection';

function source(index: number, snippetChars = 4_000): Record<string, unknown> {
  return {
    title: `Result ${index} `.repeat(60),
    url: `https://example.com/${index}`,
    snippet: 'x'.repeat(snippetChars),
    favicon: `data:image/png;base64,${'A'.repeat(4_000)}`,
    source: 'Example Publisher',
    publishedDate: '2026-09-01',
  };
}

describe('projectPersistedMessageMetadata', () => {
  it('keeps a plan cancellation when unrelated metadata exceeds the row budget', () => {
    const projected = projectPersistedMessageMetadata({
      agiWorkPlanDeclined: true,
      ...Object.fromEntries(Array.from({ length: 2_000 }, (_, index) => [`extra-${index}`, true])),
    });
    expect(projected?.['agiWorkPlanDeclined']).toBe(true);
    expect(managedCloudMetadataLength(projected)).toBeLessThanOrEqual(
      MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
    );
  });

  it('keeps the council an answer belongs to when the rest of the row overflows', () => {
    const council = {
      runId: '11111111-1111-4111-8111-111111111111',
      status: 'completed',
      agents: 9,
      startedAt: '2026-12-26T10:00:00.000Z',
      endedAt: '2026-12-26T10:04:10.000Z',
    };
    const projected = projectPersistedMessageMetadata({
      council,
      thinkingContent: 'x'.repeat(40_000),
      searchResults: { query: 'q', results: Array.from({ length: 40 }, (_, i) => source(i)) },
      ...Object.fromEntries(Array.from({ length: 2_000 }, (_, index) => [`extra-${index}`, true])),
    });
    expect(readCouncilMessageReference(projected)).toEqual(council);
    expect(managedCloudMetadataLength(projected)).toBeLessThanOrEqual(
      MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
    );
  });

  it('leaves the council to the server when a client saves the row', () => {
    expect(SERVER_OWNED_MESSAGE_METADATA_KEYS).toContain(COUNCIL_MESSAGE_METADATA_KEY);
  });

  it('passes undefined through so a turn with nothing to save still sends nothing', () => {
    expect(projectPersistedMessageMetadata(undefined)).toBeUndefined();
  });

  it('keeps the three fields a source card renders and drops the derivable favicon', () => {
    const projected = projectPersistedMessageMetadata({
      searchResults: { query: 'q', results: [source(1)], timestamp: '2026-09-13T00:00:00.000Z' },
    });
    const results = (projected?.['searchResults'] as { results: Record<string, unknown>[] })
      .results;
    expect(results[0]).toMatchObject({
      url: 'https://example.com/1',
      source: 'Example Publisher',
      publishedDate: '2026-09-01',
    });
    expect(results[0]?.['favicon']).toBeUndefined();
    expect(String(results[0]?.['snippet'])).toHaveLength(PERSISTED_METADATA_MAX_SNIPPET_CHARS);
  });

  it('caps the source list, the citation list and the tool timeline', () => {
    const projected = projectPersistedMessageMetadata({
      searchResults: Array.from({ length: 90 }, (_, i) => ({
        title: `Result ${i}`,
        url: `https://example.com/${i}`,
        snippet: 'short',
      })),
      citations: Array.from({ length: 90 }, (_, i) => ({
        type: 'url_citation',
        url: `https://example.com/${i}`,
        title: 'T',
      })),
      tools: Array.from({ length: 200 }, () => ({ name: 'web_search', status: 'completed' })),
    });
    expect(projected?.['searchResults']).toHaveLength(PERSISTED_METADATA_MAX_SOURCES);
    expect(projected?.['citations']).toHaveLength(PERSISTED_METADATA_MAX_SOURCES);
    expect(projected?.['tools']).toHaveLength(PERSISTED_METADATA_MAX_TOOLS);
  });

  it('keeps tool arguments as objects rather than replacing them with a string', () => {
    const projected = projectPersistedMessageMetadata({
      tools: [{ name: 'web_search', status: 'completed', rawArgs: { query: 'z'.repeat(5_000) } }],
    });
    const tool = (projected?.['tools'] as Record<string, unknown>[])[0];
    expect(typeof tool?.['rawArgs']).toBe('object');
    expect(typeof (tool?.['rawArgs'] as Record<string, unknown>)['query']).toBe('string');
  });

  it('clips reasoning rather than dropping the turn that produced it', () => {
    const projected = projectPersistedMessageMetadata({ thinkingContent: 'a'.repeat(200_000) });
    expect(String(projected?.['thinkingContent'])).toHaveLength(
      PERSISTED_METADATA_MAX_THINKING_CHARS,
    );
  });

  it('keeps the cells of a workbook the assistant made', () => {
    const sheets = [{ name: 'Fruit', rows: [['Banana', '4', '=B2*2']] }];
    const projected = projectPersistedMessageMetadata({
      tools: [{ name: 'create_office_file', status: 'completed', parameters: { sheets } }],
    });
    expect(projected?.['tools']).toEqual([
      { name: 'create_office_file', status: 'completed', parameters: { sheets } },
    ]);
  });

  it('keeps the record of a call that made a large workbook, and of the calls beside it', () => {
    const rows = Array.from({ length: 60 }, () => Array.from({ length: 6 }, () => 'x'.repeat(50)));
    const call = (toolCallId: string) => ({
      name: 'create_office_file',
      status: 'completed',
      toolCallId,
      parameters: { filename: 'large.xlsx', sheets: [{ name: 'Data', rows }] },
      result: 'Made large.xlsx.',
    });
    const tools = projectPersistedMessageMetadata({ tools: [call('call_1'), call('call_2')] })?.[
      'tools'
    ] as Array<Record<string, unknown>>;
    expect(tools.map((tool) => [tool['toolCallId'], tool['result']])).toEqual([
      ['call_1', 'Made large.xlsx.'],
      ['call_2', 'Made large.xlsx.'],
    ]);
    const kept = tools[0]!['parameters'] as {
      filename: string;
      sheets: Array<{ rows: unknown[] }>;
    };
    expect(kept.filename).toBe('large.xlsx');
    expect(kept.sheets[0]!.rows.length).toBeGreaterThan(0);
  });

  it('never mutates the caller metadata', () => {
    const metadata = { searchResults: [source(1)] };
    const before = JSON.stringify(metadata);
    projectPersistedMessageMetadata(metadata);
    expect(JSON.stringify(metadata)).toBe(before);
  });

  it('stays under the stored cap for every adversarial shape, and says when it dropped a key', () => {
    const cases: Array<Record<string, unknown>> = [
      { searchResults: Array.from({ length: 500 }, (_, i) => source(i, 100_000)) },
      {
        searchResults: {
          query: 'q'.repeat(50_000),
          results: Array.from({ length: 500 }, (_, i) => source(i)),
        },
        citations: Array.from({ length: 500 }, (_, i) => ({
          url: `https://example.com/${i}`,
          title: 'T'.repeat(10_000),
          cited_text: 'C'.repeat(10_000),
        })),
        tools: Array.from({ length: 500 }, (_, i) => ({
          name: `tool-${i}`,
          status: 'completed',
          result: 'r'.repeat(20_000),
          parameters: { nested: { deep: { deeper: { deepest: 'd'.repeat(20_000) } } } },
        })),
        thinkingContent: 'think'.repeat(50_000),
        thinkingSegments: Array.from({ length: 200 }, (_, i) => ({
          id: String(i),
          content: 'seg'.repeat(20_000),
          isStreaming: false,
          startedAt: '2026-09-13T00:00:00.000Z',
          completedAt: null,
        })),
        codeExecutionResult: {
          stdout: 's'.repeat(400_000),
          stderr: 'e'.repeat(400_000),
          returnCode: 0,
        },
        model: 'm'.repeat(10_000),
        provider: 'p'.repeat(10_000),
      },
      { unknownFutureKey: { blob: 'z'.repeat(500_000) }, model: 'a-model' },
      {
        unknownA: 'a'.repeat(100_000),
        unknownB: 'b'.repeat(100_000),
        unknownC: 'c'.repeat(100_000),
      },
      {
        research: { report: 'r'.repeat(300_000) },
        generatedFiles: Array.from({ length: 400 }, () => ({ uri: 'u'.repeat(3_000) })),
      },
    ];

    for (const metadata of cases) {
      const projected = projectPersistedMessageMetadata(metadata);
      expect(managedCloudMetadataLength(projected)).toBeLessThanOrEqual(
        MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
      );
      expect(ManagedCloudMessageMetadataSchema.safeParse(projected).success).toBe(true);
    }

    const dropped = projectPersistedMessageMetadata({
      unknownFutureKey: { blob: 'z'.repeat(500_000) },
    });
    expect(dropped?.[METADATA_TRUNCATED_KEY]).toBe(true);
  });

  it('keeps an attachment descriptor and never stores half of its inline bytes', () => {
    const projected = projectPersistedMessageMetadata({
      attachments: [
        {
          id: 'att-1',
          assetId: 'asset-1',
          type: 'image',
          name: 'chart.png',
          size: 41_233,
          mimeType: 'image/png',
          url: 'https://storage.example/asset-1',
          content: `data:image/png;base64,${'A'.repeat(400_000)}`,
        },
      ],
    });
    const attachments = projected?.['attachments'] as Record<string, unknown>[];
    expect(attachments).toHaveLength(1);
    expect(attachments[0]).toMatchObject({
      id: 'att-1',
      assetId: 'asset-1',
      name: 'chart.png',
      url: 'https://storage.example/asset-1',
    });
    expect(attachments[0]?.['content']).toBeUndefined();
    expect(projected?.[METADATA_TRUNCATED_KEY]).toBeUndefined();
  });

  it('leaves an ordinary turn untouched and unflagged', () => {
    const metadata = {
      model: 'a-model',
      provider: 'a-provider',
      searchResults: { query: 'fed funds rate', results: [source(1, 200)], timestamp: 'now' },
      citations: [{ type: 'url_citation', url: 'https://example.com/1', title: 'Result 1' }],
      tools: [{ name: 'web_search', status: 'completed', durationMs: 1200 }],
    };
    const projected = projectPersistedMessageMetadata(metadata);
    expect(projected?.[METADATA_TRUNCATED_KEY]).toBeUndefined();
    expect(managedCloudMetadataLength(projected)).toBeLessThan(
      MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
    );
  });

  it('keeps route provenance when oversized optional metadata is dropped', () => {
    const projected = projectPersistedMessageMetadata({
      routeLane: 'free',
      unknownFutureKey: { blob: 'z'.repeat(500_000) },
    });

    expect(projected?.['routeLane']).toBe('free');
    expect(projected?.[METADATA_TRUNCATED_KEY]).toBe(true);
  });

  it('keeps a completed search step after bounding its oversized source snippets', () => {
    const activity = {
      schemaVersion: 1,
      sessionId: 'session-1',
      turnId: 'turn-1',
      lastSequence: 5,
      status: 'completed',
      startedAtMs: 1,
      updatedAtMs: 2,
      completedAtMs: 2,
      entries: [
        {
          kind: 'tool',
          id: 'tool:search-1',
          toolCallId: 'search-1',
          name: 'web_search',
          category: 'web-search',
          summary: 'Searching the web',
          status: 'completed',
          startedAtMs: 1,
          completedAtMs: 2,
          query: 'official IANA example domains page',
          sources: Array.from({ length: 5 }, (_, index) => ({
            url: `https://example.com/${index}`,
            title: `Result ${index}`,
            snippet: 'x'.repeat(1_000),
          })),
        },
      ],
    };

    const projected = projectPersistedMessageMetadata({ agentActivity: activity });
    const storedActivity = projected?.['agentActivity'] as typeof activity;

    expect(storedActivity.status).toBe('completed');
    expect(storedActivity.entries).toHaveLength(1);
    expect(storedActivity.entries[0]).toMatchObject({
      kind: 'tool',
      category: 'web-search',
      status: 'completed',
      query: 'official IANA example domains page',
    });
    expect(storedActivity.entries[0]?.sources).toHaveLength(5);
    expect(JSON.stringify(storedActivity)).not.toContain('x'.repeat(1_000));
    expect(projected?.[METADATA_TRUNCATED_KEY]).toBe(true);
    expect(managedCloudMetadataLength(projected)).toBeLessThanOrEqual(
      MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
    );
    expect(activity.entries[0]?.sources[0]?.snippet).toHaveLength(1_000);
  });

  it('keeps every step of a long run when their inputs overflow the activity budget', () => {
    const tool = (index: number) => ({
      kind: 'tool',
      id: `tool:call-${index}`,
      toolCallId: `call-${index}`,
      name: index % 2 === 0 ? 'execute_code' : 'skill',
      category: index % 2 === 0 ? 'code-execution' : 'skill',
      summary: `Step ${index}`,
      status: 'completed',
      startedAtMs: index * 10,
      completedAtMs: index * 10 + 5,
      input: { code: 'c'.repeat(2_000) },
      command: 'k'.repeat(2_000),
    });
    const entries = Array.from({ length: 14 }, (_, index) => tool(index));
    const projected = projectPersistedMessageMetadata({
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'session-1',
        turnId: 'turn-1',
        lastSequence: 90,
        status: 'completed',
        startedAtMs: 1,
        updatedAtMs: 200,
        completedAtMs: 200,
        entries,
      },
    });
    const stored = projected?.['agentActivity'] as { entries: Array<{ toolCallId: string }> };

    expect(stored.entries.map((entry) => entry.toolCallId)).toEqual(
      entries.map((entry) => entry.toolCallId),
    );
    expect(managedCloudMetadataLength(projected)).toBeLessThanOrEqual(
      MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
    );
  });

  it('keeps the approval identity when one tool entry exceeds the activity budget', () => {
    const projected = projectPersistedMessageMetadata({
      agentActivity: {
        schemaVersion: 1,
        sessionId: 'session-1',
        turnId: 'turn-1',
        lastSequence: 5,
        status: 'awaiting-approval',
        startedAtMs: 1,
        updatedAtMs: 2,
        entries: [
          {
            kind: 'tool',
            id: 'tool:search-1',
            toolCallId: 'search-1',
            name: 'web_search',
            category: 'web-search',
            summary: 'Review Web Search action',
            status: 'awaiting-approval',
            startedAtMs: 1,
            approval: { id: 'approval-1', riskLevel: 'low' },
            input: { query: 'q'.repeat(1_000) },
            sources: Array.from({ length: 6 }, (_, index) => ({
              url: `https://example.com/${index}${'u'.repeat(500)}`,
              title: 't'.repeat(500),
              snippet: 's'.repeat(1_000),
            })),
            files: Array.from({ length: 8 }, (_, index) => ({
              path: `/tmp/${index}${'p'.repeat(500)}`,
              change: 'modified',
            })),
          },
        ],
      },
    });
    const activity = projected?.['agentActivity'] as {
      entries: Array<{ toolCallId: string; approval: { id: string } }>;
    };

    expect(activity.entries).toHaveLength(1);
    expect(activity.entries[0]?.toolCallId).toBe('search-1');
    expect(activity.entries[0]?.approval.id).toBe('approval-1');
    expect(managedCloudMetadataLength(projected)).toBeLessThanOrEqual(
      MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
    );
  });
});

describe('interactive cards in a saved message', () => {
  function stockCard(cardId: string, points: number) {
    return {
      schemaVersion: 1,
      cardId,
      kind: 'stock-quote.v1',
      createdAt: '2026-11-26T00:00:00.000Z',
      fallback: { headline: 'NVIDIA (NVDA)', text: 'NVDA $149.30' },
      producedBy: { toolCallId: cardId, toolName: 'get_stock_quote' },
      body: {
        symbol: 'NVDA',
        name: 'NVIDIA Corporation',
        currency: 'USD',
        price: 149.3,
        change: -6.08,
        changePercent: -3.91,
        asOf: '2026-11-25T21:00:00.000Z',
        session: 'closed',
        chart: {
          range: '1D',
          timeZone: 'America/New_York',
          points: Array.from({ length: points }, (_, i) => [
            1795600800 + i * 300,
            140 + (i % 17) / 3,
          ]),
        },
        stats: [{ label: 'Market cap', value: '$3.6T' }],
        source: { name: 'Financial Modeling Prep', url: 'https://financialmodelingprep.com' },
      },
    };
  }

  it('keeps a card larger than a few thousand characters readable after saving', () => {
    const card = stockCard('call_big', 190);
    expect(JSON.stringify(card).length).toBeGreaterThan(3_000);
    const projected = projectPersistedMessageMetadata({ interactiveCards: [card] });
    const cards = readPersistedInteractiveCards(projected);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.recognized).toBe(true);
  });

  it('keeps the plan the user asked for when the extra cards overflow the share', () => {
    const plan = {
      schemaVersion: 1,
      cardId: 'call_plan',
      kind: 'itinerary.v1',
      createdAt: '2026-11-28T00:00:00.000Z',
      fallback: { headline: 'Three days in Lisbon', text: '1. Castelo de São Jorge (Day 1)' },
      producedBy: { toolCallId: 'call_plan', toolName: 'plan_itinerary' },
      body: {
        title: 'Three days in Lisbon',
        summary: '',
        summarySources: [],
        region: { label: 'Lisbon, Portugal', timeZone: 'Europe/Lisbon' },
        places: [{ status: 'unresolved', query: 'Castelo de São Jorge', reason: 'not_looked_up' }],
        stops: [
          {
            id: 's1',
            pin: 1,
            placeIndex: 0,
            dayLabel: 'Day 1',
            startTimeLabel: '9:00',
            note: '',
            sources: [],
          },
        ],
        route: { status: 'unavailable', reason: 'provider_unavailable', unresolvedStopCount: 0 },
      },
    };
    const projected = projectPersistedMessageMetadata({
      interactiveCards: [
        stockCard('call_a', 190),
        stockCard('call_b', 190),
        stockCard('call_c', 190),
        plan,
      ],
    });
    const cards = readPersistedInteractiveCards(projected);
    expect(cards.length).toBeLessThan(4);
    expect(cards.map((card) => card.cardId)).toContain('call_plan');
    expect(cards.find((card) => card.cardId === 'call_plan')?.recognized).toBe(true);

    const fitting = [stockCard('call_a', 20), plan];
    const reopened = readPersistedInteractiveCards(
      projectPersistedMessageMetadata({ interactiveCards: fitting }),
    );
    expect(reopened.map((card) => card.cardId)).toEqual(
      orderInteractiveCards(fitting).map((card) => card.cardId),
    );
  });

  it('drops a trailing card whole rather than leaving a broken one', () => {
    const projected = projectPersistedMessageMetadata({
      interactiveCards: [
        stockCard('call_a', 190),
        stockCard('call_b', 190),
        stockCard('call_c', 190),
      ],
    });
    const raw = (projected?.['interactiveCards'] ?? []) as unknown[];
    const cards = readPersistedInteractiveCards(projected);
    expect(cards.length).toBe(raw.length);
    expect(cards.length).toBeGreaterThanOrEqual(1);
    expect(cards.every((card) => card.recognized)).toBe(true);
  });
});

describe('citation offsets', () => {
  it('keeps a well-formed copy and bounds its entries and URLs', () => {
    const offsets = Array.from({ length: 80 }, (_, index) => [
      index * 10,
      `https://example.com/${'p'.repeat(index === 0 ? 5_000 : 4)}/${index}`,
    ]);
    const projected = projectPersistedMessageMetadata({
      citationOffsets: { textLength: 800, textHash: 'm8-abc', offsets },
    });
    const kept = projected?.['citationOffsets'] as {
      textLength: number;
      textHash: string;
      offsets: Array<[number, string]>;
    };
    expect(kept.textLength).toBe(800);
    expect(kept.textHash).toBe('m8-abc');
    expect(kept.offsets.length).toBeLessThanOrEqual(60);
    expect(kept.offsets[0]![1].length).toBeLessThanOrEqual(2_048);
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(3_000);
  });

  it('drops a malformed copy rather than storing it', () => {
    expect(
      projectPersistedMessageMetadata({ citationOffsets: { offsets: 'not a list' } })?.[
        'citationOffsets'
      ],
    ).toBeUndefined();
  });
});
