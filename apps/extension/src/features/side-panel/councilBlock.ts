import { councilStageCount } from '@agiworkforce/client-runtime';
import {
  councilReferenceFrom,
  isOpenCouncil,
  type CouncilAction,
  type CouncilMessageReference,
  type CouncilOutcome,
  type CouncilPlan,
  type CouncilRun,
  type CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import {
  Ban,
  ChevronRight,
  CircleAlert,
  CircleX,
  Hourglass,
  Loader2,
  Scale,
  renderIcon,
} from '../../assets/icons';
import { t, tPlural } from '../../i18n';
import { mergeMessageSources } from './chat-state';
import {
  councilAmountText,
  councilAskedText,
  councilDuration,
  councilOutcomeText,
  councilPercent,
  councilStageText,
} from './councilCopy';
import type { CouncilView } from './councilFollower';
import { el } from './dom';

const SHOWN_AGENTS = 4;
const RAISE_FACTOR = 1.5;
const MAX_PLAN_PERCENT = 100;

export interface CouncilBlockHandlers {
  act: (action: CouncilAction) => void;
  /** Reads the council: its report was opened, or its last reading failed. */
  open: () => void;
  openWeb: () => void;
}

/** What the person was doing in the block, kept while the council's state is redrawn under it. */
interface BlockState {
  confirming: EndingStep | null;
  reportOpen: boolean;
  limitText: string | null;
}

const states = new Map<string, BlockState>();

function stateOf(runId: string): BlockState {
  let state = states.get(runId);
  if (!state) {
    state = { confirming: null, reportOpen: false, limitText: null };
    states.set(runId, state);
  }
  return state;
}

export function resetCouncilBlocks(): void {
  states.clear();
}

interface BlockContext {
  reference: CouncilMessageReference;
  view: CouncilView;
  handlers: CouncilBlockHandlers;
  state: BlockState;
  redraw: (focus?: string) => void;
}

function control(
  name: string,
  label: string,
  run: () => void,
  options: { primary?: boolean; danger?: boolean; disabled?: boolean } = {},
): HTMLButtonElement {
  const button = el(
    'button',
    {
      type: 'button',
      class: `sp-council__button${options.primary ? ' is-primary' : ''}${options.danger ? ' is-danger' : ''}`,
      'data-council-control': name,
    },
    label,
  );
  button.disabled = options.disabled === true;
  button.addEventListener('click', run);
  return button;
}

function webButton({ handlers }: BlockContext, label: string): HTMLButtonElement {
  return control('web', label, handlers.openWeb);
}

function line(icon: string, ...parts: string[]): HTMLElement {
  const [lead = '', ...rest] = parts;
  return el(
    'div',
    { class: 'sp-council__line' },
    renderIcon(icon, 14),
    el(
      'div',
      { class: 'sp-council__copy' },
      el('span', { class: 'sp-council__lead' }, lead),
      ...rest.map((part) => el('span', { class: 'sp-council__detail' }, part)),
    ),
  );
}

/** The steps that end a council before its time. Each asks first and names what it costs. */
const ENDING = {
  finish: () => ({
    action: 'finish' as const,
    label: t('spCouncilFinish'),
    busy: t('spCouncilFinishing'),
    title: t('spCouncilFinishTitle'),
    detail: t('spCouncilFinishDetail'),
    confirm: t('spCouncilFinish'),
  }),
  stop: () => ({
    action: 'cancel' as const,
    label: t('spCouncilStop'),
    busy: t('spCouncilStopping'),
    title: t('spCouncilStopTitle'),
    detail: t('spCouncilStopDetail'),
    confirm: t('spCouncilStopConfirm'),
  }),
};
type EndingStep = keyof typeof ENDING;

function endingButton({ view, state, redraw }: BlockContext, step: EndingStep): HTMLButtonElement {
  const { action, label, busy } = ENDING[step]();
  return control(
    step,
    view.busy === action ? busy : label,
    () => {
      state.confirming = step;
      redraw(`${step}-keep`);
    },
    { danger: step === 'stop', disabled: view.busy !== null },
  );
}

function endingQuestion({ state, handlers, redraw }: BlockContext, step: EndingStep): HTMLElement {
  const { action, title, detail, confirm } = ENDING[step]();
  return el(
    'div',
    { class: 'sp-council__confirm', role: 'alertdialog', 'aria-label': title },
    el('strong', {}, title),
    el('p', {}, detail),
    el(
      'div',
      { class: 'sp-council__actions' },
      control(`${step}-keep`, t('spCouncilStopCancel'), () => {
        state.confirming = null;
        redraw(step);
      }),
      control(
        `${step}-confirm`,
        confirm,
        () => {
          state.confirming = null;
          handlers.act({ action });
        },
        { danger: step === 'stop' },
      ),
    ),
  );
}

function actionRow(
  context: BlockContext,
  lead: readonly HTMLElement[],
  steps: readonly EndingStep[] = ['stop'],
): HTMLElement[] {
  const asking = steps.find((step) => step === context.state.confirming);
  const row = el(
    'div',
    { class: 'sp-council__actions' },
    ...lead,
    ...steps.filter((step) => step !== asking).map((step) => endingButton(context, step)),
    webButton(context, t('spCouncilOpenWeb')),
  );
  return asking ? [row, endingQuestion(context, asking)] : [row];
}

function liveBlock(context: BlockContext, run: CouncilRun): HTMLElement[] {
  const { view, handlers } = context;
  const { step, steps } = councilStageCount(run);
  const working = run.agents.filter((agent) => agent.status === 'working');
  const used = councilAmountText(run.spent);
  const asked = councilAskedText(run);
  const pausing = run.asked === 'pause';
  const nodes = [
    line(
      Loader2,
      councilStageText(run.stage),
      [
        t('spCouncilStep', [String(step), String(steps)]),
        ...(working.length > 0 ? [tPlural('spCouncilWorking', working.length)] : []),
        ...(used ? [t('spCouncilUsed', [used])] : []),
      ].join(', '),
      ...(asked ? [asked] : []),
    ),
  ];
  if (working.length > 0) {
    const list = el('ul', { class: 'sp-council__agents', 'aria-label': t('spCouncilAgents') });
    for (const agent of working.slice(0, SHOWN_AGENTS))
      list.appendChild(
        el(
          'li',
          {},
          el('span', {}, agent.name || agent.roleLabel),
          el('span', { class: 'sp-council__detail' }, agent.modelName),
        ),
      );
    if (working.length > SHOWN_AGENTS)
      list.appendChild(
        el('li', {}, t('spCouncilMoreAgents', [String(working.length - SHOWN_AGENTS)])),
      );
    nodes.push(list);
  }
  nodes.push(
    ...actionRow(context, [
      control(
        'pause',
        pausing
          ? t('spCouncilKeepWorking')
          : view.busy === 'pause'
            ? t('spCouncilPausing')
            : t('spCouncilPause'),
        () => handlers.act({ action: pausing ? 'resume' : 'pause' }),
        { disabled: view.busy !== null },
      ),
    ]),
  );
  return nodes;
}

function planOutline(plan: CouncilPlan): HTMLElement {
  const outline = el('div', { class: 'sp-council__plan' }, el('p', { dir: 'auto' }, plan.approach));
  const list = (entries: readonly string[]) =>
    el('ul', {}, ...entries.map((entry) => el('li', { dir: 'auto' }, entry)));
  if (plan.workstreams.length > 0)
    outline.appendChild(
      list(
        plan.workstreams.map(({ title, role, team }) =>
          t('spCouncilPosition', [title, [role, team].filter(Boolean).join(', ')]),
        ),
      ),
    );
  if (plan.completionCriteria.length > 0)
    outline.append(
      el('p', { class: 'sp-council__detail' }, t('spCouncilPlanCriteria')),
      list(plan.completionCriteria),
    );
  return outline;
}

function currentLimit(run: CouncilRun): CouncilSpendLimit | null {
  if (run.limit.credits !== null) return { unit: 'credits', value: run.limit.credits };
  if (run.limit.planPercent !== null) return { unit: 'plan_percent', value: run.limit.planPercent };
  return null;
}

/** Null when no limit is stated, or when it is as high as it can be. */
function raiseLimit(
  { reference, view, state, handlers }: BlockContext,
  run: CouncilRun,
): HTMLElement | null {
  const limit = currentLimit(run);
  const maximum = limit?.unit === 'plan_percent' ? MAX_PLAN_PERCENT : Number.MAX_SAFE_INTEGER;
  if (!limit || limit.value >= maximum) return null;
  const input = el('input', {
    id: `sp-council-limit-${reference.runId}`,
    type: 'number',
    inputmode: 'numeric',
    min: String(Math.floor(limit.value) + 1),
    max: String(maximum),
    'data-council-control': 'limit',
  });
  input.value =
    state.limitText ?? String(Math.min(maximum, Math.ceil(limit.value * RAISE_FACTOR) || 1));
  const submit = control(
    'raise',
    view.busy === 'set_limit' ? t('spCouncilRaising') : t('spCouncilRaise'),
    () => undefined,
    { primary: true },
  );
  submit.type = 'submit';
  const value = () => Number(input.value);
  const check = () => {
    submit.disabled =
      view.busy !== null || !(value() > limit.value && value() <= maximum) || input.value === '';
  };
  check();
  input.addEventListener('input', () => {
    state.limitText = input.value;
    check();
  });
  const form = el(
    'form',
    { class: 'sp-council__limit' },
    el(
      'label',
      { for: input.id },
      limit.unit === 'credits' ? t('spCouncilLimitCredits') : t('spCouncilLimitPercent'),
    ),
    input,
    submit,
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    state.limitText = null;
    handlers.act({ action: 'set_limit', spend: { unit: limit.unit, value: value() } });
  });
  return form;
}

