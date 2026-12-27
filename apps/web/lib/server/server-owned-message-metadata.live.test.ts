// @vitest-environment node
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it } from 'vitest';

import { withServerOwnedMetadataKeptSql } from './server-owned-message-metadata';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

/** A client save of `incoming` onto a stored row holding `stored`, over literals. */
async function savedOnto(stored: unknown, incoming: unknown): Promise<Record<string, unknown>> {
  const [row] = await database!.query<{ value: Record<string, unknown> }>(
    `select ${withServerOwnedMetadataKeptSql('existing', '$2::jsonb')} as value
       from (select $1::jsonb as metadata) existing`,
    [JSON.stringify(stored), JSON.stringify(incoming)],
  );
  return row!.value;
}

const INVOCATIONS = { offered: ['web_search'], observed: true, evidenced: ['searchResults'] };

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its test step; every case only selects over literals.
describe.skipIf(!live)('a client save against PostgreSQL', () => {
  it('keeps the server’s record of what the turn read', async () => {
    expect(
      await savedOnto(
        { outsideContent: true, toolInvocations: INVOCATIONS, tools: [{ name: 'web_search' }] },
        { tools: [] },
      ),
    ).toEqual({ outsideContent: true, toolInvocations: INVOCATIONS, tools: [] });
  });

  it('cannot clear or rewrite the record', async () => {
    expect(
      await savedOnto(
        { outsideContent: true, toolInvocations: INVOCATIONS },
        { outsideContent: false, toolInvocations: { observed: false } },
      ),
    ).toEqual({ outsideContent: true, toolInvocations: INVOCATIONS });
  });

  it('keeps the research and sources a save leaves out, and takes the ones it names', async () => {
    const stored = {
      research: { phase: 'complete', sources: 4 },
      searchResults: [{ url: 'https://example.com/a' }],
      citations: [{ url: 'https://example.com/a' }],
      tools: [{ name: 'web_search' }],
    };
    expect(await savedOnto(stored, { finishReason: 'stop' })).toEqual({
      research: stored.research,
      searchResults: stored.searchResults,
      citations: stored.citations,
      finishReason: 'stop',
    });
    expect(
      await savedOnto(stored, { research: { phase: 'complete', runId: 'run-1' } }),
    ).toMatchObject({ research: { phase: 'complete', runId: 'run-1' } });
  });

  it('keeps what an answer offers when a page that never saw the offer saves it', async () => {
    const offers = {
      researchOffer: true,
      connectorOffer: [{ id: 'notion', state: 'connect' }],
    };
    expect(await savedOnto(offers, { finishReason: 'stop' })).toEqual({
      ...offers,
      finishReason: 'stop',
    });
    expect(await savedOnto(offers, { researchOffer: false })).toMatchObject({
      researchOffer: false,
    });
  });

  it('changes nothing else, and adds nothing to a row the server never marked', async () => {
    expect(await savedOnto({ reaction: 'thumbsUp' }, { reaction: null })).toEqual({
      reaction: null,
    });
    expect(await savedOnto(null, { tools: [] })).toEqual({ tools: [] });
  });
});
