import {
  councilTextSize,
  type CouncilApi,
  type CouncilTextSize,
} from '@agiworkforce/client-runtime';
import {
  type CouncilConfig,
  type CouncilEstimateReply,
  type CouncilOverviewReply,
  type CouncilResolvedSeat,
  type CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import { X, renderIcon } from '../../assets/icons';
import { t } from '../../i18n';
import { councilErrorText } from '../cloud-bridge/councilClient';
import { councilEstimateText } from './councilCopy';
import { el } from './dom';
import { wireSheetKeyboard } from './sheet';

/** The council the next message starts. Its roles and models are changed on the web. */
export interface CouncilChoice {
  id: string;
  name: string;
  /** Null for the Default Council, which the server fills in. */
  config: CouncilConfig | null;
  /** The most the person was told it may use. Null when the configuration sets it, or none was stated. */
  limit: CouncilSpendLimit | null;
  /** What the estimate behind that limit counted, and the chat as it was then. */
  counted: CouncilTextSize & { chat: string };
  /** The typical usage as it was shown when the person chose it. */
  usually: string | null;
}

interface CouncilOption {
  id: string;
  name: string;
  detail: string | null;
  config: CouncilConfig | null;
}

export interface CouncilSheetDependencies {
  api: CouncilApi;
  /** What the next message would hold now, for the estimate. */
  request: () => {
    text: string;
    /** Changes when the chat does. */
    chat: string;
    conversationId: string | null;
    projectId: string | null;
  };
  use: (choice: CouncilChoice) => void;
  turnOff: () => void;
  openWeb: (path: string) => void;
}

export interface CouncilSheetOccasion {
  /** Why the sheet opened by itself. */
  note: string;
  /** Whether using the council starts it at once, for a message that is already in the chat. */
  startsNow: boolean;
}

export interface CouncilSheet {
  element: HTMLElement;
  open: (
    current: CouncilChoice | null,
    trigger: HTMLElement | null,
    occasion?: CouncilSheetOccasion,
  ) => void;
  close: () => void;
}

const DEFAULT_ID = 'default';

function optionGroups(
  overview: CouncilOverviewReply,
): Array<{ heading: string | null; options: CouncilOption[] }> {
  return [
    {
      heading: null,
      options: [
        {
          id: DEFAULT_ID,
          name: t('spCouncilDefault'),
          detail: t('spCouncilDefaultDetail'),
          config: null,
        },
      ],
    },
    {
      heading: t('spCouncilSaved'),
      options: overview.presets.map(({ id, name, config }) => ({
        id: `preset:${id}`,
        name,
        detail: null,
        config,
      })),
    },
    {
      heading: t('spCouncilStarters'),
      options: overview.starters.map(({ id, name, description, config }) => ({
        id: `starter:${id}`,
        name,
        detail: description,
        config,
      })),
    },
  ].filter(({ options }) => options.length > 0);
}

function memberRow(seat: CouncilResolvedSeat): HTMLElement {
  const row = el(
    'li',
    {},
    t('spCouncilMember', [seat.name || seat.roleLabel, seat.modelName ?? t('spCouncilNoModel')]),
  );
  if (seat.issue) row.appendChild(el('small', {}, seat.issue.message));
  return row;
}

function estimateRows(reply: CouncilEstimateReply): HTMLElement[] {
  const text = councilEstimateText(reply);
  const nodes: HTMLElement[] = [];
  if (text) {
    const rows: Array<[string, string]> = [
      [t('spCouncilEstimateUsually'), text.usually],
      [t('spCouncilEstimateMost'), text.most],
    ];
    nodes.push(
      el('dl', {}, ...rows.flatMap(([name, value]) => [el('dt', {}, name), el('dd', {}, value)])),
    );
  } else {
    nodes.push(el('p', {}, t('spCouncilEstimateUnpriced')));
  }
  if (reply.estimate.shortfall) nodes.push(el('p', { role: 'status' }, reply.estimate.shortfall));
  return nodes;
}

/** Chooses the council for the next message and shows who takes part and what it may use. */
export function buildCouncilSheet(dependencies: CouncilSheetDependencies): CouncilSheet {
  const sheet = el('div', {
    id: 'sp-council-sheet',
    class: 'sp-sheet',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'sp-council-title',
  });
  sheet.hidden = true;
  const close = el('button', {
    class: 'sp-sheet-close',
    type: 'button',
    'aria-label': t('spCouncilClose'),
  });
  close.appendChild(renderIcon(X, 14));
  const body = el('div', {});
  const members = el('ul', { class: 'sp-council-members' });
  const estimate = el('div', {
    class: 'sp-council-estimate',
    role: 'group',
    'aria-label': t('spCouncilEstimate'),
    'aria-live': 'polite',
  });
  const status = el('div', { class: 'sp-memory-status', role: 'status', 'aria-live': 'polite' });
  const turnOff = el(
    'button',
    { type: 'button', class: 'sp-council__button', id: 'sp-council-turn-off' },
    t('spCouncilTurnOff'),
  );
  const use = el(
    'button',
    { type: 'button', class: 'sp-council__button is-primary', id: 'sp-council-use' },
    t('spCouncilUse'),
  );
  const customize = el(
    'button',
    { type: 'button', class: 'sp-council__button', id: 'sp-council-customize' },
    t('spCouncilCustomizeWeb'),
  );
  const footer = el(
    'div',
    { class: 'sp-council-footer' },
    estimate,
    el('div', { class: 'sp-council__actions' }, use, turnOff),
  );
  sheet.append(
    el(
      'div',
      { class: 'sp-sheet-header' },
      el('h2', { id: 'sp-council-title', class: 'sp-sheet-title' }, t('spCouncil')),
      close,
    ),
    el('p', { class: 'sp-sheet-intro' }, t('spCouncilHint')),
    status,
    body,
    footer,
  );

  let returnFocus: HTMLElement | null = null;
  let view = new AbortController();
  let estimating = new AbortController();
  let chosen: CouncilOption | null = null;
  let reply: CouncilEstimateReply | null = null;
  let counted: CouncilChoice['counted'] | null = null;
  let note = '';

  function retryButton(run: () => void): HTMLButtonElement {
    const button = el(
      'button',
      { type: 'button', class: 'sp-council__button' },
      t('spCouncilRetry'),
    );
    button.addEventListener('click', run);
    return button;
  }

  async function readEstimate(option: CouncilOption): Promise<void> {
    estimating.abort();
    const controller = new AbortController();
    estimating = controller;
    chosen = option;
    reply = null;
    use.disabled = true;
    estimate.replaceChildren(el('p', {}, t('spCouncilLoading')));
    const { text, chat, conversationId, projectId } = dependencies.request();
    const size = councilTextSize(text);
    try {
      const next = await dependencies.api.estimate(
        {
          ...(option.config ? { config: option.config } : {}),
          ...size,
          ...(conversationId ? { conversationId } : projectId ? { projectId } : {}),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      reply = next;
      counted = { ...size, chat };
      use.disabled = !next.ready;
      members.replaceChildren(...next.seats.map(memberRow));
      estimate.replaceChildren(...estimateRows(next));
    } catch (error) {
      if (controller.signal.aborted) return;
      estimate.replaceChildren(
        el('p', { role: 'alert' }, councilErrorText(error, t('spCouncilEstimateFailed'))),
        retryButton(() => void readEstimate(option)),
      );
    }
  }

  function renderChoices(overview: CouncilOverviewReply, currentId: string): void {
    const groups = optionGroups(overview);
    const options = groups.flatMap((group) => group.options);
    const selected = options.find(({ id }) => id === currentId) ?? options[0]!;
    const list = el('div', {
      class: 'sp-council-choices',
      role: 'radiogroup',
      'aria-label': t('spCouncilChoose'),
    });
    for (const { heading, options: group } of groups) {
      if (heading) list.appendChild(el('h3', { class: 'sp-council-heading' }, heading));
      for (const option of group) {
        const input = el('input', { type: 'radio', name: 'sp-council-choice', value: option.id });
        input.checked = option === selected;
        input.addEventListener('change', () => {
          if (input.checked) void readEstimate(option);
        });
        list.appendChild(
          el(
            'label',
            { class: 'sp-council-choice' },
            input,
            el('span', {}, option.name, ...(option.detail ? [el('small', {}, option.detail)] : [])),
          ),
        );
      }
    }
    members.replaceChildren(...overview.defaultCouncil.seats.map(memberRow));
    if (selected.id !== DEFAULT_ID) members.replaceChildren();
    body.replaceChildren(
      list,
      customize,
      el('h3', { class: 'sp-council-heading' }, t('spCouncilMembers')),
      members,
    );
    footer.hidden = false;
    list.querySelector<HTMLInputElement>('input:checked')?.focus();
    void readEstimate(selected);
  }

  async function load(currentId: string): Promise<void> {
    const { signal } = view;
    status.textContent = t('spCouncilLoading');
    body.replaceChildren();
    footer.hidden = true;
    try {
      const overview = await dependencies.api.overview(signal);
      if (signal.aborted) return;
      if (!overview.available) {
        status.textContent = overview.unavailable?.message ?? t('spCouncilUnavailable');
        return;
      }
      status.textContent = note;
      renderChoices(overview, currentId);
    } catch (error) {
      if (signal.aborted) return;
      status.textContent = councilErrorText(error, t('spCouncilLoadFailed'));
      body.replaceChildren(retryButton(() => void load(currentId)));
    }
  }

  function closeSheet(): void {
    view.abort();
    estimating.abort();
    if (sheet.hidden) return;
    sheet.hidden = true;
    returnFocus?.focus();
    returnFocus = null;
  }

  close.addEventListener('click', closeSheet);
  customize.addEventListener('click', () => dependencies.openWeb('/chat?from=chrome-extension'));
  turnOff.addEventListener('click', () => {
    dependencies.turnOff();
    closeSheet();
  });
  use.addEventListener('click', () => {
    if (!chosen || !reply?.ready || !counted) return;
    const { id, name, config } = chosen;
    dependencies.use({
      id,
      name,
      config,
      limit: reply.config.limits.spend === null ? reply.estimate.suggestedLimit : null,
      counted,
      usually: councilEstimateText(reply)?.usually ?? null,
    });
    closeSheet();
  });
  wireSheetKeyboard(sheet, closeSheet);

  return {
    element: sheet,
    open(current, trigger, occasion) {
      view.abort();
      view = new AbortController();
      returnFocus = trigger;
      note = occasion?.note ?? '';
      const startsNow = occasion?.startsNow === true;
      use.textContent = startsNow ? t('spCouncilStart') : t('spCouncilUse');
      turnOff.hidden = current === null || startsNow;
      use.disabled = true;
      sheet.hidden = false;
      close.focus();
      void load(current?.id ?? DEFAULT_ID);
    },
    close: closeSheet,
  };
}
