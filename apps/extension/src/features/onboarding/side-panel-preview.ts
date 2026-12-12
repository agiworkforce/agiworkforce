import { ArrowUp, Clock, Ellipsis, FilePen, Globe, renderIcon } from '../../assets/icons';
import { t } from '../../i18n';
import { el } from '../side-panel/dom';

export function buildSidePanelPreview(prompt: string): HTMLElement {
  return el(
    'figure',
    { class: 'wl-preview', role: 'img', 'aria-label': t('welcomePreviewLabel') },
    el(
      'div',
      { class: 'wl-pv-header' },
      el('span', { class: 'wl-pv-title' }, t('welcomePreviewPageTitle')),
      el(
        'span',
        { class: 'wl-pv-tools' },
        renderIcon(Clock, 18),
        renderIcon(FilePen, 18),
        renderIcon(Ellipsis, 18),
      ),
    ),
    el(
      'div',
      { class: 'wl-pv-messages' },
      el(
        'div',
        { class: 'wl-pv-turn' },
        el(
          'span',
          { class: 'wl-pv-chip' },
          renderIcon(Globe, 14),
          el('span', {}, t('welcomePreviewPageTitle')),
        ),
        el('p', { class: 'wl-pv-user' }, prompt),
      ),
      el(
        'div',
        { class: 'wl-pv-reply' },
        el('p', {}, t('welcomePreviewReplyIntro')),
        el(
          'ul',
          {},
          el('li', {}, t('welcomePreviewReplyPoint1')),
          el('li', {}, t('welcomePreviewReplyPoint2')),
          el('li', {}, t('welcomePreviewReplyPoint3')),
        ),
      ),
    ),
    el(
      'div',
      { class: 'wl-pv-composer' },
      el('span', { class: 'wl-pv-placeholder' }, t('spComposerPlaceholder')),
      el('span', { class: 'wl-pv-send' }, renderIcon(ArrowUp, 16)),
    ),
  );
}
