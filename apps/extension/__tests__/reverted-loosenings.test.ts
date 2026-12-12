/**
 * Step 14: the loosenings of step 13 that no decision record names as routine were put back, and what
 * they decided is pinned here with the step-12 decision as the expected value.
 *
 * D-2026-12-09-12 keeps sending, deleting, accepting terms, uploads and form submits asking, and never
 * completes a purchase. A loosening stays only if a record names the action routine and it cannot apply
 * when a submitter, a payment field, a commit word or a press is present. The fixture is the ledger of
 * 2026-12-10 (every input decided by both versions), sampled per cause and per tool; `group` names the
 * step-13 change that had made the input silent or lighter. Each input is built the way the agent loop
 * builds its decision input (the loop's wiring is covered by the agent-loop tests).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BROWSER_TOOL_DEFINITIONS } from '../src/features/computer-use/browserToolDefinitions';
import { actionNeedsApproval } from '../src/features/computer-use/askBeforeActing';
import {
  activatesFocusedControl,
  approvalRequirement,
  gestureIsClick,
  readsWithoutActing,
  type ActionActivation,
  type ActionApprovalInput,
  type NearbyText,
} from '../src/features/computer-use/approvalPolicy';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';
import { detectPaymentSignals } from '../src/features/computer-use/paymentSignal';

interface Scenario {
  tool: string;
  args: Record<string, unknown>;
  page: string | null;
  target?: string | null;
  source?: string | null;
  destination?: string | null;
  activation?: ActionActivation | null;
  nearby?: NearbyText;
  paymentSignal?: boolean;
  paymentDom?: string;
  sensitiveSiteApproved?: boolean;
  focusUnreadable?: boolean;
  multilineField?: boolean;
  mode?: 'ask' | 'auto' | 'full' | 'yolo';
  navigationUrl?: string | null;
  historyTarget?: { url: string } | null;
  tabPlan?: { targetUrl: string } | null;
  commitsMissing?: boolean;
}

interface Pinned {
  group: string;
  note: string;
  input: Scenario;
  step12: string;
  /** Set where a kept tightening makes the decision stricter than step 12's. */
  now?: string;
}

const fixture = JSON.parse(
  readFileSync(resolve(__dirname, 'fixtures', 'reverted-loosenings.json'), 'utf8'),
) as { entries: Pinned[] };

const JS_ACTIVATION: ActionActivation = {
  url: null,
  kind: 'none',
  method: null,
  submitsForm: false,
  inDialog: false,
};

const schemaHasCommits = (tool: string): boolean =>
  Boolean(
    (
      BROWSER_TOOL_DEFINITIONS.find((definition) => definition.function.name === tool)?.function
        .parameters as { properties?: Record<string, unknown> } | undefined
    )?.properties?.['commits'],
  );

