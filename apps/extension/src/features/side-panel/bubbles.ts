import {
  MAX_REVIEW_FRAMES,
  isReviewImage,
  type BrowserReviewFrame,
} from '../computer-use/reviewFrames';
import {
  finishAgentActivityLocally,
  type AgentActivityArtifactEntry,
  type AgentActivityEntry,
  type AgentActivityState,
  type AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';
import {
  isAllowedMapSearchProviderUrl,
  TOOL_APPROVAL_GUIDANCE_MAX_LENGTH,
} from '@agiworkforce/cloud-contracts';
import {
  agentTaskStateLabel,
  explainAutoRouteReason,
  getModelMetadataById,
  interactiveCardRendersBeforeProse,
  orderInteractiveCards,
  resolveInteractiveCardRenderer,
  toolApprovalStakes,
  TERMINAL_AGENT_TASK_STATES,
  type AgentEventSource,
  type InteractiveCard,
  type InteractiveCardRegistry,
  type InteractiveCardRenderContext,
  type ImageCardBody,
  type InteractiveCardResponsePayload,
  type MapSearchCardBody,
} from '@agiworkforce/types';
import {
  renderIcon,
  ChevronRight,
  Copy,
  Globe,
  Terminal,
  FilePen,
  FileImage,
  FileText,
  Search,
  Folder,
  Plug,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  Code2,
  Loader2,
  Monitor,
  RotateCcw,
  Volume2,
  MousePointerClick,
  ScanText,
  History,
} from '../../assets/icons';
import {
  isReadAloudSupported,
  loadReadAloudSettings,
  speakAloud,
  stopSpeaking,
} from '../read-aloud';
import { t, tPlural } from '../../i18n';
import {
  finishedSummary,
  groupRepeatedSteps,
  searchQuery,
  stepDurationMs,
  type ActivityItem,
} from './activityGrouping';
import { renderMarkdownInto } from './markdown';
import { el, formatTime } from './dom';
import {
  answerSourceLists,
  shouldRenderTextBubble,
  type SidePanelChatMessage,
  type SidePanelSource,
} from './chat-state';
import { FREE_TRIAL_GATEWAY, type ManagedQuotaRecovery } from '../cloud-bridge/freeTrialClient';
import { validateAgiWebOrigin } from '../../lib/webOrigin';
import { answerFiles, buildAnswerFiles, type AnswerFileAccess } from './generatedFiles';
import { wirePopupMenu } from './menu';
import { buildAnswerRating, type AnswerRatingBinding } from './answerRating';
import { buildSourcesFooter, decorateCitations, sourceHost } from './sources';
import { buildMapPreview } from './mapPreview';
import {
  buildClarifyCard,
  buildItineraryCard,
  buildProductComparisonCard,
} from './interactiveCards';
import { buildConnectorInputForm, type ConnectorInputBinding } from './connectorInputForm';
import { buildAgiWorkPlanReview, type AgiWorkPlanReviewBinding } from './agiWorkPlanReview';
import { buildImageViewerButton } from './mediaViewer';
import { USER_TAKEOVER_MAX_MINUTES } from '../computer-use/runOwnership';
import { armGrantButtons } from './approvalArming';
import { siteRefusalAction } from './blockedRefusal';

type ChatMessage = SidePanelChatMessage;
export type ManagedApprovalDecision = 'approved' | 'rejected';

export interface QuotaRecoveryControl {
  label: (recovery: ManagedQuotaRecovery) => string;
  open: (recovery: ManagedQuotaRecovery) => void;
}

export interface RegenerateModelOption {
  value: string;
  label: string;
}

export interface BubbleInteractionOptions {
  /** The council that writes this answer, drawn above it. */
  council?: HTMLElement | null;
  approvalDecisions?: Readonly<Record<string, ManagedApprovalDecision>>;
  approvalError?: string;
  approvalGuidance?: Readonly<Record<string, string>>;
  onResolveApproval?: (toolCallId: string, decision: ManagedApprovalDecision) => void;
  onApproveForChat?: (toolCallId: string, toolName: string) => void;
  /** Whether this step may be answered for the whole chat; without it, every step may. */
  mayAllowForChat?: (toolCallId: string) => boolean;
  onApprovalGuidanceChange?: (toolCallId: string, guidance: string) => void;
  connectorInput?: ConnectorInputBinding;
  planReview?: AgiWorkPlanReviewBinding;
  onRetry?: (messageId: string) => void;
  onSwitchModel?: () => void;
  quotaRecovery?: QuotaRecoveryControl;
  onRegenerate?: (messageId: string, modelSelection?: string) => void;
  regenerateModels?: readonly RegenerateModelOption[];
  rating?: AnswerRatingBinding;
  imagePreviews?: readonly string[];
  fileAccess?: AnswerFileAccess;
  onRespondToCard?: (cardId: string, payload: InteractiveCardResponsePayload) => void;
  artifacts?: MessageArtifactsBinding;
  browserControls?: HTMLElement | null;
  screenshotForStep?: (toolCallId: string) => HTMLElement | null;
  editableAction?: HTMLElement | null;
}

export interface MessageArtifactsBinding {
  prose: (text: string) => string;
  cards: HTMLElement | null;
}

function hidesEmptyAnswer(msg: ChatMessage, prose: string, artifacts?: MessageArtifactsBinding) {
  return (
    !prose.trim() && !msg.error && !msg.interrupted && (Boolean(artifacts?.cards) || !msg.streaming)
  );
}

export function openInteractiveCardUrl(value: string): void {
  if (!isAllowedMapSearchProviderUrl(value)) return;
  window.open(new URL(value).toString(), '_blank', 'noopener,noreferrer');
}

function buildInteractiveCardFallback(card: InteractiveCard): HTMLElement {
  const section = el('section', {
    class: 'sp-interactive-card sp-interactive-card--fallback',
    'aria-label': card.fallback.headline,
    'data-card-kind': card.kind,
    'data-card-recognized': String(card.recognized),
  });
  section.appendChild(
    el('div', { class: 'sp-interactive-card__headline' }, card.fallback.headline),
  );
  section.appendChild(el('div', { class: 'sp-interactive-card__text' }, card.fallback.text));
  if (card.interaction?.awaitingResponse) {
    section.appendChild(
      el(
        'div',
        { class: 'sp-interactive-card__status', role: 'status' },
        t('spInteractiveCardReadOnly'),
      ),
    );
  }
  return section;
}

function buildMapSearchCard(
  body: MapSearchCardBody,
  ctx: InteractiveCardRenderContext,
  access: AnswerFileAccess | undefined,
): HTMLElement {
  const section = el('section', {
    class: 'sp-interactive-card sp-interactive-card--map-search',
    'aria-label': body.title,
    'data-card-kind': 'map-search.v1',
  });
  const heading = el('div', { class: 'sp-interactive-card__heading' });
  heading.appendChild(renderIcon(Globe, 15));
  heading.appendChild(el('div', { class: 'sp-interactive-card__headline' }, body.title));
  section.appendChild(heading);
  section.appendChild(el('div', { class: 'sp-interactive-card__text' }, body.query));
  const map = buildMapPreview(body, access);
  if (map) section.appendChild(map);

  if (body.places?.length) {
    const places = el('ol', {
      class: 'sp-interactive-card__places',
      'aria-label': t('spMapPlacesLabel'),
    });
    for (const place of body.places) {
      const item = el('li', {}, place.label);
      if (place.kind) item.appendChild(el('span', {}, place.kind));
      places.appendChild(item);
    }
    section.appendChild(places);
  }

  if (ctx.onOpenUrl) {
    const actions = el('div', { class: 'sp-interactive-card__actions' });
    for (const action of body.actions) {
      if (!isAllowedMapSearchProviderUrl(action.url, action.provider)) continue;
      const button = el(
        'button',
        {
          class: 'sp-interactive-card__action',
          type: 'button',
          'aria-label': action.label,
        },
        action.label,
      ) as HTMLButtonElement;
      button.appendChild(renderIcon(ChevronRight, 12));
      button.addEventListener('click', () => ctx.onOpenUrl?.(action.url));
      actions.appendChild(button);
    }
    if (actions.childElementCount > 0) section.appendChild(actions);
  }
  return section;
}

function buildImageCard(
  card: InteractiveCard,
  body: ImageCardBody,
  access: AnswerFileAccess | undefined,
): HTMLElement {
  const section = el('section', {
    class: 'sp-interactive-card sp-interactive-card--image',
    'aria-label': card.fallback.headline,
    'data-card-kind': 'image.v1',
  });
  section.appendChild(
    el('div', { class: 'sp-interactive-card__headline' }, card.fallback.headline),
  );
  const images = buildAnswerFiles(
    body.images.map((image, index) => ({
      key: image.assetId,
      name: t('spImageCardFileName', [String(index + 1)]),
      mimeType: 'image/png',
      uri: image.url,
      surface: 'file' as const,
    })),
    access,
  );
  if (images) section.appendChild(images);
  return section;
}

function interactiveCardRegistry(
  access: AnswerFileAccess | undefined,
): InteractiveCardRegistry<HTMLElement> {
  return {
    'clarify.v1': ({ card, body, ctx }) => buildClarifyCard(card, body, ctx),
    'image.v1': ({ card, body }) => buildImageCard(card, body, access),
    'itinerary.v1': ({ body }) => buildItineraryCard(body),
    'map-search.v1': ({ body, ctx }) => buildMapSearchCard(body, ctx, access),
    'product-comparison.v1': ({ body }) => buildProductComparisonCard(body),
  };
}

export function buildInteractiveCardEl(
  card: InteractiveCard,
  access?: AnswerFileAccess,
  onRespond?: (payload: InteractiveCardResponsePayload) => void,
): HTMLElement {
  const renderer = resolveInteractiveCardRenderer(interactiveCardRegistry(access), card);
  if (!renderer || !card.recognized) return buildInteractiveCardFallback(card);
  return renderer({
    card,
    body: card.body,
    ctx: {
      canRespond: onRespond !== undefined,
      ...(onRespond ? { onRespond } : {}),
      onOpenUrl: openInteractiveCardUrl,
    },
  });
}

function buildInteractiveCardStack(
  message: ChatMessage,
  options: BubbleInteractionOptions,
  leading: boolean,
): HTMLElement | null {
  if (message.role !== 'assistant') return null;
  const selected = orderInteractiveCards(
    (message.interactiveCards ?? []).filter(
      (card) => interactiveCardRendersBeforeProse(card.kind) === leading,
    ),
  );
  if (selected.length === 0) return null;
  const respond = options.onRespondToCard;
  const cards = el('div', { class: 'sp-interactive-card-stack' });
  for (const card of selected) {
    cards.appendChild(
      buildInteractiveCardEl(
        card,
        options.fileAccess,
        respond ? (payload) => respond(card.cardId, payload) : undefined,
      ),
    );
  }
  return cards;
}

function buildRetryButton(msg: ChatMessage, onRetry: (messageId: string) => void): HTMLElement {
  const retryBtn = el(
    'button',
    { class: 'sp-bubble-retry-btn', type: 'button' },
    t('spBubbleRetry'),
  ) as HTMLButtonElement;
  retryBtn.addEventListener('click', () => {
    retryBtn.disabled = true;
    onRetry(msg.id);
  });
  return retryBtn;
}

function buildErrorFooter(
  msg: ChatMessage,
  onRetry?: (messageId: string) => void,
  onSwitchModel?: () => void,
  quotaRecovery?: QuotaRecoveryControl,
): HTMLElement | null {
  if (!msg.error || !msg.errorText) return null;
  // Whatever raised it, an error that refuses a site offers the setting or nothing, not Retry.
  const refusal = siteRefusalAction(msg.errorText);
  const action = refusal ?? msg.errorAction;

  const footer = el('div', { class: 'sp-bubble-error-footer', role: 'alert' });
  footer.appendChild(el('div', { class: 'sp-bubble-error-text' }, msg.errorText));

  // Trying again cannot work until the site is unblocked: the way on is the setting, not Retry.
  // A plan limit whose only way on is to upgrade (no other model clears it) offers Upgrade alone:
  // Retry cannot succeed before the limit resets.
  const upgradeOnly =
    msg.errorRecovery?.action === 'upgrade' &&
    msg.errorAction !== 'switch-model' &&
    quotaRecovery !== undefined;
  if (onRetry && refusal === null && action !== 'open-settings' && !upgradeOnly)
    footer.appendChild(buildRetryButton(msg, onRetry));
  if (action === 'open-settings') {
    const settingsBtn = el(
      'button',
      { class: 'sp-bubble-retry-btn', type: 'button' },
      t('spBubbleOpenSettings'),
    ) as HTMLButtonElement;
    settingsBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      void chrome.runtime.openOptionsPage?.();
    });
    footer.appendChild(settingsBtn);
  }
  if (msg.errorAction === 'switch-model' && onSwitchModel) {
    const switchBtn = el(
      'button',
      { class: 'sp-bubble-retry-btn', type: 'button' },
      t('spBubbleSwitchModel'),
    ) as HTMLButtonElement;
    switchBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      onSwitchModel();
    });
    footer.appendChild(switchBtn);
  }
  const recovery = msg.errorRecovery;
  if (recovery && quotaRecovery) {
    const recoveryBtn = el(
      'button',
      { class: 'sp-bubble-retry-btn', type: 'button' },
      quotaRecovery.label(recovery),
    ) as HTMLButtonElement;
    recoveryBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      quotaRecovery.open(recovery);
    });
    footer.appendChild(recoveryBtn);
  }

  return footer;
}