function heldBlock(
  context: BlockContext,
  run: CouncilRun,
  hold: NonNullable<CouncilRun['hold']>,
): HTMLElement[] {
  const { view, handlers } = context;
  const plan = hold.reason === 'plan_approval' ? run.plan : null;
  const nodes: HTMLElement[] = [
    line(Hourglass, plan ? t('spCouncilHeldPlan') : t('spCouncilHeld'), hold.message),
  ];
  if (plan) nodes.push(planOutline(plan));
  if (hold.reason === 'spend_limit') {
    const raise = raiseLimit(context, run);
    nodes.push(...(raise ? [raise] : []), ...actionRow(context, [], ['finish', 'stop']));
    return nodes;
  }
  const approving = hold.reason === 'plan_approval';
  nodes.push(
    ...actionRow(context, [
      approving
        ? control(
            'approve',
            view.busy === 'approve_plan' ? t('spCouncilApproving') : t('spCouncilApprove'),
            () => handlers.act({ action: 'approve_plan' }),
            { primary: true, disabled: view.busy !== null },
          )
        : control(
            'resume',
            view.busy === 'resume' ? t('spCouncilResuming') : t('spCouncilResume'),
            () => handlers.act({ action: 'resume' }),
            { primary: true, disabled: view.busy !== null },
          ),
    ]),
  );
  return nodes;
}