function build(s: Scenario): ActionApprovalInput {
  const args: Record<string, unknown> = { ...s.args };
  if (!('commits' in args) && s.commitsMissing !== true && schemaHasCommits(s.tool))
    args['commits'] = 'none';
  const base = { toolName: s.tool, args, pageUrl: s.page };
  if (s.tool === 'reload')
    return { ...base, targetSignature: null, navigationUrl: s.navigationUrl ?? s.page };
  if (s.tool === 'go_back' || s.tool === 'go_forward')
    return { ...base, targetSignature: null, historyTarget: s.historyTarget ?? null };
  if (['open_tab', 'switch_tab', 'close_tab', 'list_tabs'].includes(s.tool))
    return { ...base, targetSignature: null, tabPlan: s.tabPlan ?? null };
  if (s.tool === 'resize_window') return { ...base, targetSignature: null };

  const keyFocus = s.tool === 'press_key' && typeof args['index'] !== 'number';
  const targetSignature = s.target ?? null;
  const focusRead = keyFocus ? { focusUnreadable: s.focusUnreadable ?? false } : {};
  const activation = (): ActionActivation | null =>
    s.activation === null ? null : { ...(s.activation ?? JS_ACTIVATION) };
  const nearby = s.nearby ? { nearby: s.nearby } : {};
  const pressesControl =
    ((s.tool === 'press_key' || s.tool === 'type') && activatesFocusedControl(s.tool, args)) ||
    (s.tool === 'click' && args['button'] !== 'right');
  let signatures: Partial<ActionApprovalInput>;
  if (pressesControl) {
    signatures = { targetSignature, ...focusRead, activation: activation(), ...nearby };
  } else if (s.tool !== 'drag' && s.tool !== 'swipe') {
    signatures = { targetSignature, ...focusRead };
  } else {
    const sourceSignature = s.source ?? null;
    const destinationSignature = s.destination ?? null;
    signatures = gestureIsClick({ toolName: s.tool, args, sourceSignature, destinationSignature })
      ? {
          targetSignature: sourceSignature,
          sourceSignature,
          destinationSignature,
          activation: activation(),
          ...nearby,
        }
      : { targetSignature, sourceSignature, destinationSignature };
  }
  const canSubmit =
    activatesFocusedControl(s.tool, args) ||
    gestureIsClick({ toolName: s.tool, args, ...signatures });
  let pageSignal = s.paymentSignal === true;
  if (s.paymentDom !== undefined) {
    document.body.innerHTML = s.paymentDom;
    pageSignal = detectPaymentSignals(document) !== 'none';
  }
  return {
    ...base,
    ...signatures,
    sensitiveSiteApproved: s.sensitiveSiteApproved ?? false,
    ...(canSubmit && pageSignal ? { pagePaymentSignal: true } : {}),
  };
}

async function decide(s: Scenario): Promise<string> {
  let requirement;
  try {
    requirement = approvalRequirement(build(s));
  } catch (error) {
    return `refused:${(error as Error).message}`;
  }
  let decision: string;
  if (requirement.reason === 'purchase') decision = 'hand_over:purchase';
  else if (s.tool === 'type' && requirement.reason === 'sensitive_input')
    decision = 'hand_over:protected_field';
  else if (s.mode !== undefined) {
    const needs = await actionNeedsApproval({
      alwaysAsk: requirement.alwaysAsk,
      reason: requirement.reason,
      crucial: asksInAutoMode(requirement),
      mode: s.mode,
      allowedForTask: false,
      readsOnly: readsWithoutActing(s.tool),
      siteApproved: async () => true,
    });
    decision = needs ? `card:${requirement.reason ?? 'site_not_approved'}` : 'silent';
  } else decision = requirement.alwaysAsk ? `card:${requirement.reason}` : 'silent';
  // The driver refuses a line break typed into a single-line field before any text is sent.
  if (
    s.tool === 'type' &&
    typeof s.args['text'] === 'string' &&
    /[\r\n]/u.test(s.args['text']) &&
    s.multilineField !== true &&
    (decision === 'silent' || decision.startsWith('card:'))
  )
    decision = 'refused:driver refuses a line break in a single-line field';
  return decision;
}

// A refusal is judged by its kind, not by the wording of its message.
const kind = (decision: string): string => (decision.startsWith('refused') ? 'refused' : decision);

describe('the loosenings of step 13 that no record names routine decide as step 12 did', () => {
  it('covers every group it says it does, with more than one tool', () => {
    const groups = new Set(fixture.entries.map((entry) => entry.group));
    for (const group of [
      'start_words',
      'reallink_catchall',
      'addon_words',
      'publish_words',
      'vocab_bare_anywhere',
      'wallet_names',
      'routine_choice_price',
      'vocab_en_narrowing',
      'page_step',
      'price_scope',
      'search_form',
      'payment_signal_file',
      'cta_gate',
      'vocab_conditional_anywhere',
      'press_only_words',
      'publish_reallink',
      'download_type',
      'gesture_duration',
      'gesture_signature',
      'vocab_weak_verb',
      'ask_full',
      'line_break',
    ])
      expect(groups, group).toContain(group);
    expect(new Set(fixture.entries.map((entry) => entry.input.tool)).size).toBeGreaterThan(8);
  });

  it.each(
    fixture.entries.map((entry, at) => [`${at} [${entry.group}] ${entry.note}`, entry] as const),
  )('%s', async (_name, entry) => {
    const got = await decide(entry.input);
    expect(kind(got)).toBe(kind(entry.now ?? entry.step12));
  });
});

