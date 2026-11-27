import { describe, expect, it } from 'vitest';
import type { AgentActivityState, AgentActivityToolEntry } from '@agiworkforce/client-runtime';

import { buildAgentActivitySummary } from '../AgentActivityTimeline';

function search(id: string, urls: string[]): AgentActivityToolEntry {
  return {
    kind: 'tool',
    id: `tool:${id}`,
    toolCallId: id,
    name: 'web_search',
    category: 'web-search',
    summary: 'Searching the web',
    status: 'completed',
    input: { query: 'node lts' },
    startedAtMs: 1_100,
    completedAtMs: 1_500,
    query: 'node lts',
    sources: urls.map((url) => ({ url, title: url })),
  };
}

function finished(entries: AgentActivityToolEntry[]): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-1',
    turnId: 'turn-1',
    lastSequence: 4,
    status: 'completed',
    startedAtMs: 1_000,
    updatedAtMs: 1_900,
    completedAtMs: 1_900,
    entries,
  };
}

const RUN = finished([
  search('s1', ['https://a.example', 'https://b.example']),
  search('s2', ['https://b.example', 'https://c.example']),
]);

describe('web search source count', () => {
  it('never prints what the searches retrieved as sources', () => {
    expect(buildAgentActivitySummary(RUN, 2_000)).toBe('Searched the web');
  });

  it('prints the count the finished answer cites when one is given', () => {
    expect(buildAgentActivitySummary(RUN, 2_000, undefined, 1)).toBe('Searched the web · 1 source');
  });

  it('names the search without a count when the answer cites nothing', () => {
    expect(buildAgentActivitySummary(RUN, 2_000, undefined, 0)).toBe('Searched the web');
  });

  it('shows a live search without any count', () => {
    expect(
      buildAgentActivitySummary(
        {
          ...RUN,
          status: 'running',
          completedAtMs: undefined,
          entries: [
            { ...search('s3', ['https://a.example']), status: 'running', completedAtMs: undefined },
          ],
        },
        5_000,
      ),
    ).toBe('Searching the web');
  });
});
