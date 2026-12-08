import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AD_EVENT_TYPES,
  AD_LANGUAGES,
  AD_REPORT_REASONS,
  AD_TOPICS,
} from '@agiworkforce/cloud-contracts';

const name = '0469_ads_pilot';
const sql = readFileSync(join(__dirname, `${name}.sql`), 'utf8');
const down = readFileSync(join(__dirname, 'down', `${name}.down.sql`), 'utf8');
const executable = sql
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n');

const USER_TABLES = ['ad_turn_facts', 'ad_decisions', 'ad_events', 'ad_preferences'] as const;
const ALL_TABLES = [...USER_TABLES, 'ad_house_creatives', 'ad_metrics_daily'] as const;

function tableBody(table: string): string {
  const match = new RegExp(
    `create table if not exists public\\.${table} \\(([\\s\\S]*?)\\n\\);`,
  ).exec(executable);
  if (match === null) throw new Error(`${table} is not created`);
  return match[1] as string;
}

const quoted = (values: readonly string[]) => values.map((value) => `'${value}'`).join(', ');

describe('0469 ads pilot tables', () => {
  it('creates the six tables and nothing else', () => {
    const created = [...executable.matchAll(/create table if not exists public\.([a-z_]+)/g)].map(
      (match) => match[1],
    );
    expect(created.sort()).toEqual([...ALL_TABLES].sort());
  });

  it('seeds nothing: no insert, update, delete or copy statement', () => {
    expect(executable).not.toMatch(/\b(insert\s+into|update\s+public|delete\s+from|copy\s)/i);
  });

  it('ties every per-user table to a profile that cascades on delete', () => {
    for (const table of USER_TABLES) {
      expect(tableBody(table)).toMatch(
        /user_id text (?:not null |primary key )?(?:not null )?references public\.profiles\(id\) on delete cascade/,
      );
    }
  });

  it('keeps one decision per answer and one event of each type per decision', () => {
    expect(executable).toContain(
      'create unique index if not exists ad_decisions_message_idx\n  on public.ad_decisions (message_id);',
    );
    expect(tableBody('ad_events')).toContain('unique (decision_id, type)');
    expect(tableBody('ad_events')).toMatch(
      /decision_id uuid not null references public\.ad_decisions\(id\) on delete cascade/,
    );
  });

  it('indexes the reads the caps, the newest facts and the purge make', () => {
    for (const index of [
      'ad_turn_facts_conversation_idx\n  on public.ad_turn_facts (conversation_id, created_at desc)',
      'ad_turn_facts_created_idx\n  on public.ad_turn_facts (created_at)',
      'ad_decisions_user_idx\n  on public.ad_decisions (user_id, created_at desc)',
      'ad_decisions_conversation_idx\n  on public.ad_decisions (conversation_id, created_at desc)',
      'ad_decisions_created_idx\n  on public.ad_decisions (created_at)',
      'ad_events_created_idx\n  on public.ad_events (created_at)',
    ]) {
      expect(executable).toContain(`create index if not exists ${index}`);
    }
  });
});

describe('0469 row security and privileges', () => {
  it('forces row security with an owner policy on each per-user table', () => {
    for (const table of USER_TABLES) {
      expect(executable).toContain(`alter table public.${table} enable row level security;`);
      expect(executable).toContain(`alter table public.${table} force row level security;`);
      expect(executable).toMatch(
        new RegExp(
          `create policy ${table}_owner\\s+on public\\.${table} for all to app_rls\\s+using \\(user_id = \\(select public\\.current_app_user_id\\(\\)\\)\\)`,
        ),
      );
    }
  });

  it('stops a person attaching a row to another person’s conversation or decision', () => {
    for (const table of ['ad_turn_facts', 'ad_decisions']) {
      const policy = new RegExp(`create policy ${table}_owner[\\s\\S]*?\\n  \\);`).exec(
        executable,
      )?.[0];
      expect(policy).toContain('from public.web_conversations conversation');
      expect(policy).toContain('conversation.user_id = (select public.current_app_user_id())');
    }
    const events = /create policy ad_events_owner[\s\S]*?\n {2}\);/.exec(executable)?.[0];
    expect(events).toContain('from public.ad_decisions decision');
    expect(events).toContain('decision.user_id = (select public.current_app_user_id())');
  });

  it('revokes from public and app_rls before granting, with the privileges probed', () => {
    const grants: Record<string, string> = {
      ad_turn_facts: 'select, insert, delete',
      ad_decisions: 'select, insert, delete',
      ad_events: 'select, insert, delete',
      ad_preferences: 'select, insert, update, delete',
      ad_house_creatives: 'select',
    };
    for (const table of ALL_TABLES) {
      const revoke = executable.indexOf(`revoke all on public.${table} from public, app_rls;`);
      expect(revoke, `${table} is revoked`).toBeGreaterThan(-1);
      const grant = grants[table];
      if (grant === undefined) {
        expect(executable).not.toContain(`on public.${table} to app_rls`);
      } else {
        const at = executable.indexOf(`grant ${grant} on public.${table} to app_rls;`);
        expect(at, `${table} grant`).toBeGreaterThan(revoke);
      }
    }
  });

  it('lets a user-scoped connection read approved, reviewed creatives and never write them', () => {
    expect(executable).toMatch(
      /create policy ad_house_creatives_serve_approved\s+on public\.ad_house_creatives for select to app_rls\s+using \(status = 'approved' and reviewed_at is not null\)/,
    );
    expect(executable).not.toMatch(
      /on public\.ad_house_creatives to app_rls[^;]*(insert|update|delete)/,
    );
    expect(executable).toContain('alter table public.ad_house_creatives force row level security;');
  });

  it('leaves the daily totals to the owner connection: no grant, no policy, row security forced', () => {
    expect(executable).not.toMatch(/on public\.ad_metrics_daily to app_rls/);
    expect(executable).not.toMatch(/create policy \w+\s+on public\.ad_metrics_daily/);
    expect(executable).toContain('alter table public.ad_metrics_daily force row level security;');
  });
});