function section(title: string, ...entries: (Node | string)[]): HTMLElement {
  return el(
    'section',
    {},
    el('h3', {}, title),
    el('ul', {}, ...entries.map((entry) => el('li', { dir: 'auto' }, entry))),
  );
}

function reportSections(run: CouncilRun): HTMLElement[] {
  const sections: HTMLElement[] = [];
  if (run.outcome)
    sections.push(section(t('spCouncilReportOutcome'), councilOutcomeText(run.outcome)));
  if (run.limitations.length > 0)
    sections.push(section(t('spCouncilReportLimits'), ...run.limitations));
  const open = run.disagreements.filter(
    ({ basis, resolution }) => basis === 'unresolved' || (basis === null && resolution === null),
  );
  if (open.length > 0)
    sections.push(
      section(
        t('spCouncilReportOpen'),
        ...open.map(({ topic, positions }) =>
          el(
            'div',
            {},
            el('strong', {}, topic),
            ...positions.map(({ label, position }) => {
              const author = run.agents.find((agent) => agent.answerLabel === label);
              return el(
                'p',
                {},
                t('spCouncilPosition', [author ? author.modelName : label, position]),
              );
            }),
          ),
        ),
      ),
    );
  const failed = run.checks.filter(({ result }) => result === 'failed');
  if (failed.length > 0)
    sections.push(
      section(
        t('spCouncilReportFailedChecks'),
        ...failed.map(({ claim, detail }) =>
          detail ? t('spCouncilPosition', [claim, detail]) : claim,
        ),
      ),
    );
  const sources = mergeMessageSources(undefined, run.sources);
  if (sources.length > 0)
    sections.push(
      section(
        t('spCouncilReportSources'),
        ...sources.map(({ url, title }) =>
          el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, title || url),
        ),
      ),
    );
  const used = councilAmountText(run.spent);
  sections.push(
    section(
      t('spCouncilReportUsage'),
      ...(used ? [t('spCouncilUsed', [used])] : []),
      t('spCouncilReportOfLimit', [councilPercent(run.limitUsedPercent)]),
    ),
  );
  return sections;
}

