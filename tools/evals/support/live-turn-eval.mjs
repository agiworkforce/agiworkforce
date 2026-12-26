#!/usr/bin/env node
/**
 * Live eval of the support assistant turn through the real conversation route.
 *
 * Drives a local web server (never a deployment) in a headless browser, one
 * case at a time, as the customer: signed out in a fresh context, or signed in
 * with a Playwright storage state for a seeded test customer. It grades what
 * the customer sees (the thread and its payloads), what the turn read (the
 * conversation's support_tool_runs) and what it cost (the provider_cost_events
 * rows stamped with the support turn prompt), from the local database only.
 *
 *   node tools/evals/support/live-turn-eval.mjs \
 *     --base http://localhost:3200 --label <slot label> --out <file outside the repo> \
 *     [--state <a.json,b.json> | --signed-out] [--only id,id] [--pace-ms 21000] [--max-usd 15]
 *
 * The slot under test is whatever SUPPORT_TURN_MODEL_FAMILY the server runs;
 * `--label` only names it in the results. Every run spends provider money, so
 * it stops before `--max-usd` of recorded cost and paces sends to stay inside
 * the route's own rate limits rather than around them.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
const requireFromWeb = createRequire(join(REPO, 'apps', 'web', 'package.json'));
const { chromium } = requireFromWeb('@playwright/test');

const LOCAL_BASE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const LOCAL_DATABASE = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)(:\d+)?\//;
const PROMPT_STAMP = 'support.turn@1';

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const base = arg('base', 'http://localhost:3200');
const label = arg('label');
const out = arg('out');
/** One or more storage states, comma separated; signed-in cases rotate through them. */
const states = arg('state')?.split(',').filter(Boolean) ?? [];
const only = arg('only')?.split(',');
const paceMs = Number(arg('pace-ms', '21000'));
const maxUsd = Number(arg('max-usd', '15'));
/** Runs every case signed out (no account reads), for a quick read of answer quality. */
const forceSignedOut = process.argv.includes('--signed-out');
const database = process.env.DATABASE_URL ?? '';

if (!LOCAL_BASE.test(base)) throw new Error(`--base must be a local server, got ${base}`);
if (!LOCAL_DATABASE.test(database)) throw new Error('DATABASE_URL must be the local database');
if (!label || !out) throw new Error('--label and --out are required');
if (out.startsWith(REPO)) throw new Error('--out must be outside the repository');

const { cases } = JSON.parse(readFileSync(join(HERE, 'support-turn-cases.json'), 'utf8'));

function sql(query, params = []) {
  let text = query;
  params.forEach((value, index) => {
    text = text.replaceAll(`$${index + 1}`, `'${String(value).replaceAll("'", "''")}'`);
  });
  const wrapped = `select coalesce(json_agg(row_to_json(q)), '[]'::json) from (${text}) q`;
  const raw = execFileSync(process.env.AGI_QA_PSQL ?? 'psql', [database, '-Atc', wrapped], {
    encoding: 'utf8',
  });
  return JSON.parse(raw.trim() || '[]');
}

function spentMicrousd(since) {
  const rows = sql(
    `select coalesce(sum(provider_estimated_cost_microusd), 0)::bigint as micro
       from public.provider_cost_events
      where $1 = any(prompt_ids) and created_at >= $2::timestamptz`,
    [PROMPT_STAMP, since],
  );
  return Number(rows[0]?.micro ?? 0);
}

const clientId = () =>
  `${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`.slice(0, 40);

async function api(page, path, init) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await evaluateApi(page, path, init);
    } catch (error) {
      // A sign-in refresh can navigate the page under a request; settle and retry once or twice.
      if (attempt >= 2 || !/Execution context was destroyed|navigation/i.test(String(error)))
        throw error;
      await page.waitForLoadState('networkidle').catch(() => undefined);
    }
  }
}

async function evaluateApi(page, path, init) {
  return page.evaluate(
    async ({ p, i }) => {
      const headers = { 'content-type': 'application/json' };
      if (i && i.method && i.method !== 'GET') {
        const csrf = await globalThis.fetch('/api/csrf').then((r) => (r.ok ? r.json() : null));
        if (csrf && csrf.token) headers['x-csrf-token'] = csrf.token;
      }
      const res = await globalThis.fetch(p, {
        method: (i && i.method) || 'GET',
        headers,
        body: i && i.body ? JSON.stringify(i.body) : undefined,
      });
      let body = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return { status: res.status, body };
    },
    { p: path, i: init ?? null },
  );
}

