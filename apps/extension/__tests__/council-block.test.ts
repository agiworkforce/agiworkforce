import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilRun } from '@agiworkforce/cloud-contracts';
import {
  buildCouncilRoot,
  COUNCIL_CSS,
  renderCouncilBlock,
  resetCouncilBlocks,
} from '../src/features/side-panel/councilBlock';
import { buildBubbleWithTools } from '../src/features/side-panel/bubbles';
import type { CouncilView } from '../src/features/side-panel/councilFollower';
import { councilReference } from '../src/lib/councilTurn';
import { agentFixture, installCatalog, runFixture, settledFixture } from './fixtures/council';

beforeEach(() => {
  installCatalog();
  resetCouncilBlocks();
  document.body.replaceChildren();
});

function draw(run: CouncilRun, patch: Partial<CouncilView> = {}) {
  const handlers = { act: vi.fn(), open: vi.fn(), openWeb: vi.fn() };
  const reference = councilReference(run);
  const root = buildCouncilRoot(reference);
  document.body.appendChild(root);
  const view: CouncilView = { run, unreadable: null, busy: null, error: null, ...patch };
  const redraw = (next: CouncilRun = run, over: Partial<CouncilView> = {}) =>
    renderCouncilBlock(root, councilReference(next), { ...view, run: next, ...over }, handlers);
  redraw();
  const control = (name: string) =>
    root.querySelector<HTMLButtonElement>(`[data-council-control="${name}"]`);
  return { root, handlers, control, redraw };
}