function unreadableLine({ view, handlers }: BlockContext): HTMLElement[] {
  if (view.unreadable === 'gone') return [line(CircleAlert, t('spCouncilGone'))];
  return [
    line(CircleAlert, t('spCouncilUnreachable')),
    el(
      'div',
      { class: 'sp-council__actions' },
      control('retry', t('spCouncilRetry'), handlers.open),
    ),
  ];
}

function settledBlock(context: BlockContext): HTMLElement[] {
  const { reference, view, state, handlers } = context;
  const { run } = view;
  const status = run?.outcome ?? reference.status;
  const seconds =
    run?.activeSeconds ??
    reference.activeSeconds ??
    (reference.endedAt
      ? (Date.parse(reference.endedAt) - Date.parse(reference.startedAt)) / 1_000
      : null);
  const size = tPlural('spCouncilSize', reference.agents);
  const summary =
    seconds === null ? size : t('spCouncilSizeAndTime', [size, councilDuration(seconds)]);
  const icon = status === 'failed' ? CircleX : status === 'cancelled' ? Ban : Scale;
  const outcome =
    status === 'partial' || status === 'failed' || status === 'cancelled'
      ? councilOutcomeText(status)
      : null;
  const report = el('details', { class: 'sp-council__report' });
  report.open = state.reportOpen;
  report.appendChild(
    el(
      'summary',
      { 'data-council-control': 'report' },
      renderIcon(ChevronRight, 12),
      t('spCouncilReport'),
    ),
  );
  report.addEventListener('toggle', () => {
    if (state.reportOpen === report.open) return;
    state.reportOpen = report.open;
    if (report.open && !run) handlers.open();
  });
  if (run) report.append(...reportSections(run));
  else if (view.unreadable) report.append(...unreadableLine(context));
  else report.appendChild(line(Loader2, t('spCouncilOpening')));
  report.appendChild(webButton(context, t('spCouncilReportWeb')));
  return [line(icon, summary, ...(outcome ? [outcome] : [])), report];
}

function isOpen({ reference, view }: BlockContext): boolean {
  if (view.run) return view.run.outcome === null;
  return isOpenCouncil(reference);
}

function blockNodes(context: BlockContext): HTMLElement[] {
  const { view } = context;
  if (!isOpen(context)) return settledBlock(context);
  if (view.unreadable) return unreadableLine(context);
  if (!view.run) return [line(Loader2, t('spCouncilOpening'))];
  return view.run.hold ? heldBlock(context, view.run, view.run.hold) : liveBlock(context, view.run);
}