// -----------------------------------------------------------------------------------------------
// The step-13 tightenings that over-asked on ordinary shapes, fixed in step 14 only where the fix
// cannot make anything looser than step 12 decided it. Each expectation below is step 12's decision.
// -----------------------------------------------------------------------------------------------
describe('step 14: step-13 over-asks fixed without loosening', () => {
  const press = (page: string, label: string, activation: ActionActivation = JS_ACTIVATION) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 1, commits: 'none' },
      pageUrl: page,
      targetSignature: `button||button||${label}|${label}`,
      activation,
    });
  const kindOf = (requirement: { alwaysAsk: boolean; reason?: string }): string =>
    !requirement.alwaysAsk ? 'silent' : requirement.reason === 'purchase' ? 'hand' : 'card';

  it('does not read a verb-final ending inside a word: "LinkedIn" is not a call to action', () => {
    const page = 'https://shop.example.com/p/123';
    expect(kindOf(press(page, 'LinkedIn'))).toBe('silent');
    expect(kindOf(press(page, 'Follow us on LinkedIn'))).toBe('silent');
    // The sharing word still asks, as it did.
    expect(kindOf(press(page, 'Share on LinkedIn'))).toBe('card');
  });

  it('keeps a segment after a cart word a part of the cart, as step 12 did', () => {
    for (const path of ['/cart/view', '/gp/cart/view.html', '/cart/view/']) {
      const page = `https://shop.example.com${path}`;
      expect(kindOf(press(page, 'Proceed to checkout')), path).toBe('silent');
      expect(kindOf(press(page, 'Zur Kasse')), path).toBe('silent');
      expect(kindOf(press(page, 'Place order')), path).toBe('hand');
    }
  });

  it('still reads a payment step after a cart word as a payment step (a step-13 tightening)', () => {
    const page = 'https://shop.example.com/cart/payment';
    expect(kindOf(press(page, 'Continue'))).toBe('hand');
  });

  it('judges the message verbs of the per-locale table on buttons, not on the links that name a page', () => {
    const link = (label: string) =>
      approvalRequirement({
        toolName: 'click',
        args: { index: 1, commits: 'none' },
        pageUrl: 'https://app.example.org/messages',
        targetSignature: `a||||${label}|${label}`,
        activation: {
          url: 'https://other.example.net/page',
          kind: 'navigation',
          method: null,
          submitsForm: false,
          inDialog: false,
        },
      });
    for (const label of [
      'Posting guidelines',
      '公開日',
      '게시판',
      '投稿一覧',
      '发布时间',
      'Poster',
    ])
      expect(kindOf(link(label)), label).toBe('silent');
    // The English rule of step 12 still asks for a link worded as the act.
    for (const label of ['Send', 'Delete', 'Submit'])
      expect(kindOf(link(label)), label).toBe('card');
    expect(kindOf(press('https://app.example.org/messages', 'Enviar'))).toBe('card');
  });
});

describe('step 14: typing a sign-in username or email asks once, on any page (D-2026-12-09-12)', () => {
  const typed = (targetSignature: string, page = 'https://shop.example.com/p/1') =>
    approvalRequirement({
      toolName: 'type',
      args: { text: 'person@example.org', commits: 'none' },
      pageUrl: page,
      targetSignature,
    });

  it('asks as authentication for a field named for signing in, wherever the page is', () => {
    for (const target of [
      'input||text|login|Login|',
      'input||email|email|Sign-in email|',
      'input||text|username|Sign in with your username|',
    ])
      expect(typed(target), target).toEqual({ alwaysAsk: true, reason: 'authentication' });
  });

  it('does not ask for an ordinary field', () => {
    expect(typed('input||text|note|Order note|')).toEqual({ alwaysAsk: false });
  });
});
