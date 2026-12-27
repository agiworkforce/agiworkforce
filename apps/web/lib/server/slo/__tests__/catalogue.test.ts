import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  alertableSlos,
  declaredOnlySlos,
  findSlo,
  measuredSlos,
  publishedSlos,
  segmentableSlos,
  segmentColumn,
  segmentsOf,
  SLO_CATALOGUE,
  SLO_SEGMENTS,
} from '../catalogue';
import { TOOL_AUDIT_EVENT_TYPES } from '../tool-audit-events';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../db/neon');

const DOMAINS_FROM_SECTION_90 = [
  'Authentication',
  'Chat',
  'First token',
  'Completion',
  'Tool execution',
  'Work',
  'Research',
  'File upload',
  'File parsing',
  'Search',
  'Remote control',
  'Browser',
  'Notifications',
  'Billing events',
];

function migrationCorpus(): string {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'))
    .join('\n')
    .toLowerCase();
}

const APP_ROOT = path.resolve(__dirname, '../../../..');
const CODE_DIRS = ['app', 'lib', 'features'];
const STATEMENT_LENGTH = 2_000;
const SQL_WORDS = new Set('and any array false interval is not now null or true'.split(' '));

function appCode(): string {
  return CODE_DIRS.flatMap((directory) =>
    readdirSync(path.join(APP_ROOT, directory), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name) && !/\.test\.|__tests__/.test(name))
      .map((name) => readFileSync(path.join(APP_ROOT, directory, name), 'utf8')),
  )
    .join('\n')
    .toLowerCase();
}