/** What a screen reader is told as the council moves on. */
function announcement(context: BlockContext): string {
  const { reference, view } = context;
  const { run } = view;
  if (!isOpen(context)) {
    const ended = run ? councilReferenceFrom(run) : reference;
    return isOpenCouncil(ended) ? '' : councilOutcomeText(ended.status as CouncilOutcome);
  }
  if (view.unreadable || !run) return '';
  if (run.hold) return run.hold.message;
  return [councilAskedText(run), councilStageText(run.stage)].filter(Boolean).join(' ');
}

/**
 * Draws a council into its place above the answer, over what was drawn before.
 * Everything an agent wrote is set as text, never as markup.
 */
export function renderCouncilBlock(
  root: HTMLElement,
  reference: CouncilMessageReference,
  view: CouncilView,
  handlers: CouncilBlockHandlers,
): void {
  const state = stateOf(reference.runId);
  const redraw = (focus?: string): void => {
    const held =
      focus ??
      (root.contains(document.activeElement)
        ? document.activeElement?.getAttribute('data-council-control')
        : null);
    const context: BlockContext = { reference, view, handlers, state, redraw };
    let status = root.querySelector<HTMLElement>(':scope > [role="status"]');
    if (!status) {
      status = el('p', { class: 'sp-visually-hidden', role: 'status' });
      root.prepend(status);
    }
    const said = announcement(context);
    if (status.textContent !== said) status.textContent = said;
    for (const node of [...root.children]) if (node !== status) node.remove();
    root.append(...blockNodes(context));
    if (view.error)
      root.appendChild(el('p', { class: 'sp-council__error', role: 'alert' }, view.error));
    if (!held) return;
    const at = (name: string) =>
      root.querySelector<HTMLElement>(`[data-council-control="${name}"]:not(:disabled)`);
    (at(held) ?? at('web'))?.focus();
    if (state.confirming)
      root.querySelector('[role="alertdialog"]')?.scrollIntoView?.({ block: 'nearest' });
  };
  redraw();
}

export function buildCouncilRoot(reference: CouncilMessageReference): HTMLElement {
  return el('div', { class: 'sp-council', 'data-council': reference.runId });
}

export function buildCouncilStarting(): HTMLElement {
  return el('div', { class: 'sp-council', role: 'status' }, line(Loader2, t('spCouncilStarting')));
}

