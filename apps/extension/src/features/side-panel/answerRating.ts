import {
  RESPONSE_RATING_COMMENT_MAX_CHARS,
  RESPONSE_RATING_REASONS,
  RESPONSE_RATING_REASON_LABELS,
  RESPONSE_RATING_SHARING_NOTE,
  type ResponseRating,
  type ResponseRatingReason,
} from '@agiworkforce/cloud-contracts';
import { renderIcon, ThumbsDown, ThumbsUp } from '../../assets/icons';
import { t } from '../../i18n';
import { el } from './dom';
import type { SidePanelChatMessage } from './chat-state';

export interface ResponseRatingDetails {
  reason?: ResponseRatingReason;
  comment?: string;
}

/**
 * The panel's side of answer ratings. `ratingFor` is the saved state, so a re-rendered bubble shows
 * the rating it had; `rate` sends (or with `null`, removes) a rating and rejects with a message the
 * control can show.
 */
export interface AnswerRatingBinding {
  canRate(message: SidePanelChatMessage): boolean;
  ratingFor(message: SidePanelChatMessage): ResponseRating | null;
  rate(
    message: SidePanelChatMessage,
    rating: ResponseRating | null,
    details?: ResponseRatingDetails,
  ): Promise<void>;
}

function setPressed(button: HTMLButtonElement, pressed: boolean, label: string): void {
  const current = pressed ? t('spRateRemove') : label;
  button.setAttribute('aria-pressed', String(pressed));
  button.setAttribute('aria-label', current);
  button.title = current;
  button.classList.toggle('rated', pressed);
}

function buildDetailsForm(
  onSubmit: (details: ResponseRatingDetails) => Promise<void>,
  onClose: () => void,
): HTMLFormElement {
  const form = el('form', { class: 'sp-rating-details', 'aria-label': t('spRateDetailsTitle') });
  const legend = el('p', { class: 'sp-rating-details__title' }, t('spRateDetailsTitle'));
  const reasons = el('div', { class: 'sp-rating-details__reasons', role: 'group' });
  let reason: ResponseRatingReason | undefined;
  const chips = RESPONSE_RATING_REASONS.map((value) => {
    const chip = el(
      'button',
      { class: 'sp-rating-chip', type: 'button', 'aria-pressed': 'false' },
      RESPONSE_RATING_REASON_LABELS[value],
    );
    chip.addEventListener('click', () => {
      reason = reason === value ? undefined : value;
      for (const [other, node] of chips)
        node.setAttribute('aria-pressed', String(other === reason));
    });
    reasons.appendChild(chip);
    return [value, chip] as const;
  });
  const comment = el('textarea', {
    class: 'sp-rating-details__comment',
    rows: '2',
    maxlength: String(RESPONSE_RATING_COMMENT_MAX_CHARS),
    placeholder: t('spRateCommentPlaceholder'),
    'aria-label': t('spRateCommentPlaceholder'),
  });
  const note = el('p', { class: 'sp-rating-details__note' }, RESPONSE_RATING_SHARING_NOTE);
  const status = el('p', { class: 'sp-rating-details__status', role: 'status' });
  const send = el('button', { class: 'sp-rating-details__send', type: 'submit' }, t('spRateSend'));
  const close = el(
    'button',
    { class: 'sp-rating-details__close', type: 'button' },
    t('spRateClose'),
  );
  close.addEventListener('click', onClose);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = comment.value.trim();
    if (!reason && !text) {
      onClose();
      return;
    }
    send.disabled = true;
    status.textContent = '';
    void onSubmit({ ...(reason ? { reason } : {}), ...(text ? { comment: text } : {}) }).then(
      () => {
        status.textContent = t('spRateThanks');
        setTimeout(onClose, 1200);
      },
      (error: unknown) => {
        send.disabled = false;
        status.textContent = error instanceof Error ? error.message : t('spRateFailed');
      },
    );
  });
  form.append(
    legend,
    reasons,
    comment,
    note,
    el('div', { class: 'sp-rating-details__actions' }, close, send),
    status,
  );
  return form;
}

/** Good and Bad response buttons for one finished answer, plus the reason form a Bad opens. */
export function buildAnswerRating(
  message: SidePanelChatMessage,
  binding: AnswerRatingBinding,
): HTMLElement {
  const control = el('span', { class: 'sp-rating' });
  const up = el('button', { class: 'sp-copy-btn sp-rate-btn', type: 'button' });
  up.appendChild(renderIcon(ThumbsUp, 11));
  const down = el('button', { class: 'sp-copy-btn sp-rate-btn', type: 'button' });
  down.appendChild(renderIcon(ThumbsDown, 11));
  const status = el('span', { class: 'sp-copy-status', role: 'status' });
  let current = binding.ratingFor(message);
  let details: HTMLFormElement | null = null;
  let latest = 0;
  const paint = (): void => {
    setPressed(up, current === 'up', t('spRateGood'));
    setPressed(down, current === 'down', t('spRateBad'));
  };
  const closeDetails = (): void => {
    details?.remove();
    details = null;
  };
  const choose = (rating: ResponseRating): void => {
    const previous = current;
    const next = current === rating ? null : rating;
    const action = ++latest;
    current = next;
    status.textContent = '';
    paint();
    closeDetails();
    if (next === 'down') {
      details = buildDetailsForm((chosen) => binding.rate(message, 'down', chosen), closeDetails);
      control.after(details);
      details.querySelector<HTMLButtonElement>('.sp-rating-chip')?.focus();
    }
    void binding.rate(message, next).catch((error: unknown) => {
      if (action !== latest) return;
      current = previous;
      paint();
      closeDetails();
      status.textContent = error instanceof Error ? error.message : t('spRateFailed');
    });
  };
  up.addEventListener('click', () => choose('up'));
  down.addEventListener('click', () => choose('down'));
  paint();
  control.append(up, down, status);
  return control;
}