/** Every database function by name, each with the body the newest migration gave it. */
function databaseFunctions(): Map<string, string> {
  const functions = new Map<string, string>();
  for (const definition of migrationCorpus()
    .split(/create or replace function /)
    .slice(1)) {
    const name = /^(?:public\.)?([a-z_0-9]+)\s*\(/.exec(definition)?.[1];
    const quote = /\$[a-z_]*\$/.exec(definition)?.[0];
    if (!name || !quote) continue;
    const start = definition.indexOf(quote) + quote.length;
    const body = definition.slice(start, definition.indexOf(quote, start));
    functions.set(name, `${definition.slice(0, start)}${body}`);
  }
  return functions;
}

function calledNames(text: string): Set<string> {
  return new Set([...text.matchAll(/([a-z_0-9]+)\s*\(/g)].map((match) => match[1] ?? ''));
}

/** App code, the database functions it reaches, and the triggers that run by themselves. */
function reachableWriters(): string {
  const functions = databaseFunctions();
  const reached = [appCode()];
  for (const [name, body] of functions) {
    if (!body.includes('returns trigger')) continue;
    reached.push(body);
    functions.delete(name);
  }
  for (let index = 0; index < reached.length; index += 1) {
    for (const name of calledNames(reached[index] ?? '')) {
      const body = functions.get(name);
      if (body === undefined) continue;
      reached.push(body);
      functions.delete(name);
    }
  }
  return reached.join('\n');
}

function writesTo(table: string, writers: string): string {
  const statement = new RegExp(`(?:insert into|update)\\s+(?:public\\.)?${table}\\b`, 'g');
  return [...writers.matchAll(statement)]
    .map((match) => writers.slice(match.index, match.index + STATEMENT_LENGTH))
    .join('\n');
}

function columnsRead(rule: string): string[] {
  const words = rule.replace(/'[^']*'/g, ' ').match(/[a-z_]+/g) ?? [];
  return [...new Set(words)].filter((word) => !SQL_WORDS.has(word));
}

describe('SLO catalogue', () => {
  it('measures only from rows something writes, with the columns its rule reads', () => {
    const writers = reachableWriters();
    const unwritten: string[] = [];
    for (const slo of SLO_CATALOGUE) {
      if (!slo.source) continue;
      const { table, eligible, good } = slo.source;
      const written = writesTo(table, writers);
      if (!/insert into/.test(written)) {
        unwritten.push(`${slo.id}: nothing inserts into ${table}`);
        continue;
      }
      for (const column of columnsRead(`${eligible} ${good}`)) {
        if (!new RegExp(`\\b${column}\\b`).test(written)) {
          unwritten.push(`${slo.id}: nothing sets ${table}.${column}`);
        }
      }
    }
    expect(unwritten).toEqual([]);
  }, 30_000);

  it('covers every service-level domain exactly once', () => {
    expect(publishedSlos().map((slo) => slo.domain)).toEqual(DOMAINS_FROM_SECTION_90);
    expect(new Set(SLO_CATALOGUE.map((slo) => slo.id)).size).toBe(SLO_CATALOGUE.length);
  });

  it('publishes nothing §90 does not promise, while alerting on more than it', () => {
    const published = new Set(publishedSlos().map((slo) => slo.id));
    const alertable = alertableSlos().map((slo) => slo.id);
    expect(alertable).toContain('billing-usage');
    expect(alertable).toContain('entitlement-activation');
    expect(published.has('billing-usage')).toBe(false);
    expect(published.has('entitlement-activation')).toBe(false);
  });

  it('states an objective strictly between zero and one for every domain', () => {
    for (const slo of SLO_CATALOGUE) {
      expect(slo.objective).toBeGreaterThan(0);
      expect(slo.objective).toBeLessThan(1);
      expect(slo.windowDays).toBeGreaterThan(0);
      expect(slo.statement.length).toBeGreaterThan(0);
    }
  });

  it('measures every domain from a table that exists, or names the missing instrument', () => {
    const migrations = migrationCorpus();
    for (const slo of SLO_CATALOGUE) {
      if (slo.source) {
        expect(migrations).toContain(
          `create table if not exists public.${slo.source.table} (`.toLowerCase(),
        );
        expect(slo.source.coverage.length).toBeGreaterThan(0);
        expect(slo.missingInstrument).toBeUndefined();
      } else {
        expect(slo.missingInstrument?.length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it('gives every latency indicator a deadline and a column to measure it on', () => {
    for (const slo of SLO_CATALOGUE) {
      if (slo.kind !== 'latency') continue;
      expect(slo.thresholdMs).toBeGreaterThan(0);
      expect(slo.source?.latencyMs).toBeTruthy();
      expect(slo.source?.good).toContain('$3');
    }
  });

  it('keeps a threshold parameter out of every availability indicator', () => {
    for (const slo of SLO_CATALOGUE) {
      if (slo.kind === 'latency') continue;
      expect(slo.thresholdMs).toBeUndefined();
      expect(slo.source?.good ?? '').not.toContain('$3');
    }
  });

  it('splits the catalogue into what is measured and what is only declared', () => {
    expect(measuredSlos().length + declaredOnlySlos().length).toBe(publishedSlos().length);
    expect(declaredOnlySlos().map((slo) => slo.id)).toEqual([
      'authentication',
      'search',
      'notifications',
    ]);
  });

  it('counts a tool call that ran, and no call that was refused or handed on', () => {
    const source = findSlo('tool-execution')?.source;

    expect(source?.table).toBe('security_audit_logs');
    for (const type of TOOL_AUDIT_EVENT_TYPES) expect(source?.eligible).toContain(`'${type}'`);
    expect(source?.eligible).toContain(`array['completed', 'failed']`);
    expect(source?.eligible).not.toMatch(/blocked|handed_off|sent_to_device/);
    expect(source?.good).toContain(`'completed'`);
  });

  it('counts a billing event that failed, and not one refused on purpose', () => {
    const source = findSlo('billing-events')?.source;

    expect(source?.eligible).toContain(`'failed'`);
    expect(source?.eligible).not.toContain('unprocessable');
    expect(source?.eligible).not.toContain(`<> 'processing'`);
    expect(source?.coverage).toContain('refused');
  });

  it('segments the routed objectives by region, provider and model', () => {
    for (const id of ['chat', 'first-token', 'completion']) {
      const slo = findSlo(id);
      expect(segmentsOf(slo!)).toEqual(SLO_SEGMENTS);
      expect(segmentColumn(slo!, 'model')).toBe('model_key');
      expect(segmentColumn(slo!, 'provider')).toBe('provider');
      expect(segmentColumn(slo!, 'region')).toBe('region');
    }
  });

  it('never claims a segment for an indicator whose table has no such column', () => {
    const migrations = migrationCorpus();
    for (const slo of SLO_CATALOGUE) {
      for (const segment of segmentsOf(slo)) {
        const column = segmentColumn(slo, segment);
        expect(column).toBeTruthy();
        expect(migrations).toContain(column!.toLowerCase());
      }
    }
    expect(segmentsOf(findSlo('work')!)).toEqual([]);
  });

  it('lists the indicators a given segment can split', () => {
    expect(segmentableSlos('model').map((slo) => slo.id)).toEqual([
      'chat',
      'first-token',
      'completion',
    ]);
  });

  it('finds a definition by id', () => {
    expect(findSlo('chat')?.domain).toBe('Chat');
    expect(findSlo('nothing-here')).toBeUndefined();
  });
});