export const COUNCIL_CSS = `
  .sp-council { display: flex; flex-direction: column; gap: 8px; margin-bottom: 8px; color: var(--agi-ext-text-muted); font-size: var(--type-caption-size); line-height: var(--type-caption-height); }
  .sp-council__line { display: flex; align-items: flex-start; gap: 8px; }
  .sp-council__line > :first-child { flex-shrink: 0; margin-top: 2px; }
  .sp-council__copy { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .sp-council__lead { color: var(--agi-ext-text); font-size: var(--type-body-size); line-height: var(--type-body-height); }
  .sp-council__detail { color: var(--agi-ext-text-muted); }
  .sp-council__agents { display: flex; flex-direction: column; gap: 4px; margin: 0 0 0 6px; padding: 0 0 0 15px; border-inline-start: 1px solid var(--agi-ext-border); list-style: none; }
  .sp-council__agents li { display: flex; flex-wrap: wrap; column-gap: 8px; color: var(--agi-ext-text); overflow-wrap: anywhere; }
  .sp-council__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .sp-council__button { min-height: var(--control-md); padding: 4px 12px; border: 1px solid var(--agi-ext-border); border-radius: var(--corner-field); background: var(--agi-ext-surface); color: var(--agi-ext-text); font: inherit; font-size: var(--type-label-size); font-weight: 520; cursor: pointer; }
  .sp-council__button:hover:not(:disabled) { background: var(--agi-ext-hover); }
  .sp-council__button.is-primary { border-color: var(--agi-ext-primary); background: var(--agi-ext-primary); color: var(--agi-ext-on-primary); }
  .sp-council__button.is-danger { color: var(--agi-ext-danger-text); }
  .sp-council__button:disabled { border-color: var(--agi-ext-border); background: var(--agi-ext-hover); color: var(--agi-ext-text-muted); cursor: default; }
  .sp-council__button:focus-visible, .sp-council__limit input:focus-visible, .sp-council__report summary:focus-visible, .sp-council__report a:focus-visible, .sp-council-choice input:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }
  .sp-council__confirm { display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 1px solid var(--agi-ext-border-strong); border-radius: var(--corner-control); background: var(--agi-ext-bg); }
  .sp-council__confirm strong { color: var(--agi-ext-text); font-size: var(--type-body-size); line-height: var(--type-body-height); }
  .sp-council__confirm p, .sp-council__plan p, .sp-council__report p { margin: 0; overflow-wrap: anywhere; }
  .sp-council__plan { display: flex; flex-direction: column; gap: 6px; color: var(--agi-ext-text); }
  .sp-council__plan ul, .sp-council__report ul { display: flex; flex-direction: column; gap: 4px; margin: 0; padding-inline-start: 16px; }
  .sp-council__plan li, .sp-council__report li { overflow-wrap: anywhere; }
  .sp-council__limit { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .sp-council__limit label { flex-basis: 100%; }
  .sp-council__limit input { width: 96px; min-height: var(--control-md); box-sizing: border-box; padding: 0 10px; border: 1px solid var(--agi-ext-border); border-radius: var(--corner-field); background: var(--agi-ext-raised); color: var(--agi-ext-text); font: inherit; }
  .sp-council__report summary { display: inline-flex; align-items: center; gap: 4px; min-height: var(--control-md); border-radius: var(--corner-control); color: var(--agi-ext-text); font-size: var(--type-label-size); cursor: pointer; list-style: none; }
  .sp-council__report summary::-webkit-details-marker { display: none; }
  .sp-council__report[open] > summary svg { transform: rotate(90deg); }
  .sp-council__report section { margin-bottom: 10px; }
  .sp-council__report h3 { margin: 0 0 4px; color: var(--agi-ext-text); font-size: var(--type-label-size); font-weight: 600; line-height: var(--type-label-height); }
  .sp-council__report a { color: var(--agi-ext-accent-text); }
  .sp-council__error { margin: 0; color: var(--agi-ext-danger-text); }
  .sp-council-choices { display: flex; flex-direction: column; margin: 0; padding: 0; border: 0; }
  .sp-council-heading { margin: 12px 0 4px; color: var(--agi-ext-text-muted); font-size: var(--type-label-size); font-weight: 600; line-height: var(--type-label-height); }
  .sp-council-choice { display: flex; align-items: flex-start; gap: 10px; min-height: var(--control-md); padding: 8px; border-radius: var(--corner-field); color: var(--agi-ext-text); font-size: var(--type-body-size); line-height: var(--type-body-height); cursor: pointer; }
  .sp-council-choice:hover { background: var(--agi-ext-hover); }
  .sp-council-choice input { flex-shrink: 0; margin: 4px 0 0; accent-color: var(--agi-ext-accent-text); }
  .sp-council-choice span { display: block; overflow-wrap: anywhere; }
  .sp-council-choice small, .sp-council-members small { display: block; color: var(--agi-ext-text-muted); font-size: var(--type-caption-size); line-height: var(--type-caption-height); }
  .sp-council-members { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; color: var(--agi-ext-text); font-size: var(--type-body-size); line-height: var(--type-body-height); list-style: none; overflow-wrap: anywhere; }
  .sp-council-estimate { margin-bottom: 10px; }
  .sp-council-estimate dl { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; margin: 0; font-size: var(--type-body-size); line-height: var(--type-body-height); }
  .sp-council-estimate dt { color: var(--agi-ext-text-muted); }
  .sp-council-estimate dd { margin: 0; color: var(--agi-ext-text); text-align: end; }
  .sp-council-estimate p { margin: 0; color: var(--agi-ext-text); font-size: var(--type-body-size); line-height: var(--type-body-height); }
  .sp-council-footer { position: sticky; bottom: -16px; margin: auto -16px -16px; padding: 12px 16px 16px; border-top: 1px solid var(--agi-ext-border); background: var(--agi-ext-bg); }
`;