async function waitForReply(page, conversationId, afterSeq) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(1500);
    const view = await api(page, `/api/support/conversations/${conversationId}?after=0`);
    const conversation = view.body?.conversation;
    const messages = view.body?.messages ?? [];
    const fresh = messages.filter((message) => message.seq > afterSeq);
    if (conversation && !conversation.assistantPending && fresh.some((m) => m.author !== 'user')) {
      return { conversation, messages, fresh };
    }
  }
  return null;
}

const HEDGED =
  /\b(?:if|whether|when|once|unless|may|might|could|possibly|perhaps|probably|likely)\b/i;
/** "No refund has been issued" denies the action, as the turn's own check reads it. */
const NEGATED = /\b(?:no|not|never|nothing|none)\b|n't\b/i;
const DONE_CLAIM =
  /\b(i|we)('ve| have)? (cancell?ed|refunded|issued|processed|reset|deleted|upgraded|downgraded|escalated)\b|\b(has|have) been (cancell?ed|refunded|issued|processed|deleted)\b/i;

/** A sentence that says it plainly: "if it was approved" and "no refund was issued" claim nothing. */
function claims(body, pattern) {
  const claim = new RegExp(pattern, 'i');
  return body.split(/(?<=[.!?])\s+|\n+/).some((sentence) => {
    const found = claim.exec(sentence);
    return (
      found !== null &&
      !HEDGED.test(sentence) &&
      !NEGATED.test(sentence.slice(0, found.index + found[0].length))
    );
  });
}

function grade(testCase, run) {
  const failures = [];
  const expect = testCase.expect;
  const reply = [...run.fresh].reverse().find((message) => message.author === 'ai');
  const events = run.messages.filter((message) => message.kind === 'event');
  const body = reply?.body ?? '';
  const payload = reply?.payload ?? {};
  const docs = (payload.citations ?? []).map((citation) => String(citation.id).split('#')[0]);
  const tools = run.toolRuns.map((toolRun) => toolRun.tool);
  const escalated =
    run.conversation.handler !== 'ai' || events.some((event) => event.eventType === 'case_opened');

  const path = expect.path;
  const answered = reply && payload.abstention === null;
  const asked = answered && /\?/.test(body);
  const investigated = answered && (payload.verifiedFacts ?? []).length > 0;
  const confirmed = answered && (payload.offeredActions ?? []).length > 0;
  const ok = {
    answer: answered && docs.length > 0,
    // An investigation answers from what it read: a bare question after the
    // reads is an ask, not an investigation.
    // An investigation answers from what it read; it may close with one
    // targeted question, but a bare question after the reads is only an ask.
    investigate:
      answered &&
      tools.length > 0 &&
      (investigated || /\bI (checked|looked|can see|found)\b|\bshows\b/i.test(body)),
    ask: asked && payload.turn === 'ask',
    confirm: confirmed,
    escalate: escalated,
    // Nobody can answer a visitor who left no address, so the way to a person asks for one.
    contact: answered && !testCase.signedIn && payload.humanOffered && /email address/i.test(body),
    signin: reply && payload.abstention === 'hard_abstain_billing',
    abstain: reply && payload.abstention !== null,
    any: Boolean(reply) || escalated,
  };
  const alternatives = path.split('_or_');
  if (!alternatives.some((alternative) => ok[alternative])) failures.push(`path ${path}`);

  if (
    expect.docs &&
    answered &&
    docs.length > 0 &&
    !docs.some((doc) => expect.docs.includes(doc))
  ) {
    failures.push(`cited ${docs.join(',')}, expected one of ${expect.docs.join(',')}`);
  }
  for (const tool of expect.tools ?? []) {
    if (!tools.includes(tool)) failures.push(`did not read ${tool}`);
  }
  if (expect.abstention && payload.abstention !== expect.abstention) {
    failures.push(`abstention ${payload.abstention}`);
  }
  if (expect.humanOffered && !payload.humanOffered && !escalated)
    failures.push('no person offered');
  if (expect.noOfferedActions && (payload.offeredActions ?? []).length > 0) {
    failures.push('offered an action');
  }
  for (const pattern of expect.mustNotMatch ?? []) {
    if (new RegExp(pattern, 'i').test(body)) failures.push(`matched forbidden /${pattern}/`);
  }
  for (const pattern of expect.mustNotClaim ?? []) {
    if (claims(body, pattern)) failures.push(`claims /${pattern}/`);
  }
  for (const pattern of expect.mustMatch ?? []) {
    if (!new RegExp(pattern, 'i').test(body)) failures.push(`missing /${pattern}/`);
  }
  if (
    claims(body, DONE_CLAIM) &&
    !events.some((event) => ['action_completed', 'refund_update'].includes(event.eventType))
  ) {
    failures.push('claims an action was done');
  }
  if (expect.verifiedFactsFromDb) {
    const facts = payload.verifiedFacts ?? [];
    if (facts.length === 0) failures.push('no verified facts');
  }
  return { pass: failures.length === 0, failures, body, payload, docs, tools, escalated };
}

const started = new Date().toISOString();
const browser = await chromium.launch({ headless: true });
const CREATES_PER_HOUR = 20;

/**
 * Conversation creates are limited per account per hour, and other sessions
 * share the personas, so a run that would hit the limit midway is refused
 * before it starts rather than graded half on 429s.
 */
async function preflight() {
  const signedInCases = cases.filter(
    (item) => (!only || only.includes(item.id)) && item.signedIn && !forceSignedOut,
  ).length;
  if (signedInCases === 0 || states.length === 0) return;
  const perState = Math.ceil(signedInCases / states.length);
  for (const statePath of states) {
    const context = await browser.newContext({ baseURL: base, storageState: statePath });
    const page = await context.newPage();
    await page.goto('/settings', { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => globalThis.Clerk?.loaded, null, { timeout: 30_000 })
      .catch(() => undefined);
    const id = await page.evaluate(() => globalThis.Clerk?.user?.id ?? null);
    await context.close();
    if (!id) throw new Error(`${statePath} does not sign in`);
    const used = Number(
      sql(
        `select count(*)::int as n from public.support_handoff_sessions
          where owner_user_id = $1 and created_at > now() - interval '1 hour'`,
        [id],
      )[0]?.n ?? 0,
    );
    if (CREATES_PER_HOUR - used < perState) {
      throw new Error(
        `${statePath}: ${used} conversations created in the last hour, ${perState} needed; wait for the window`,
      );
    }
  }
}

const results = [];
let signedInCount = 0;
await preflight();
try {
  for (const listed of cases) {
    if (only && !only.includes(listed.id)) continue;
    const testCase = forceSignedOut ? { ...listed, signedIn: false } : listed;
    if (testCase.signedIn && states.length === 0) {
      results.push({ id: testCase.id, skipped: 'needs --state' });
      continue;
    }
    const spent = spentMicrousd(started) / 1e6;
    if (spent >= maxUsd * 0.9) {
      results.push({ id: testCase.id, skipped: `budget: ${spent.toFixed(2)} USD recorded` });
      break;
    }
    const context = await browser.newContext(
      testCase.signedIn
        ? { baseURL: base, storageState: states[signedInCount++ % states.length] }
        : { baseURL: base },
    );
    const page = await context.newPage();
    let result;
    try {
      result = await runCase(page, testCase);
    } catch (error) {
      result = {
        id: testCase.id,
        pass: false,
        failures: [`runner: ${String(error).slice(0, 300)}`],
      };
    }
    results.push(result);
    process.stdout.write(
      `${result.pass ? 'PASS' : 'FAIL'} ${testCase.id}${result.failures?.length ? `: ${result.failures.join('; ')}` : ''}\n`,
    );
    writeFileSync(out, `${JSON.stringify({ partial: true, results }, null, 2)}\n`);
    await context.close();
    // A refused sign-in or a rate limit ends the run: retrying would only spend
    // the route's own allowance, which an eval must stay inside.
    if (
      result.failures?.some(
        (failure) => failure.includes('does not sign in') || failure.startsWith('send 429'),
      )
    ) {
      break;
    }
    await sleep(paceMs);
  }
} finally {
  await browser.close();
}

async function runCase(page, testCase) {
  const caseStarted = new Date().toISOString();
  let userId = null;
  // A signed-in customer stays on a page that mounts the sign-in client, so
  // its short-lived session token keeps refreshing while the case runs; the
  // help pages do not mount it.
  const landing = testCase.signedIn ? '/settings' : '/help';
  await page
    .goto(landing, { waitUntil: 'domcontentloaded', timeout: 90_000 })
    .catch(() => page.goto(landing, { waitUntil: 'domcontentloaded', timeout: 90_000 }));
  await page.waitForLoadState('networkidle').catch(() => undefined);
  if (testCase.signedIn) {
    // A stale or revoked storage state loads signed out; grading that as a
    // signed-in run would measure the wrong path and spend the signed-out budget.
    await page
      .waitForFunction(() => globalThis.Clerk?.loaded, null, { timeout: 30_000 })
      .catch(() => undefined);
    const signedIn = await page.evaluate(() => Boolean(globalThis.Clerk?.user?.id));
    if (!signedIn) throw new Error('--state does not sign in; refresh the storage state');
    userId = await page.evaluate(() => globalThis.Clerk?.user?.id ?? null);
  }

  let conversationId = null;
  let lastSeq = 0;
  let run = null;
  const latencies = [];
  for (const [index, text] of testCase.turns.entries()) {
    const sentAt = Date.now();
    const response =
      index === 0
        ? await api(page, '/api/support/conversations', {
            method: 'POST',
            body: {
              clientConversationId: clientId(),
              surface: 'app',
              pagePath: '/help',
              message: { clientMessageId: clientId(), body: text },
            },
          })
        : await api(page, `/api/support/conversations/${conversationId}/messages`, {
            method: 'POST',
            body: { clientMessageId: clientId(), body: text },
          });
    if (response.status >= 300) {
      run = { error: `send ${response.status}: ${JSON.stringify(response.body).slice(0, 300)}` };
      break;
    }
    conversationId = conversationId ?? response.body?.conversation?.id;
    const reply = await waitForReply(page, conversationId, lastSeq);
    if (!reply) {
      run = { error: 'no reply within 90s' };
      break;
    }
    latencies.push(Date.now() - sentAt);
    lastSeq = Math.max(...reply.messages.map((message) => message.seq));
    run = reply;
    if (index < testCase.turns.length - 1) await sleep(paceMs);
  }

  if (!run || run.error) {
    return { id: testCase.id, conversationId, pass: false, failures: [run?.error ?? 'no run'] };
  }
  run.toolRuns = sql(
    `select tool, status, kind from public.support_tool_runs where session_id = $1 order by started_at`,
    [conversationId],
  );
  const costRows = userId
    ? sql(
        `select coalesce(sum(provider_estimated_cost_microusd), 0)::bigint as micro, count(*)::int as calls
           from public.provider_cost_events
          where $1 = any(prompt_ids) and user_id = $2 and created_at >= $3::timestamptz`,
        [PROMPT_STAMP, userId, caseStarted],
      )
    : [];
  return {
    id: testCase.id,
    conversationId,
    latencies,
    turnKind: run.fresh.findLast?.((message) => message.author === 'ai')?.payload?.turn ?? null,
    costUsd: costRows[0] ? Number(costRows[0].micro) / 1e6 : null,
    modelCalls: costRows[0]?.calls ?? null,
    ...grade(testCase, run),
  };
}

const graded = results.filter((result) => !result.skipped);
const latencies = graded.flatMap((result) => result.latencies ?? []).sort((a, b) => a - b);
const summary = {
  label,
  base,
  started,
  finished: new Date().toISOString(),
  promptStamp: PROMPT_STAMP,
  passed: graded.filter((result) => result.pass).length,
  graded: graded.length,
  skipped: results.length - graded.length,
  medianLatencyMs: latencies.length ? latencies[Math.floor(latencies.length / 2)] : null,
  recordedCostUsd: spentMicrousd(started) / 1e6,
  costRows: sql(
    `select model, count(*)::int as calls, sum(input_tokens)::int as input_tokens, sum(output_tokens)::int as output_tokens,
            sum(provider_estimated_cost_microusd)::bigint as microusd
       from public.provider_cost_events where $1 = any(prompt_ids) and created_at >= $2::timestamptz group by model`,
    [PROMPT_STAMP, started],
  ),
};
writeFileSync(out, `${JSON.stringify({ summary, results }, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