function buildInterruptedFooter(
  msg: ChatMessage,
  onRetry?: (messageId: string) => void,
): HTMLElement | null {
  if (!msg.interrupted) return null;

  const footer = el('div', { class: 'sp-bubble-interrupted-footer', role: 'status' });
  footer.appendChild(
    el('div', { class: 'sp-bubble-interrupted-text' }, agentTaskStateLabel('cancelled')),
  );
  if (onRetry) footer.appendChild(buildRetryButton(msg, onRetry));
  return footer;
}

export function resolveManagedArtifactUrl(
  uri: string,
  apiOrigin = FREE_TRIAL_GATEWAY,
): string | null {
  const trimmed = uri.trim();
  const origin = validateAgiWebOrigin(apiOrigin);
  if (!trimmed || !origin) return null;
  try {
    const resolved = new URL(trimmed, `${origin}/`);
    const configuredLocalHttp =
      resolved.protocol === 'http:' &&
      resolved.origin === origin &&
      new URL(origin).protocol === 'http:';
    if (resolved.protocol !== 'https:' && !configuredLocalHttp) return null;
    if (trimmed.startsWith('/') && resolved.origin !== origin) return null;
    return resolved.href;
  } catch {
    return null;
  }
}

function buildAuthorLabel(role: ChatMessage['role']): HTMLElement {
  return el(
    'h2',
    { class: 'sp-visually-hidden' },
    role === 'user' ? t('spAuthorUser') : t('spAuthorAssistant'),
  );
}

function bubbleClass(msg: ChatMessage): string {
  return `sp-bubble sp-bubble-${msg.role}${msg.error ? ' sp-bubble-error' : ''}`;
}

export function fillAnswerBubble(
  bubble: HTMLElement,
  text: string,
  markers: readonly SidePanelSource[],
): void {
  renderMarkdownInto(bubble, text);
  decorateCitations(bubble, markers);
}

function buildUserContext(msg: ChatMessage, previews: readonly string[] = []): HTMLElement | null {
  const attachments = msg.attachments ?? [];
  const pages = msg.pages ?? [];
  if (attachments.length === 0 && pages.length === 0) return null;
  const group = el('div', {
    class: 'sp-msg-context',
    role: 'list',
    'aria-label': t('spMessageContextLabel'),
  });
  let imageIndex = 0;
  for (const attachment of attachments) {
    const item = el('span', {
      class: 'sp-msg-context__item',
      role: 'listitem',
      title: attachment.name,
    });
    const preview = attachment.kind === 'image' ? previews[imageIndex] : undefined;
    if (attachment.kind === 'image') imageIndex += 1;
    if (preview) {
      item.classList.add('sp-msg-context__item--thumb');
      item.appendChild(
        buildImageViewerButton(
          el('img', { class: 'sp-msg-context__thumb', src: preview, alt: attachment.name }),
          'sp-msg-context__open',
        ),
      );
    } else {
      item.appendChild(renderIcon(attachment.kind === 'image' ? FileImage : FileText, 14));
      item.appendChild(el('span', { class: 'sp-msg-context__label' }, attachment.name));
    }
    group.appendChild(item);
  }
  for (const page of pages) {
    const link = el('a', {
      class: 'sp-msg-context__item sp-msg-context__page',
      role: 'listitem',
      href: page.url,
      target: '_blank',
      rel: 'noopener noreferrer',
      title: page.url,
    });
    link.appendChild(renderIcon(Globe, 14));
    link.appendChild(
      el('span', { class: 'sp-msg-context__label' }, page.title || sourceHost(page.url)),
    );
    group.appendChild(link);
  }
  return group;
}

function formatElapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}m${remainder ? ` ${remainder}s` : ''}`;
}

function answerMetaLabel(msg: ChatMessage): string | null {
  if (msg.role !== 'assistant' || msg.streaming) return null;
  // A turn a plan limit refused before any model ran names no model; a model that was reached and
  // failed is still named, so the person knows which one to switch away from.
  if (msg.error && !msg.content.trim() && msg.errorRecovery) return null;
  const parts: string[] = [];
  if (msg.model) parts.push(getModelMetadataById(msg.model)?.name ?? msg.model);
  if (msg.durationMs !== undefined) parts.push(formatElapsed(msg.durationMs));
  return parts.length > 0 ? parts.join(', ') : null;
}

function buildRouteReceipt(msg: ChatMessage): HTMLElement | null {
  if (msg.role !== 'assistant' || msg.streaming || !msg.model || !msg.movedFromModel) return null;
  const label = getModelMetadataById(msg.model)?.name ?? msg.model;
  const why = explainAutoRouteReason(msg.autoRouteReason);
  return el(
    'p',
    { class: 'sp-answer-route' },
    why ? t('spAnswerMovedBecause', [label, why]) : t('spAnswerMoved', [label]),
  );
}

function buildCopyButton(label: string, text: () => string): HTMLElement {
  const copyBtn = el('button', {
    class: 'sp-copy-btn',
    type: 'button',
    title: label,
    'aria-label': label,
  });
  copyBtn.appendChild(renderIcon(Copy, 11));
  const status = el('span', { class: 'sp-copy-status', role: 'status' });
  const setFailed = (failed: boolean): void => {
    const current = failed ? t('spCopyRetry') : label;
    copyBtn.title = current;
    copyBtn.setAttribute('aria-label', current);
    copyBtn.classList.toggle('failed', failed);
    status.textContent = failed ? t('spCopyFailed') : '';
  };
  copyBtn.addEventListener('click', () => {
    const write = navigator.clipboard?.writeText(text());
    if (!write) {
      setFailed(true);
      return;
    }
    write.then(
      () => {
        setFailed(false);
        copyBtn.classList.add('copied');
        setTimeout(() => copyBtn.classList.remove('copied'), 1500);
      },
      () => setFailed(true),
    );
  });
  return el('span', { class: 'sp-copy-control' }, copyBtn, status);
}

let speakingButton: HTMLButtonElement | null = null;
let readAloudGeneration = 0;

function setReadAloudState(button: HTMLButtonElement, speaking: boolean): void {
  const label = speaking ? t('spReadAloudStop') : t('spReadAloud');
  button.title = label;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(speaking));
  button.classList.toggle('speaking', speaking);
}

export function resetReadAloud(): void {
  readAloudGeneration += 1;
  const button = speakingButton;
  speakingButton = null;
  if (!button) return;
  stopSpeaking();
  setReadAloudState(button, false);
}

function buildReadAloudButton(text: () => string): HTMLButtonElement {
  const button = el('button', { class: 'sp-copy-btn sp-read-aloud-btn', type: 'button' });
  button.appendChild(renderIcon(Volume2, 11));
  setReadAloudState(button, false);
  button.addEventListener('click', () => {
    if (speakingButton === button) {
      resetReadAloud();
      return;
    }
    resetReadAloud();
    const generation = readAloudGeneration;
    speakingButton = button;
    const isCurrent = (): boolean =>
      generation === readAloudGeneration && speakingButton === button;
    setReadAloudState(button, true);
    void loadReadAloudSettings().then((settings) => {
      if (!isCurrent()) return;
      const started = speakAloud(text(), settings, globalThis.speechSynthesis, () => {
        if (!isCurrent()) return;
        speakingButton = null;
        setReadAloudState(button, false);
      });
      if (!started && isCurrent()) {
        speakingButton = null;
        setReadAloudState(button, false);
      }
    });
  });
  return button;
}

function buildRegenerateControl(
  msg: ChatMessage,
  onRegenerate: (messageId: string, modelSelection?: string) => void,
  models: readonly RegenerateModelOption[],
): HTMLElement {
  const control = el('span', { class: 'sp-regenerate' });
  const trigger = el('button', {
    class: 'sp-copy-btn sp-regenerate__trigger',
    type: 'button',
    title: t('spRegenerate'),
    'aria-label': t('spRegenerate'),
  });
  trigger.appendChild(renderIcon(RotateCcw, 11));
  if (models.length === 0) {
    trigger.addEventListener('click', () => onRegenerate(msg.id));
    control.appendChild(trigger);
    return control;
  }
  const menu = el('div', {
    class: 'sp-regenerate__menu',
    role: 'menu',
    'aria-label': t('spRegenerateMenuLabel'),
  });
  const handle = wirePopupMenu(trigger, menu);
  const addItem = (label: string, modelSelection?: string): void => {
    const item = el('button', { class: 'sp-regenerate__item', type: 'button', role: 'menuitem' });
    item.textContent = label;
    item.addEventListener('click', () => {
      handle.close();
      onRegenerate(msg.id, modelSelection);
    });
    menu.appendChild(item);
  };
  addItem(t('spRegenerateSame'));
  menu.appendChild(el('div', { class: 'sp-regenerate__heading' }, t('spRegenerateWithHeading')));
  for (const model of models) addItem(model.label, model.value);
  control.appendChild(trigger);
  control.appendChild(menu);
  return control;
}

function buildActionRow(
  msg: ChatMessage,
  options: BubbleInteractionOptions,
  copyText: () => string,
): HTMLElement {
  const actionRow = el('div', { class: 'sp-bubble-actions' });
  // A reply still being written has no time, model line or actions yet, as in the other assistants;
  // the row keeps its height so nothing moves when they arrive.
  if (msg.role === 'assistant' && msg.streaming) return actionRow;
  actionRow.appendChild(el('span', { class: 'sp-timestamp' }, formatTime(msg.timestamp)));
  const meta = answerMetaLabel(msg);
  if (meta) {
    const metaEl = el('span', { class: 'sp-answer-meta' }, meta);
    const why = msg.role === 'assistant' ? explainAutoRouteReason(msg.autoRouteReason) : null;
    if (why) metaEl.title = t('spAnswerAutoChose', [why]);
    actionRow.appendChild(metaEl);
  }
  if (msg.content.trim()) {
    actionRow.appendChild(
      buildCopyButton(msg.role === 'user' ? t('spCopyMessage') : t('spCopyResponse'), copyText),
    );
    if (msg.role === 'assistant' && !msg.error && isReadAloudSupported()) {
      actionRow.appendChild(buildReadAloudButton(copyText));
    }
    if (msg.role === 'assistant' && !msg.error && options.rating?.canRate(msg)) {
      actionRow.appendChild(buildAnswerRating(msg, options.rating));
    }
  }
  if (options.onRegenerate && !msg.error && !msg.interrupted) {
    if (msg.role === 'user') {
      const resend = el('button', {
        class: 'sp-copy-btn sp-resend-btn',
        type: 'button',
        title: t('spResendMessage'),
        'aria-label': t('spResendMessage'),
      });
      resend.appendChild(renderIcon(RotateCcw, 11));
      const onRegenerate = options.onRegenerate;
      resend.addEventListener('click', () => onRegenerate(msg.id));
      actionRow.appendChild(resend);
    } else {
      actionRow.appendChild(
        buildRegenerateControl(msg, options.onRegenerate, options.regenerateModels ?? []),
      );
    }
  }
  return actionRow;
}

function buildTransientStatus(msg: ChatMessage): HTMLElement | null {
  if (!msg.stopping && !msg.reconnecting) return null;
  const status = el('div', { class: 'sp-bubble-transient-status', role: 'status' });
  status.appendChild(renderIcon(Loader2, 12, 'sp-bubble-transient-status__icon'));
  status.appendChild(document.createTextNode(msg.stopping ? t('spStopping') : t('spReconnecting')));
  return status;
}

function buildCodeExecution(msg: ChatMessage): HTMLElement | null {
  const execution = msg.codeExecution;
  if (!execution || (execution.status === 'running' && !msg.streaming)) return null;
  const running = execution.status === 'running';
  const returnCode = execution.returnCode ?? 0;
  const passed = execution.status === 'completed' && returnCode === 0;
  const detail = el('div', { class: 'sp-code-run__detail' });
  if (execution.stdout) {
    detail.appendChild(el('div', { class: 'sp-code-run__label' }, t('spCodeOutput')));
    detail.appendChild(el('pre', { class: 'sp-code-run__output' }, execution.stdout));
  }
  if (execution.stderr) {
    detail.appendChild(el('div', { class: 'sp-code-run__label' }, t('spCodeStderr')));
    detail.appendChild(
      el('pre', { class: 'sp-code-run__output sp-code-run__output--error' }, execution.stderr),
    );
  }
  if (execution.status === 'failed') {
    detail.appendChild(
      el(
        'div',
        { class: 'sp-code-run__error' },
        t('spCodeFailed', [execution.errorCode ?? 'unknown_error']),
      ),
    );
  } else if (returnCode !== 0) {
    detail.appendChild(
      el('div', { class: 'sp-code-run__error' }, t('spCodeExitCode', [String(returnCode)])),
    );
  }
  const hasDetail = detail.childElementCount > 0;
  const block = document.createElement(hasDetail ? 'details' : 'div');
  block.className = 'sp-code-run';
  if (block instanceof HTMLDetailsElement) block.open = true;
  const summary = document.createElement(hasDetail ? 'summary' : 'div');
  summary.className = 'sp-code-run__summary';
  summary.appendChild(renderIcon(Code2, 14));
  summary.appendChild(
    el(
      'span',
      { class: 'sp-code-run__title' },
      running ? t('spCodeRunning') : t('spCodeExecution'),
    ),
  );
  summary.appendChild(
    renderIcon(
      running ? Loader2 : passed ? CircleCheck : CircleX,
      13,
      `sp-code-run__status sp-code-run__status--${running ? 'running' : passed ? 'passed' : 'failed'}`,
    ),
  );
  block.appendChild(summary);
  if (hasDetail) block.appendChild(detail);
  return block;
}

function appendAnswerExtras(
  wrapper: HTMLElement,
  msg: ChatMessage,
  options: BubbleInteractionOptions,
  sources: readonly SidePanelSource[],
): void {
  if (msg.role !== 'assistant') return;
  if (!msg.streaming && !msg.error && !msg.interrupted && options.editableAction)
    wrapper.appendChild(options.editableAction);
  const transient = buildTransientStatus(msg);
  if (transient) wrapper.appendChild(transient);
  const codeRun = buildCodeExecution(msg);
  if (codeRun) wrapper.appendChild(codeRun);
  const produced = answerFiles(msg.generatedFiles, msg.agentActivity);
  const files = buildAnswerFiles(produced, options.fileAccess);
  if (files) wrapper.appendChild(files);
  if (
    (msg.videoTaskId || msg.videoStartId) &&
    !msg.error &&
    !produced.some((file) => file.key === msg.videoTaskId)
  ) {
    const progress = el('div', {
      class: 'sp-video-progress',
      id: `sp-video-progress-${msg.id}`,
      role: 'status',
    });
    progress.appendChild(renderIcon(Loader2, 14));
    progress.appendChild(
      el(
        'span',
        { class: 'sp-video-progress__label' },
        msg.videoTaskId ? t('spVideoCreating') : t('spVideoStarting'),
      ),
    );
    wrapper.appendChild(progress);
  }
  const cards = buildInteractiveCardStack(msg, options, false);
  if (cards) wrapper.appendChild(cards);
  if (msg.streaming && !msg.agentActivity && !msg.browserActivity) {
    try {
      const mark = el('img', {
        class: 'sp-thinking-mark agi-loading-mark',
        src: chrome.runtime.getURL('icons/agi-symbol.png'),
        alt: '',
        width: '16',
        height: '16',
        'aria-hidden': 'true',
      });
      wrapper.appendChild(mark);
    } catch {
      // Tests and non-extension renders have no packaged symbol.
    }
  }
  if (!msg.streaming) {
    const footer = buildSourcesFooter(sources);
    if (footer) wrapper.appendChild(footer);
  }
}

function buildBubble(msg: ChatMessage, options: BubbleInteractionOptions = {}): HTMLElement {
  const isUser = msg.role === 'user';
  const wrapper = el(
    'div',
    { class: `sp-msg sp-msg-${msg.role}`, 'data-id': msg.id },
    buildAuthorLabel(msg.role),
  );
  const { markers, all } = answerSourceLists(msg);

  if (isUser) {
    const context = buildUserContext(msg, options.imagePreviews);
    if (context) wrapper.appendChild(context);
  }

  const bubble = el('div', { class: bubbleClass(msg), id: `sp-bubble-${msg.id}` });
  if (isUser) {
    bubble.textContent = msg.content;
  } else {
    const prose = options.artifacts ? options.artifacts.prose(msg.content) : msg.content;
    fillAnswerBubble(bubble, prose, markers);
    bubble.hidden = hidesEmptyAnswer(msg, prose, options.artifacts);
  }
  const leadingCards = buildInteractiveCardStack(msg, options, true);
  if (leadingCards) wrapper.appendChild(leadingCards);
  if (!isUser && options.council) wrapper.appendChild(options.council);
  wrapper.appendChild(bubble);
  if (!isUser && options.artifacts?.cards) wrapper.appendChild(options.artifacts.cards);

  const errorFooter = buildErrorFooter(
    msg,
    options.onRetry,
    options.onSwitchModel,
    options.quotaRecovery,
  );
  if (errorFooter) bubble.appendChild(errorFooter);
  const interruptedFooter = buildInterruptedFooter(msg, options.onRetry);
  if (interruptedFooter) bubble.appendChild(interruptedFooter);

  appendAnswerExtras(wrapper, msg, options, all);
  const receipt = buildRouteReceipt(msg);
  if (receipt) wrapper.appendChild(receipt);
  wrapper.appendChild(buildActionRow(msg, options, () => msg.content));
  return wrapper;
}

function toolIcon(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('bash') || n.includes('shell') || n.includes('terminal') || n.includes('run'))
    return Terminal;
  if (n.includes('write') || n.includes('create')) return FilePen;
  if (n.includes('edit') || n.includes('patch') || n.includes('apply')) return FilePen;
  if (n.includes('read') || n.includes('view') || n.includes('file')) return FileText;
  if (n.includes('search') || n.includes('find')) return Search;
  if (n.includes('fetch') || n.includes('url') || n.includes('web')) return Globe;
  if (n.includes('list') || n.includes('ls') || n.includes('dir') || n.includes('folder'))
    return Folder;
  if (n.includes('mcp') || n.includes('plug') || n.includes('tool')) return Plug;
  if (n.includes('done') || n.includes('check') || n.includes('success')) return CircleCheck;
  if (n.includes('load')) return FileText;
  if (n.includes('pending')) return Clock;
  return Plug;
}

function activityEntryStatus(entry: AgentActivityEntry): string {
  if (entry.kind === 'tool' || entry.kind === 'progress') return entry.status;
  if (entry.kind === 'error') return 'failed';
  return 'completed';
}

function activityEntrySummary(entry: AgentActivityEntry): string {
  if (entry.kind === 'tool' || entry.kind === 'progress') return entry.summary;
  if (entry.kind === 'sources')
    return entry.query ? t('spActivitySourcesFor', [entry.query]) : t('spActivitySourcesReviewed');
  if (entry.kind === 'artifact') return t('spActivityCreated', [entry.name]);
  if (entry.kind === 'context') return entry.summary;
  return entry.message;
}

/** A finished search names what it searched, and a running one says so, instead of a bare title. */
function stepRowSummary(entry: AgentActivityEntry): string {
  const summary = activityEntrySummary(entry);
  const query = searchQuery(entry);
  if (!query) return summary;
  const status = activityEntryStatus(entry);
  return `${status === 'completed' ? finishedSummary(summary) : summary}: ${query}`;
}

function buildGroupedActivityStep(item: Extract<ActivityItem, { kind: 'group' }>): HTMLElement {
  const count = item.search
    ? tPlural('spActivitySearches', item.count)
    : tPlural('spActivitySteps', item.count);
  const label = `${finishedSummary(item.summary)}, ${count}`;
  const step = document.createElement(item.queries.length > 0 ? 'details' : 'div');
  step.className = 'sp-agent-step sp-agent-step--completed';
  const row = document.createElement(item.queries.length > 0 ? 'summary' : 'div');
  if (item.queries.length === 0) row.className = 'sp-agent-step__row';
  const first = item.entries[0];
  row.appendChild(
    renderIcon(
      first?.kind === 'tool' ? toolIcon(first.name) : CircleCheck,
      14,
      'sp-agent-step__icon',
    ),
  );
  row.appendChild(el('span', { class: 'sp-agent-step__summary' }, label));
  if (item.queries.length > 0) row.appendChild(renderIcon(ChevronRight, 11));
  step.appendChild(row);
  if (item.queries.length > 0) {
    step.appendChild(
      el(
        'div',
        { class: 'sp-agent-step__detail' },
        item.queries.map((query) => `• ${query}`).join('\n'),
      ),
    );
  }
  return step;
}

function formattedJson(value: unknown): string {
  if (value === undefined) return '';
  try {
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function boundedJson(value: unknown): string {
  const formatted = formattedJson(value);
  return formatted.length > 8_000 ? `${formatted.slice(0, 8_000)}\n…` : formatted;
}

function appendActivitySources(parent: HTMLElement, sources: readonly AgentEventSource[]): void {
  if (sources.length === 0) return;
  const list = el('div', { class: 'sp-agent-step__sources' });
  for (const source of sources.slice(0, 20)) {
    let parsed: URL;
    try {
      parsed = new URL(source.url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
    } catch {
      continue;
    }
    const link = el('a', {
      class: 'sp-agent-source',
      href: parsed.href,
      target: '_blank',
      rel: 'noopener noreferrer',
      title: source.title || parsed.hostname,
    });
    link.appendChild(renderIcon(Globe, 11));
    link.appendChild(document.createTextNode(source.title || parsed.hostname));
    list.appendChild(link);
  }
  if (list.childElementCount > 0) parent.appendChild(list);
}

function appendArtifactAction(parent: HTMLElement, entry: AgentActivityArtifactEntry): void {
  const href = resolveManagedArtifactUrl(entry.uri);
  if (!href) {
    parent.appendChild(
      el('div', { class: 'sp-agent-artifact-unavailable' }, t('spArtifactDownloadUnavailable')),
    );
    return;
  }
  const link = el('a', {
    class: 'sp-agent-artifact-link',
    href,
    target: '_blank',
    rel: 'noopener noreferrer',
    title: t('spArtifactOpenOrDownloadNamed', [entry.name]),
  });
  link.appendChild(renderIcon(FileText, 12));
  link.appendChild(document.createTextNode(t('spArtifactOpenOrDownload')));
  parent.appendChild(link);
}

function approvalArguments(input: unknown): Record<string, unknown> | undefined {
  let value = input;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function buildApprovalStakes(entry: AgentActivityToolEntry): HTMLElement | null {
  const stakes = toolApprovalStakes(entry.name, approvalArguments(entry.input));
  if (stakes.length === 0) return null;
  const list = el('dl', { class: 'sp-agent-approval__stakes' });
  for (const stake of stakes) {
    list.appendChild(el('dt', {}, stake.label));
    list.appendChild(el('dd', {}, stake.value));
  }
  return list;
}

function buildApprovalGuidance(
  entry: AgentActivityToolEntry,
  options: BubbleInteractionOptions,
): HTMLElement | null {
  const onChange = options.onApprovalGuidanceChange;
  if (!onChange) return null;
  const guidance = el('textarea', {
    class: 'sp-agent-approval__guidance',
    rows: '2',
    maxlength: String(TOOL_APPROVAL_GUIDANCE_MAX_LENGTH),
    placeholder: t('spApprovalGuidancePlaceholder'),
    'aria-label': t('spApprovalGuidanceNamed', [entry.name]),
  });
  guidance.value = options.approvalGuidance?.[entry.toolCallId] ?? '';
  guidance.addEventListener('input', () => onChange(entry.toolCallId, guidance.value));
  return guidance;
}

function appendApprovalActions(
  parent: HTMLElement,
  entry: AgentActivityToolEntry,
  options: BubbleInteractionOptions,
): void {
  if (entry.status !== 'awaiting-approval' || !entry.approval || entry.approval.decision) return;
  const selected = options.approvalDecisions?.[entry.toolCallId];
  const approval = el('div', { class: 'sp-agent-approval' });
  approval.appendChild(
    el(
      'div',
      { class: 'sp-agent-approval__summary' },
      entry.approval.riskLevel
        ? t('spApprovalRequiredWithRisk', [entry.approval.riskLevel])
        : t('spApprovalRequired'),
    ),
  );
  const stakes = buildApprovalStakes(entry);
  if (stakes) approval.appendChild(stakes);
  if (options.approvalError) {
    approval.appendChild(
      el('div', { class: 'sp-agent-approval__error', role: 'alert' }, options.approvalError),
    );
  }
  if (selected) {
    approval.appendChild(
      el(
        'div',
        { class: 'sp-agent-approval__recorded', role: 'status' },
        selected === 'approved' ? t('spApprovalRecordedApproved') : t('spApprovalRecordedDeclined'),
      ),
    );
  } else if (options.onResolveApproval) {
    const guidance = buildApprovalGuidance(entry, options);
    if (guidance) approval.appendChild(guidance);
    const actions = el('div', { class: 'sp-agent-approval__actions' });
    let resolving = false;
    const lockDecision = (): boolean => {
      if (resolving) return false;
      resolving = true;
      for (const button of actions.querySelectorAll('button')) button.disabled = true;
      return true;
    };
    const approve = el(
      'button',
      {
        class: 'sp-agent-approval__button sp-agent-approval__button--approve',
        type: 'button',
        'aria-label': t('spApprovalApproveNamed', [entry.name]),
      },
      t('spApprovalApprove'),
    );
    approve.addEventListener('click', () => {
      if (lockDecision()) options.onResolveApproval?.(entry.toolCallId, 'approved');
    });
    actions.appendChild(approve);
    const onApproveForChat = options.onApproveForChat;
    if (
      onApproveForChat &&
      entry.approval.riskLevel !== 'high' &&
      options.mayAllowForChat?.(entry.toolCallId) !== false
    ) {
      const approveForChat = el(
        'button',
        {
          class: 'sp-agent-approval__button',
          type: 'button',
          'aria-label': t('spApprovalAllowForChatNamed', [entry.name]),
        },
        t('spApprovalAllowForChat'),
      );
      approveForChat.addEventListener('click', () => {
        if (lockDecision()) onApproveForChat(entry.toolCallId, entry.name);
      });
      actions.appendChild(approveForChat);
    }
    const decline = el(
      'button',
      {
        class: 'sp-agent-approval__button',
        type: 'button',
        'aria-label': t('spApprovalDeclineNamed', [entry.name]),
      },
      t('spApprovalDecline'),
    );
    decline.addEventListener('click', () => {
      if (lockDecision()) options.onResolveApproval?.(entry.toolCallId, 'rejected');
    });
    actions.appendChild(decline);
    approval.appendChild(actions);
  } else {
    approval.appendChild(
      el('div', { class: 'sp-agent-artifact-unavailable' }, t('spApprovalUnavailable')),
    );
  }
  parent.appendChild(approval);
}

function buildAgentActivityStep(
  entry: AgentActivityEntry,
  options: BubbleInteractionOptions,
): HTMLElement {
  const status = activityEntryStatus(entry);
  const detailParts: string[] = [];
  let sources: readonly AgentEventSource[] = [];

  if (entry.kind === 'progress' && entry.detail) detailParts.push(entry.detail);
  if (entry.kind === 'tool') {
    if (entry.deviceStep) {
      detailParts.push(t('spActivityStepWaitingForDevice', [entry.deviceStep.deviceName]));
    }
    if (entry.input !== undefined) {
      detailParts.push(`${t('spActivityRequestHeading')}\n${boundedJson(entry.input)}`);
    }
    if (entry.output !== undefined) {
      detailParts.push(`${t('spActivityResultHeading')}\n${formattedJson(entry.output)}`);
    }
    if (entry.error) detailParts.push(entry.error);
    sources = entry.sources ?? [];
  } else if (entry.kind === 'sources') {
    sources = entry.sources;
  } else if (entry.kind === 'artifact') {
    detailParts.push(`${entry.mimeType}${entry.sizeBytes ? `, ${entry.sizeBytes} bytes` : ''}`);
  } else if (entry.kind === 'context') {
    if (entry.beforeTokens !== undefined || entry.afterTokens !== undefined) {
      detailParts.push(`${entry.beforeTokens ?? '?'} → ${entry.afterTokens ?? '?'} tokens`);
    }
  } else if (entry.kind === 'error') {
    detailParts.push(entry.message);
  }

  const hasDetails =
    detailParts.length > 0 ||
    sources.length > 0 ||
    entry.kind === 'artifact' ||
    (entry.kind === 'tool' && Boolean(entry.approval || entry.inputRequest));
  const step = document.createElement(hasDetails ? 'details' : 'div');
  step.className = `sp-agent-step sp-agent-step--${status}`;
  if (
    step instanceof HTMLDetailsElement &&
    (status === 'awaiting-approval' || status === 'awaiting-device')
  ) {
    step.open = true;
  }
  const row = document.createElement(hasDetails ? 'summary' : 'div');
  if (!hasDetails) row.className = 'sp-agent-step__row';
  const icon =
    status === 'running' || status === 'pending'
      ? Loader2
      : status === 'failed' || status === 'cancelled'
        ? CircleX
        : status === 'awaiting-device'
          ? Monitor
          : entry.kind === 'tool'
            ? toolIcon(entry.name)
            : entry.kind === 'sources'
              ? Globe
              : entry.kind === 'artifact'
                ? FileText
                : entry.kind === 'progress' && status === 'completed'
                  ? CircleCheck
                  : Clock;
  row.appendChild(renderIcon(icon, 14, 'sp-agent-step__icon'));
  row.appendChild(el('span', { class: 'sp-agent-step__summary' }, stepRowSummary(entry)));
  if (status === 'cancelled' || status === 'failed') {
    row.appendChild(
      el(
        'span',
        { class: 'sp-agent-step__elapsed' },
        status === 'cancelled' && entry.kind === 'tool' && entry.category === 'computer-use'
          ? t('spBrowserOutcomeUnverified')
          : agentTaskStateLabel(status),
      ),
    );
  }
  const durationMs =
    status === 'completed' || (entry.kind === 'tool' && entry.elapsedMs !== undefined)
      ? stepDurationMs(entry)
      : undefined;
  if (durationMs !== undefined) {
    row.appendChild(el('span', { class: 'sp-agent-step__elapsed' }, formatElapsed(durationMs)));
  }
  if (hasDetails) row.appendChild(renderIcon(ChevronRight, 11));
  step.appendChild(row);
  const frame = entry.kind === 'tool' ? options.screenshotForStep?.(entry.toolCallId) : null;
  if (frame) step.appendChild(frame);

  if (hasDetails) {
    const detail = el('div', { class: 'sp-agent-step__detail' });
    if (detailParts.length > 0)
      detail.appendChild(document.createTextNode(detailParts.join('\n\n')));
    appendActivitySources(detail, sources);
    if (entry.kind === 'artifact') appendArtifactAction(detail, entry);
    if (entry.kind === 'tool') appendApprovalActions(detail, entry, options);
    if (detail.hasChildNodes()) step.appendChild(detail);
    const inputForm =
      entry.kind === 'tool' ? buildConnectorInputForm(entry, options.connectorInput) : null;
    if (inputForm) step.appendChild(inputForm);
  }
  return step;
}

/**
 * A run whose last step went through is an answer, not a failure: steps that failed on the way (a retry,
 * a page that took a second try) are counted in the line, and "Finished with errors" is kept for a run
 * that ended on a failed step.
 */
export function partialRunEndedWell(activity: AgentActivityState): boolean {
  const tools = activity.entries.filter(
    (entry): entry is AgentActivityToolEntry => entry.kind === 'tool',
  );
  return (
    activity.status === 'partial' &&
    tools.some((entry) => entry.status === 'failed') &&
    tools[tools.length - 1]?.status !== 'failed'
  );
}

export function activityStatusLabel(activity: AgentActivityState, elapsedLabel: string): string {
  const tools = activity.entries.filter(
    (entry): entry is AgentActivityToolEntry => entry.kind === 'tool',
  );
  if (tools.some((entry) => entry.inputRequest)) return t('spActivityNeedsInput', [elapsedLabel]);
  if (
    activity.status === 'awaiting-approval' ||
    tools.some((entry) => entry.status === 'awaiting-approval')
  ) {
    return t('spActivityNeedsApproval', [elapsedLabel]);
  }
  const deviceStep = tools.find((entry) => entry.deviceStep)?.deviceStep;
  if (activity.status === 'awaiting-device' || deviceStep) {
    return deviceStep
      ? t('spActivityWaitingForDevice', [deviceStep.deviceName, elapsedLabel])
      : t('spActivityWaitingForDesktop', [elapsedLabel]);
  }
  switch (activity.status) {
    case 'completed':
      return t('spActivityWorkedFor', [elapsedLabel]);
    case 'partial': {
      if (partialRunEndedWell(activity))
        return (
          t('spActivityWorkedFor', [elapsedLabel]) +
          ', ' +
          tPlural(
            'spBrowserFailedAttempts',
            tools.filter((entry) => entry.status === 'failed').length,
          )
        );
      const failedBrowserSteps = tools.filter(
        (entry) => entry.category === 'computer-use' && entry.status === 'failed',
      ).length;
      return failedBrowserSteps
        ? t('spActivityWorkedFor', [elapsedLabel]) +
            ', ' +
            tPlural('spBrowserFailedAttempts', failedBrowserSteps)
        : t('spActivityFinishedWithErrors', [elapsedLabel]);
    }
    case 'failed':
      return t('spActivityFailedAfter', [elapsedLabel]);
    case 'cancelled':
      return t('spActivityCancelledAfter', [elapsedLabel]);
    case 'paused':
      return t('spActivityPausedAfter', [elapsedLabel]);
    default:
      return t('spActivityWorkingFor', [elapsedLabel]);
  }
}

function activityStatusIcon(activity: AgentActivityState, needsUser: boolean): string {
  if (activity.status === 'failed' || activity.status === 'cancelled') return CircleX;
  if (partialRunEndedWell(activity)) return CircleCheck;
  if (activity.status === 'partial') return CircleAlert;
  if (activity.status === 'completed') return CircleCheck;
  if (activity.status === 'awaiting-device') return Monitor;
  if (needsUser || activity.status === 'paused') return Clock;
  return Loader2;
}

const activityClocks = new WeakMap<HTMLElement, { activity: AgentActivityState; steps: string }>();

export function refreshAgentActivityClocks(root: ParentNode, now = Date.now()): void {
  for (const label of root.querySelectorAll<HTMLElement>('.sp-agent-activity__label')) {
    const clock = activityClocks.get(label);
    if (!clock || clock.activity.status !== 'running') continue;
    label.textContent =
      activityStatusLabel(
        clock.activity,
        formatElapsed(Math.max(0, now - clock.activity.startedAtMs)),
      ) + clock.steps;
  }
}

function buildAgentActivityEl(
  storedActivity: AgentActivityState,
  options: BubbleInteractionOptions,
  browserActivity?: AgentActivityState,
  messageStartedAtMs?: number,
  messageDurationMs?: number,
): HTMLElement {
  const settledActivity =
    storedActivity.status === 'completed' ||
    storedActivity.status === 'failed' ||
    storedActivity.status === 'cancelled'
      ? finishAgentActivityLocally(storedActivity, {
          status: storedActivity.status,
          completedAtMs: storedActivity.completedAtMs ?? storedActivity.updatedAtMs,
          overrideTerminal: true,
        })
      : storedActivity;
  const primary = {
    ...settledActivity,
    startedAtMs: Math.min(
      settledActivity.startedAtMs,
      messageStartedAtMs ?? settledActivity.startedAtMs,
    ),
  };
  const browserEntries = new Set(browserActivity?.entries ?? []);
  const activity: AgentActivityState = browserActivity
    ? {
        ...primary,
        startedAtMs: Math.min(primary.startedAtMs, browserActivity.startedAtMs),
        updatedAtMs: Math.max(primary.updatedAtMs, browserActivity.updatedAtMs),
        ...(primary.completedAtMs !== undefined
          ? {
              completedAtMs: Math.max(
                primary.completedAtMs,
                browserActivity.completedAtMs ?? browserActivity.updatedAtMs,
              ),
            }
          : {}),
        ...(primary.status === 'completed' &&
        ['failed', 'cancelled', 'partial'].includes(browserActivity.status)
          ? { status: 'partial' }
          : {}),
        // The person has the page: the run is paused, and its clock stops with it.
        ...(primary.status === 'running' && browserActivity.status === 'paused'
          ? { status: 'paused' }
          : {}),
        entries: [...primary.entries, ...browserActivity.entries].sort(
          (a, b) =>
            ('startedAtMs' in a ? a.startedAtMs : a.emittedAtMs) -
            ('startedAtMs' in b ? b.startedAtMs : b.emittedAtMs),
        ),
      }
    : primary;
  const details = el('details', { class: 'sp-agent-activity', 'data-status': activity.status });
  const summary = document.createElement('summary');
  // A finished message states one duration, the same one its footer states and a restored chat
  // keeps; the entries' own clocks are only for a run that is still going.
  const elapsed =
    activity.status === 'completed' && messageDurationMs !== undefined
      ? messageDurationMs
      : Math.max(
          0,
          (activity.completedAtMs ??
            (activity.status === 'running' ? Date.now() : activity.updatedAtMs)) -
            activity.startedAtMs,
        );
  const needsUser =
    activity.status === 'awaiting-approval' ||
    activity.entries.some(
      (entry) =>
        entry.kind === 'tool' &&
        (entry.status === 'awaiting-approval' || Boolean(entry.inputRequest)),
    );
  summary.appendChild(renderIcon(activityStatusIcon(activity, needsUser), 14));
  if (needsUser || activity.status === 'awaiting-device') details.open = true;
  const stepCount = activity.entries.length
    ? `, ${tPlural('spActivitySteps', activity.entries.length)}`
    : '';
  const label = el(
    'span',
    { class: 'sp-agent-activity__label' },
    `${activityStatusLabel(activity, formatElapsed(elapsed))}${stepCount}`,
  );
  if (activity.status === 'running') activityClocks.set(label, { activity, steps: stepCount });
  summary.appendChild(label);
  summary.appendChild(renderIcon(ChevronRight, 12, 'sp-agent-activity__chevron'));
  details.appendChild(summary);

  const timeline = el('div', { class: 'sp-agent-activity__timeline' });
  for (const item of groupRepeatedSteps(activity.entries)) {
    if (item.kind === 'group') {
      timeline.appendChild(buildGroupedActivityStep(item));
      continue;
    }
    const entry = item.entry;
    timeline.appendChild(
      buildAgentActivityStep(
        entry,
        browserEntries.has(entry) ? { ...options, onResolveApproval: undefined } : options,
      ),
    );
  }
  details.appendChild(timeline);
  return details;
}

export function buildBubbleWithTools(
  msg: ChatMessage,
  options: BubbleInteractionOptions = {},
): HTMLElement {
  const canResolveApproval = (): boolean =>
    msg.streamCancellation === undefined &&
    (msg.cloudAgentRun?.state === undefined ||
      !TERMINAL_AGENT_TASK_STATES.has(msg.cloudAgentRun.state));
  const activityOptions: BubbleInteractionOptions = {
    ...options,
    onResolveApproval:
      options.onResolveApproval && canResolveApproval()
        ? (toolCallId, decision) => {
            if (canResolveApproval()) options.onResolveApproval?.(toolCallId, decision);
          }
        : undefined,
  };
  const hasAgentActivity =
    msg.role === 'assistant' &&
    Boolean(msg.agentActivity || msg.browserActivity || options.browserControls);
  if (!hasAgentActivity) return buildBubble(msg, options);

  const wrapper = document.createElement('div');
  wrapper.className = `sp-msg sp-msg-${msg.role}`;
  wrapper.setAttribute('data-id', msg.id);
  wrapper.appendChild(buildAuthorLabel(msg.role));
  const activityStarts = [
    msg.timestamp,
    ...(msg.agentEvents ?? []).map((event) => event.emittedAtMs),
    ...(msg.browserEvents ?? []).map((event) => event.emittedAtMs),
  ].filter((timestamp) => Number.isFinite(timestamp) && timestamp > 0);
  const messageStartedAtMs = activityStarts.length ? Math.min(...activityStarts) : undefined;

  if (msg.browserActivity && !msg.agentActivity)
    wrapper.appendChild(
      buildAgentActivityEl(
        msg.browserActivity,
        { ...activityOptions, onResolveApproval: undefined },
        undefined,
        messageStartedAtMs,
        msg.streaming ? undefined : msg.durationMs,
      ),
    );
  if (msg.agentActivity)
    wrapper.appendChild(
      buildAgentActivityEl(
        msg.agentActivity,
        activityOptions,
        msg.browserActivity,
        messageStartedAtMs,
        msg.streaming ? undefined : msg.durationMs,
      ),
    );
  if (msg.role === 'assistant' && options.browserControls)
    wrapper.appendChild(options.browserControls);
  const leadingCards = buildInteractiveCardStack(msg, options, true);
  if (leadingCards) wrapper.appendChild(leadingCards);
  const { markers, all } = answerSourceLists(msg);

  const prose = options.artifacts ? options.artifacts.prose(msg.content) : msg.content;
  if (
    shouldRenderTextBubble({
      text: prose,
      streaming: Boolean(msg.streaming),
      interrupted: Boolean(msg.interrupted),
    })
  ) {
    const bubble = el('div', { class: bubbleClass(msg), id: `sp-bubble-${msg.id}` });
    fillAnswerBubble(bubble, prose, markers);
    bubble.hidden = hidesEmptyAnswer(msg, prose, options.artifacts);
    wrapper.appendChild(bubble);
  }
  if (msg.role === 'assistant' && options.artifacts?.cards) {
    wrapper.appendChild(options.artifacts.cards);
  }

  if (options.planReview) wrapper.appendChild(buildAgiWorkPlanReview(msg.id, options.planReview));

  appendAnswerExtras(wrapper, msg, options, all);

  const toolsErrorFooter = buildErrorFooter(
    msg,
    options.onRetry,
    options.onSwitchModel,
    options.quotaRecovery,
  );
  if (toolsErrorFooter) wrapper.appendChild(toolsErrorFooter);
  const toolsInterruptedFooter = buildInterruptedFooter(msg, options.onRetry);
  if (toolsInterruptedFooter) wrapper.appendChild(toolsInterruptedFooter);

  const toolsReceipt = buildRouteReceipt(msg);
  if (toolsReceipt) wrapper.appendChild(toolsReceipt);
  wrapper.appendChild(buildActionRow(msg, options, () => msg.content));
  return wrapper;
}

export type SiteGrantScope = 'read' | 'act';
export type SiteGrantChoice = 'once' | 'always' | 'decline';

export function buildSiteGrantCard(options: {
  host: string;
  scope: SiteGrantScope;
  /** Offer "Allow for this task". Off where a one-time grant would not let the task run. */
  allowOnce?: boolean;
  /** Offer "Always allow on this site", which approves the site and keeps the answer. */
  allowAlways?: boolean;
  /** Chrome has not granted this site yet, so an Allow choice is followed by Chrome's own prompt. */
  chromeWillAsk?: boolean;
  /** Why the site needs its own approval when where it was loaded from is private or unknown. */
  addressNote?: string;
  onDecide: (choice: SiteGrantChoice) => void;
}): HTMLElement {
  const allowOnce = options.allowOnce !== false;
  const allowAlways = options.allowAlways ?? options.scope === 'act';
  const titleId = `sp-browser-grant-${crypto.randomUUID()}`;
  const card = document.createElement('div');
  card.className = 'sp-agent-approval sp-browser-grant';
  card.tabIndex = -1;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-labelledby', titleId);
  const title = document.createElement('div');
  title.className = 'sp-agent-approval__summary';
  title.id = titleId;
  title.textContent =
    options.scope === 'act'
      ? t('spBrowserAccessTitle', [options.host])
      : t('spBrowserReadTitle', [options.host]);
  const body = document.createElement('div');
  body.className = 'sp-browser-grant__body';
  // What the person agrees to always comes first; where the page was loaded from is added to it.
  const agreement =
    options.scope === 'act' ? t('spBrowserAccessActBody') : t('spBrowserAccessReadBody');
  const scopeBody = [
    agreement,
    options.addressNote,
    allowOnce ? t('spBrowserAccessOnceLasts') : undefined,
  ]
    .filter(Boolean)
    .join(' ');
  // The one step that is not this card is named on it, so Chrome's prompt is expected, not a surprise.
  body.textContent = options.chromeWillAsk
    ? `${scopeBody} ${t('spBrowserAccessChromeNext')}`
    : scopeBody;
  const actions = document.createElement('div');
  actions.className = 'sp-agent-approval__actions';
  const choices: Array<[SiteGrantChoice, string, boolean]> = [
    ...(allowOnce
      ? [['once', t('spBrowserAccessOnce'), true] as [SiteGrantChoice, string, boolean]]
      : []),
    ...(allowAlways
      ? [['always', t('spBrowserAccessAlways'), !allowOnce] as [SiteGrantChoice, string, boolean]]
      : []),
    ['decline', t('spBrowserAccessDecline'), false],
  ];
  let decided = false;
  const grantButtons: HTMLButtonElement[] = [];
  for (const [choice, label, primary] of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `sp-agent-approval__button${primary ? ' sp-agent-approval__button--approve' : ''}`;
    button.textContent = label;
    if (choice !== 'decline') grantButtons.push(button);
    button.addEventListener('click', () => {
      if (choice !== 'decline' && !armed()) return;
      decided = true;
      for (const peer of actions.querySelectorAll('button')) peer.disabled = true;
      // The buttons wait on Chrome's prompt now; the card says where the answer goes.
      if (choice !== 'decline' && options.chromeWillAsk)
        body.textContent = t('spBrowserAccessChromeAsking');
      options.onDecide(choice);
    });
    actions.appendChild(button);
  }
  const armed = armGrantButtons(grantButtons, () => decided);
  card.append(
    approvalHead(options.scope === 'act' ? MousePointerClick : ScanText, title),
    body,
    actions,
  );
  return card;
}

function approvalHead(icon: string, title: HTMLElement): HTMLElement {
  const head = document.createElement('div');
  head.className = 'sp-approval-head';
  const tile = document.createElement('span');
  tile.className = 'sp-tile';
  tile.dataset['tone'] = 'accent';
  tile.appendChild(renderIcon(icon, 17));
  head.append(tile, title);
  return head;
}

export function buildHistorySearchCard(options: {
  query: string;
  days: number;
  onDecide: (allow: boolean) => void;
}): HTMLElement {
  const titleId = `sp-history-search-${crypto.randomUUID()}`;
  const card = document.createElement('div');
  card.className = 'sp-agent-approval sp-browser-grant';
  card.tabIndex = -1;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-labelledby', titleId);
  const title = document.createElement('div');
  title.className = 'sp-agent-approval__summary';
  title.id = titleId;
  title.textContent = t('spHistorySearchTitle');
  const scope = document.createElement('div');
  scope.className = 'sp-browser-grant__goal';
  scope.textContent = tPlural('spHistorySearchScope', options.days, [options.query]);
  const body = document.createElement('div');
  body.className = 'sp-browser-grant__body';
  body.textContent = t('spHistorySearchBody');
  const actions = document.createElement('div');
  actions.className = 'sp-agent-approval__actions';
  const choices: Array<[boolean, string]> = [
    [true, t('spHistorySearchAllow')],
    [false, t('spBrowserAccessDecline')],
  ];
  let decided = false;
  const grantButtons: HTMLButtonElement[] = [];
  for (const [allow, label] of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `sp-agent-approval__button${allow ? ' sp-agent-approval__button--approve' : ''}`;
    button.textContent = label;
    if (allow) grantButtons.push(button);
    button.addEventListener('click', () => {
      if (allow && !armed()) return;
      decided = true;
      for (const peer of actions.querySelectorAll('button')) peer.disabled = true;
      options.onDecide(allow);
    });
    actions.appendChild(button);
  }
  const armed = armGrantButtons(grantButtons, () => decided);
  card.append(approvalHead(History, title), scope, body, actions);
  return card;
}

export function buildBrowserTaskStartCard(options: {
  goal: string;
  onDecide: (start: boolean) => void;
}): HTMLElement {
  const titleId = `sp-browser-task-start-${crypto.randomUUID()}`;
  const card = document.createElement('div');
  card.className = 'sp-agent-approval sp-browser-grant';
  card.tabIndex = -1;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-labelledby', titleId);
  const title = document.createElement('div');
  title.className = 'sp-agent-approval__summary';
  title.id = titleId;
  title.textContent = t('spBrowserTaskStartTitle');
  const goal = document.createElement('div');
  goal.className = 'sp-browser-grant__goal';
  goal.textContent = options.goal;
  const actions = document.createElement('div');
  actions.className = 'sp-agent-approval__actions';
  const choices: Array<[boolean, string]> = [
    [true, t('spBrowserTaskStartAction')],
    [false, t('spBrowserAccessDecline')],
  ];
  let decided = false;
  const grantButtons: HTMLButtonElement[] = [];
  for (const [start, label] of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `sp-agent-approval__button${start ? ' sp-agent-approval__button--approve' : ''}`;
    button.textContent = label;
    if (start) grantButtons.push(button);
    button.addEventListener('click', () => {
      if (start && !armed()) return;
      decided = true;
      for (const peer of actions.querySelectorAll('button')) peer.disabled = true;
      options.onDecide(start);
    });
    actions.appendChild(button);
  }
  const armed = armGrantButtons(grantButtons, () => decided);
  card.append(approvalHead(MousePointerClick, title), goal, actions);
  return card;
}

export interface BrowserTurnControls {
  element: HTMLElement;
  cards: HTMLElement;
  setRunning(running: boolean): void;
  setPaused(reason: string | null, continueSite?: string): void;
  /** The task waits for a free slot: the line says so in the turn, and there is nothing to take over yet. */
  setQueued(label: string | null): void;
  setScreenshot(dataUrl: string, toolCallId?: string): void;
  screenshotForStep(toolCallId: string): HTMLElement | null;
  screenshotGallery: HTMLElement;
  readonly screenshots: readonly BrowserReviewFrame[];
  setError(message: string): void;
  focusPrimary(): void;
}

export function buildBrowserTurnControls(handlers: {
  onTakeOver: () => Promise<boolean>;
  onHandBack: () => Promise<boolean>;
}): BrowserTurnControls {
  const element = document.createElement('div');
  element.className = 'sp-browser-turn';
  const cards = document.createElement('div');
  cards.className = 'sp-browser-turn';
  const bar = document.createElement('div');
  bar.className = 'sp-browser-turn__bar';
  bar.hidden = true;
  const notice = document.createElement('div');
  notice.className = 'sp-browser-turn__notice';
  notice.setAttribute('role', 'status');
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sp-cu-takeover-btn';
  const error = document.createElement('div');
  error.className = 'sp-browser-turn__error';
  error.setAttribute('role', 'alert');
  const shot = document.createElement('div');
  const frames: BrowserReviewFrame[] = [];
  let selected = 0;
  const preview = el('div');
  const previous = el('button', { type: 'button', 'aria-label': t('spPreviousScreenshot') }, '‹');
  const next = el('button', { type: 'button', 'aria-label': t('spNextScreenshot') }, '›');
  const position = el('span', { 'aria-live': 'polite' });
  const navigation = el('div', { class: 'sp-browser-frames-nav' }, previous, position, next);
  shot.className = 'sp-browser-frames';
  shot.hidden = true;
  shot.append(preview, navigation);
  const showFrame = () => {
    const label = t('spScreenshotPosition', [String(selected + 1), String(frames.length)]);
    position.textContent = label;
    const img = el('img', { src: frames[selected]!.dataUrl, alt: label });
    preview.replaceChildren(buildImageViewerButton(img, 'sp-cu-screenshot'));
    previous.disabled = selected === 0;
    next.disabled = selected === frames.length - 1;
  };
  previous.onclick = () => {
    if (selected > 0) {
      selected--;
      showFrame();
    }
  };
  next.onclick = () => {
    if (selected + 1 < frames.length) {
      selected++;
      showFrame();
    }
  };
  bar.append(notice, toggle);
  element.append(bar, error, cards, shot);
  let paused = false;
  // Set while the task waits because the tab moved to another site: one line, one button.
  let continueSite: string | undefined;
  let queuedLabel: string | null = null;
  const render = (): void => {
    toggle.hidden = queuedLabel !== null;
    toggle.textContent = paused
      ? continueSite
        ? t('spBrowserContinueOnSite', [continueSite])
        : t('spBrowserHandBack')
      : t('spBrowserTakeOver');
    toggle.title = paused
      ? t('spBrowserHandBackTitle')
      : t('spBrowserTakeOverTitle', [USER_TAKEOVER_MAX_MINUTES]);
  };
  toggle.addEventListener('click', () => {
    toggle.disabled = true;
    error.textContent = '';
    const wasPaused = paused;
    void (wasPaused ? handlers.onHandBack() : handlers.onTakeOver()).then((ok) => {
      toggle.disabled = false;
      if (!ok)
        error.textContent = wasPaused ? t('spBrowserHandBackFailed') : t('spBrowserTakeOverFailed');
    });
  });
  render();
  return {
    element,
    cards,
    screenshotGallery: shot,
    screenshots: frames,
    setRunning(running) {
      bar.hidden = !running;
      if (!running) {
        paused = false;
        continueSite = undefined;
        queuedLabel = null;
        notice.textContent = '';
        render();
      }
    },
    setQueued(label) {
      queuedLabel = label;
      if (!paused) notice.textContent = label ?? '';
      render();
    },
    setPaused(reason, site) {
      paused = reason !== null;
      continueSite = paused ? site : undefined;
      notice.textContent =
        reason === null ? '' : continueSite ? reason : t('spBrowserPausedNotice', [reason]);
      render();
      if (paused) toggle.focus();
    },
    screenshotForStep(toolCallId) {
      const index = frames.findIndex((frame) => frame.toolCallId === toolCallId);
      if (index < 0) return null;
      const label = t('spScreenshotPosition', [String(index + 1), String(frames.length)]);
      return buildImageViewerButton(
        el('img', { src: frames[index]!.dataUrl, alt: label, loading: 'lazy' }),
        'sp-cu-screenshot',
      );
    },
    setScreenshot(dataUrl, toolCallId) {
      if (!isReviewImage(dataUrl) || frames[frames.length - 1]?.dataUrl === dataUrl) return;
      const followLatest = !frames.length || selected === frames.length - 1;
      frames.push({ dataUrl, toolCallId });
      if (frames.length > MAX_REVIEW_FRAMES) {
        frames.shift();
        selected = Math.max(0, selected - 1);
      }
      if (followLatest) selected = frames.length - 1;
      shot.hidden = false;
      showFrame();
    },
    setError(message) {
      error.textContent = message;
    },
    focusPrimary() {
      toggle.focus();
    },
  };
}
