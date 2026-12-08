import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AD_EVENT_TYPES,
  AD_LANGUAGES,
  AD_REPORT_REASONS,
  AD_TOPICS,
} from '@agiworkforce/cloud-contracts';
import { AD_CLASSIFIER_CALL_REASONS } from '../../lib/ads/constants';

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

  it('lets the application finish a claim, and only that: columns, not rows, and a trigger on top', () => {
    expect(executable).toContain(
      'grant update (outcome, reason, topic, provider, ad_id, ad_advertiser, ad_title, latency_ms)\n  on public.ad_decisions to app_rls;',
    );
    for (const identity of [
      'user_id',
      'conversation_id',
      'message_id',
      'arm',
      'created_at',
      'id',
    ]) {
      const update = /grant update \(([^)]*)\)/.exec(executable)?.[1] ?? '';
      expect(update.split(',').map((column) => column.trim())).not.toContain(identity);
    }
    const trigger =
      /create or replace function public\.ad_decisions_finish_claim_only\(\)[\s\S]*?\$\$;/.exec(
        executable,
      )?.[0];
    expect(trigger).toContain("old.reason <> 'classifying' or new.reason = 'classifying'");
    expect(trigger).toContain('raise exception');
    expect(executable).toMatch(
      /create trigger ad_decisions_finish_claim_only\s+before update on public\.ad_decisions\s+for each row execute function public\.ad_decisions_finish_claim_only\(\);/,
    );
    for (const table of ['ad_turn_facts', 'ad_events']) {
      expect(executable).not.toMatch(new RegExp(`grant update[^;]*on public\\.${table}`));
    }
  });

  it('stamps the finish: an update time the trigger sets and the application cannot', () => {
    expect(tableBody('ad_decisions')).toContain('updated_at timestamptz not null default now(),');
    expect(executable).toMatch(
      /create trigger set_ad_decisions_updated_at\s+before update on public\.ad_decisions\s+for each row execute function public\.set_row_updated_at\(\);/,
    );
    const update = /grant update \(([^)]*)\)/.exec(executable)?.[1] ?? '';
    expect(update.split(',').map((column) => column.trim())).not.toContain('updated_at');
    expect(down).toContain(
      'drop trigger if exists set_ad_decisions_updated_at on public.ad_decisions;',
    );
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

describe('0469 serving provider and the daily limits on topic checks', () => {
  it('records which provider served an answer, in the shape the recorder keeps', () => {
    expect(tableBody('ad_turn_facts')).toContain('served_provider text,');
    expect(executable).toContain(
      "check (served_provider is null or served_provider ~ '^[a-z][a-z0-9_.-]{0,63}$')",
    );
  });

  it('names the same reasons in the partial index and the platform count as the application', () => {
    const list = AD_CLASSIFIER_CALL_REASONS.map((reason) => `'${reason}'`).join(', ');
    const squeeze = (text: string) => text.replace(/\s+/g, ' ');
    const index = /create index if not exists ad_decisions_classifier_calls_idx([\s\S]*?);/.exec(
      executable,
    )?.[1];
    const fn =
      /create or replace function public\.ads_classifier_calls_last_day\(\)([\s\S]*?)\$\$;/.exec(
        executable,
      )?.[1];
    expect(squeeze(index ?? '')).toContain(
      `on public.ad_decisions (created_at) where reason in ( ${list} )`,
    );
    expect(squeeze(fn ?? '')).toContain(`and reason in ( ${list} )`);
  });

  it('reads the platform count through a definer function that returns a number and nothing else', () => {
    const fn =
      /create or replace function public\.ads_classifier_calls_last_day\(\)([\s\S]*?)\$\$;/.exec(
        executable,
      )?.[1];
    expect(fn).toContain('returns bigint');
    expect(fn).toContain('security definer');
    expect(fn).toContain('set search_path = public, pg_temp');
    expect(fn).toContain("created_at > now() - interval '24 hours'");
    expect(fn).not.toMatch(/user_id|message_id|conversation_id/);
    expect(executable).toContain(
      'revoke all on function public.ads_classifier_calls_last_day() from public;',
    );
    expect(executable).toContain(
      'grant execute on function public.ads_classifier_calls_last_day() to app_rls;',
    );
  });

  it('lets the totals table hold a total that belongs to no arm', () => {
    expect(executable).toContain("check (arm in ('control', 'ads', 'all'))");
  });
});

describe('0469 nulls: what a missing fact means', () => {
  it('does not say that every null fact is ineligible, because sensitive_context is not', () => {
    const comments = sql
      .split('\n')
      .filter((line) => line.trimStart().startsWith('--'))
      .join('\n');
    const column = /comment on column public\.ad_turn_facts\.temporary_chat is\s+'([^']|'')*'/.exec(
      sql,
    )?.[0];
    expect(column).toContain('sensitive_context blocks only when true');
    expect(column).not.toContain(
      'Null is ineligible, and so is true, except the two provider limits',
    );
    expect(comments).not.toContain(
      'Every fact is nullable and null means ineligible, so a fact the',
    );
    expect(comments).toContain('sensitive_context blocks');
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

  it.each(['href', 'image_path'])(
    'refuses a %s that reaches this origin’s API, by the same three rules as the contract',
    (column) => {
      expect(executable).toContain(`${column} !~* '^/api([/?#]|%2f|$)'`);
      expect(executable).toContain(`${column} !~* '^/[^/?#]*%(41|49|50|61|69|70)'`);
      expect(executable).toContain(`${column} !~* '(^|/)(\\.|%2e){1,2}($|[/?#]|%2f)'`);
    },
  );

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

  it('drops the claim trigger, its function and the platform count', () => {
    expect(down).toContain('drop function if exists public.ads_classifier_calls_last_day();');
    expect(down).toContain(
      'drop trigger if exists ad_decisions_finish_claim_only on public.ad_decisions;',
    );
    expect(down).toContain('drop function if exists public.ad_decisions_finish_claim_only();');
  });

  it('no longer says a rollback needs a deploy first: erasure, export and the controls gate tolerate the tables going', () => {
    expect(down).not.toContain('Deploy a build that does not name these tables first');
    expect(down).toContain('read a missing ads table as no data');
  });
});