describe('0469 checks mirror the ads contract', () => {
  it('closes the topics, languages, event types and report reasons on the contract’s lists', () => {
    const squeezed = executable.replace(/\s+/g, '');
    const list = (values: readonly string[]) => `(${quoted(values).replace(/, /g, ',')})`;
    expect(squeezed).toContain(`topicin${list(AD_TOPICS)}`);
    expect(squeezed).toContain(`array[${quoted(AD_TOPICS).replace(/, /g, ',')}]::text[]`);
    expect(squeezed).toContain(`localein${list(AD_LANGUAGES)}`);
    expect(squeezed).toContain(`typein${list(AD_EVENT_TYPES)}`);
    expect(squeezed).toContain(`report_reasonin${list(AD_REPORT_REASONS)}`);
  });

  it('allows an ad only in the exposed arm, with its ad, provider and topic', () => {
    expect(executable).toMatch(
      /constraint ad_decisions_ad_is_complete\s+check \(outcome <> 'ad' or \(arm = 'ads' and ad_id is not null and provider is not null and topic is not null\)\)/,
    );
    expect(executable).toContain("check (arm in ('control', 'ads'))");
    expect(executable).toContain("check (outcome in ('ad', 'none'))");
  });

  it('snapshots the advertiser and title of an ad when it is decided, and only then', () => {
    const body = tableBody('ad_decisions');
    expect(body).toContain('ad_advertiser text,');
    expect(body).toContain('ad_title text,');
    const check =
      /constraint ad_decisions_ad_snapshot_check\s+check \(([\s\S]*?)\n {4}\)\n\);/.exec(
        executable,
      )?.[1];
    expect(check).toBeDefined();
    const squeezed = (check as string).replace(/\s+/g, ' ');
    expect(squeezed).toContain(
      "outcome = 'ad' and ad_advertiser is not null and ad_title is not null",
    );
    expect(squeezed).toContain('char_length(btrim(ad_advertiser)) between 1 and 80');
    expect(squeezed).toContain('char_length(btrim(ad_title)) between 1 and 90');
    expect(squeezed).toContain("outcome <> 'ad' and ad_advertiser is null and ad_title is null");
  });

  it('serves an approved creative only with a recorded review', () => {
    expect(executable).toMatch(
      /constraint ad_house_creatives_approval_is_reviewed\s+check \(\s+status <> 'approved'\s+or \(reviewed_at is not null and reviewed_by is not null and btrim\(reviewed_by\) <> ''\)\s+\)/,
    );
    expect(executable).toContain("check (status in ('draft', 'approved', 'paused'))");
  });

  it('refuses a creative link that leaves this origin', () => {
    expect(executable).toContain(
      "href ~ '^/([^/\\\\[:space:][:cntrl:]][^\\\\[:space:][:cntrl:]]*)?$'",
    );
  });

  it('keeps reviewed_by plain text with no foreign key, so removing an operator account never touches the catalogue', () => {
    expect(tableBody('ad_house_creatives')).toMatch(/reviewed_by text,/);
    expect(tableBody('ad_house_creatives')).not.toContain('references');
  });
});

describe('0469 reversal', () => {
  it('drops every table, policy and index in one transaction and retracts its ledger row', () => {
    expect(down).toMatch(/^begin;/m);
    expect(down.trimEnd()).toMatch(/commit;$/);
    for (const table of ALL_TABLES) expect(down).toContain(`drop table if exists public.${table};`);
    for (const match of executable.matchAll(/create (?:unique )?index if not exists (\w+)/g)) {
      expect(down).toContain(`drop index if exists public.${match[1]};`);
    }
    for (const match of executable.matchAll(/create policy (\w+)/g)) {
      expect(down).toContain(`drop policy if exists ${match[1]} on public.`);
    }
    expect(down).toContain("filename = '0469_ads_pilot.sql'");
  });
});