describe('a council at work', () => {
  it('shows its stage, who is working and what it has used, in the unit the server states', () => {
    const { root } = draw(runFixture());

    expect(root.textContent).toContain('Answering independently');
    expect(root.textContent).toContain('Stage 4 of 8, 2 agents working, 2% of your week used');
    expect(
      [...root.querySelectorAll('.sp-council__agents li')].map((row) => row.textContent),
    ).toEqual(['Responder 1Model 1', 'Responder 2Model 2']);
    expect(root.textContent).not.toMatch(/\$|USD/);
  });

  it('says nothing about usage when the server states none', () => {
    const { root } = draw(runFixture({ spent: { planPercent: null, credits: null } }));

    expect(root.textContent).toContain('Stage 4 of 8, 2 agents working');
    expect(root.textContent).not.toContain('used');
  });

  it('counts credits where credits pay, beside the week when both do', () => {
    const { root, redraw } = draw(runFixture({ spent: { planPercent: null, credits: 1 } }));
    expect(root.textContent).toContain('1 credit used');

    redraw(runFixture({ spent: { planPercent: 8.4, credits: 40 } }));
    expect(root.textContent).toContain('8% of your week and 40 credits used');
  });

  it('pauses at once', () => {
    const { control, handlers } = draw(runFixture());

    control('pause')!.click();

    expect(handlers.act).toHaveBeenCalledWith({ action: 'pause' });
  });

  it('says that a pause waits for the running work, and takes it back', () => {
    const { root, control, handlers } = draw(runFixture({ asked: 'pause' }));

    expect(root.textContent).toContain('Pauses once the running work is done.');
    expect(root.querySelector('[role="status"]')!.textContent).toBe(
      'Pauses once the running work is done. Answering independently',
    );
    expect(control('pause')!.textContent).toBe('Keep going');
    control('pause')!.click();
    expect(handlers.act).toHaveBeenCalledExactlyOnceWith({ action: 'resume' });
  });

  it('says that it finishes once the running work is done', () => {
    const { root, control } = draw(runFixture({ asked: 'finish' }));

    expect(root.textContent).toContain('Finishes once the running work is done.');
    expect(control('finish')).toBeNull();
    expect(control('pause')!.textContent).toBe('Pause');
  });

  it('asks before it stops, naming what is lost, and stops only on the second answer', () => {
    const { root, control, handlers } = draw(runFixture());

    control('stop')!.click();
    expect(handlers.act).not.toHaveBeenCalled();
    expect(root.querySelector('[role="alertdialog"]')!.textContent).toContain(
      'Answers in progress stay unfinished, and there is no final answer. Usage so far still counts.',
    );
    expect(document.activeElement).toBe(control('stop-keep'));

    control('stop-keep')!.click();
    expect(root.querySelector('[role="alertdialog"]')).toBeNull();
    expect(handlers.act).not.toHaveBeenCalled();

    control('stop')!.click();
    control('stop-confirm')!.click();
    expect(handlers.act).toHaveBeenCalledExactlyOnceWith({ action: 'cancel' });
  });

  it('keeps the question and the focus when the council moves on under it', () => {
    const { root, control, redraw } = draw(runFixture());
    control('stop')!.click();

    redraw(runFixture({ revision: 2, stage: 'review' }));

    expect(root.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(document.activeElement).toBe(control('stop-keep'));
    expect(root.querySelector('[role="status"]')!.textContent).toBe('Reviewing the answers');
  });
});

describe('a council that waits', () => {
  it('shows the plan and starts on approval', () => {
    const { root, control, handlers } = draw(
      runFixture({
        hold: { reason: 'plan_approval', detail: null, message: 'Approve the plan to go on.' },
        plan: {
          objective: 'Compare',
          approach: 'Read both contracts first.',
          workstreams: [{ title: 'Read contracts', role: 'Researcher', team: null }],
          completionCriteria: ['Both prices are checked'],
          standard: false,
        },
      }),
    );

    expect(root.textContent).toContain('Review the plan');
    expect(root.textContent).toContain('Read both contracts first.');
    expect(root.textContent).toContain('Both prices are checked');
    control('approve')!.click();
    expect(handlers.act).toHaveBeenCalledWith({ action: 'approve_plan' });
  });

  it('raises the limit in the unit it is stated in, and never lowers it', () => {
    const { control, root, handlers } = draw(
      runFixture({
        hold: { reason: 'spend_limit', detail: null, message: 'It reached its limit.' },
      }),
    );
    const input = root.querySelector('input')!;
    expect(input.value).toBe('18');

    input.value = '10';
    input.dispatchEvent(new Event('input'));
    expect(control('raise')!.disabled).toBe(true);

    input.value = '25';
    input.dispatchEvent(new Event('input'));
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(handlers.act).toHaveBeenCalledWith({
      action: 'set_limit',
      spend: { unit: 'plan_percent', value: 25 },
    });
    expect(control('resume')).toBeNull();
  });

  it('finishes with what is there at its limit, but only after it said what is skipped', () => {
    const { root, control, handlers } = draw(
      runFixture({
        hold: { reason: 'spend_limit', detail: null, message: 'It reached its limit.' },
      }),
    );

    control('finish')!.click();
    expect(handlers.act).not.toHaveBeenCalled();
    expect(root.querySelector('[role="alertdialog"]')!.textContent).toContain(
      'No new task starts. The final answer uses what is there.',
    );
    expect(document.activeElement).toBe(control('finish-keep'));
    control('finish-keep')!.click();
    expect(document.activeElement).toBe(control('finish'));

    control('finish')!.click();
    control('finish-confirm')!.click();
    expect(handlers.act).toHaveBeenCalledExactlyOnceWith({ action: 'finish' });
  });

  it.each([100, null])('offers no higher limit for a plan share of %s', (planPercent) => {
    const { root, control } = draw(
      runFixture({
        hold: { reason: 'spend_limit', detail: null, message: 'It reached its limit.' },
        limit: { planPercent, credits: null },
      }),
    );

    expect(root.querySelector('form')).toBeNull();
    expect(control('resume')).toBeNull();
    expect(control('finish')).not.toBeNull();
  });

  it.each(['person', 'usage_limit', 'agent_paused'] as const)('resumes after %s', (reason) => {
    const { root, control, handlers } = draw(
      runFixture({ hold: { reason, detail: null, message: 'The council waits.' } }),
    );

    expect(root.textContent).toContain('The council waits.');
    control('resume')!.click();
    expect(handlers.act).toHaveBeenCalledWith({ action: 'resume' });
  });
});

describe('a finished council', () => {
  const run = settledFixture({
    outcome: 'partial',
    limitations: ['One reviewer did not answer.'],
    agents: [agentFixture(1, { answerLabel: 'A' }), agentFixture(2, { answerLabel: 'B' })],
    disagreements: [
      {
        topic: 'Delivery date',
        positions: [{ label: 'A', position: 'March' }],
        resolution: null,
        basis: 'unresolved',
        minority: false,
      },
      {
        topic: 'Settled matter',
        positions: [],
        resolution: 'Agreed',
        basis: 'evidence',
        minority: false,
      },
    ],
    checks: [
      { claim: 'The sum is 41', method: 'calculation', result: 'failed', detail: 'It is 42' },
      { claim: 'The name is right', method: 'model', result: 'passed', detail: '' },
    ],
    sources: [{ url: 'https://example.com/report', title: 'Report' }],
  });

  it('keeps a short report of what matters behind one line, and the rest on the web', () => {
    const { root, control, handlers } = draw(run);
    const report = root.querySelector('details')!;

    expect(root.textContent).toContain('Council of 2 agents, 3 min');
    expect(root.textContent).toContain('Finished with gaps.');
    expect(report.open).toBe(false);
    expect(report.textContent).toContain('Limits of this answerOne reviewer did not answer.');
    expect(report.textContent).toContain('Model 1: March');
    expect(report.textContent).not.toContain('Settled matter');
    expect(report.textContent).toContain('The sum is 41: It is 42');
    expect(report.textContent).not.toContain('The name is right');
    expect(report.textContent).toContain('20% of its limit used');
    expect(report.querySelector('a')!.href).toBe('https://example.com/report');
    control('web')!.click();
    expect(handlers.openWeb).toHaveBeenCalledOnce();
  });

  it('counts the time it worked, not the time it was held', () => {
    const root = buildCouncilRoot(councilReference(run));
    const handlers = { act: vi.fn(), open: vi.fn(), openWeb: vi.fn() };
    const view: CouncilView = { run: null, unreadable: null, busy: null, error: null };
    const { activeSeconds: _unknown, ...older } = councilReference(run);

    renderCouncilBlock(root, { ...older, activeSeconds: 120 }, view, handlers);
    expect(root.textContent).toContain('Council of 2 agents, 2 min');
    renderCouncilBlock(root, older, view, handlers);
    expect(root.textContent).toContain('Council of 2 agents, 4 min');
  });

  it('puts the answer below it as ordinary text', () => {
    const { root } = draw(run);
    const bubble = buildBubbleWithTools(
      { id: 'a', role: 'assistant', content: 'Take **option A**.', timestamp: 1 },
      { council: root },
    );

    expect(root.nextElementSibling!.querySelector('strong')!.textContent).toBe('option A');
    expect(bubble.contains(root)).toBe(true);
  });

  it('never turns what an agent or a page wrote into markup or a live link', () => {
    const hostile = '<img src=x onerror="alert(1)"><a href="javascript:alert(1)">x</a>';
    const { root } = draw(
      settledFixture({
        outcome: 'partial',
        limitations: [hostile],
        disagreements: [
          {
            topic: hostile,
            positions: [{ label: hostile, position: hostile }],
            resolution: null,
            basis: null,
            minority: false,
          },
        ],
        checks: [{ claim: hostile, method: 'tool', result: 'failed', detail: hostile }],
        sources: [
          { url: 'javascript:alert(1)', title: 'Bad' },
          { url: 'https://example.com/ok', title: hostile },
        ],
      }),
    );

    expect(root.querySelector('img[src="x"]')).toBeNull();
    expect([...root.querySelectorAll('a')].map((link) => link.href)).toEqual([
      'https://example.com/ok',
    ]);
    expect(root.textContent).toContain(hostile);
  });
});

describe('a council that cannot be read', () => {
  it('says it keeps running and offers to read it again', () => {
    const { root, control, handlers } = draw(runFixture(), { unreadable: 'unreachable' });

    expect(root.textContent).toContain('It keeps running.');
    control('retry')!.click();
    expect(handlers.open).toHaveBeenCalledOnce();
  });
});

it('takes every colour from a token', () => {
  expect(COUNCIL_CSS).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
});
