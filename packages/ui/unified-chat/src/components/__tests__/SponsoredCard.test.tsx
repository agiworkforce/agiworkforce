import { createRef } from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  SPONSORED_REPORT_REASONS,
  SponsoredCard,
  sponsoredAskDraft,
  type SponsoredCardAd,
  type SponsoredCardProps,
  type SponsoredCardView,
} from '../SponsoredCard';

const LOCALES_DIR = resolve(import.meta.dirname, '../../../../i18n/locales');

interface Tree {
  [key: string]: string | Tree;
}

function readLocale(locale: string): Tree {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, locale, 'ads.json'), 'utf8')) as Tree;
}

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((out, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string'
      ? { ...out, [path]: value }
      : { ...out, ...flatten(value, path) };
  }, {});
}

const NEWLINE_OR_EM_DASH = new RegExp(`\\n|${String.fromCodePoint(0x2014)}`);
const en = readLocale('en');
const enFlat = flatten(en);
const text = (key: string, values: Record<string, string> = {}): string =>
  (enFlat[key] ?? `missing ${key}`).replace(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => values[name] ?? '',
  );

const AD: SponsoredCardAd = {
  advertiser: 'Acme Notes',
  title: 'Notes that sync everywhere',
  body: 'Capture ideas on any device and find them again in seconds.',
  ctaLabel: 'Try Acme Notes',
  href: '/partners/acme-notes',
};

function handlers() {
  return {
    onCta: vi.fn(),
    onHide: vi.fn(),
    onUndoHide: vi.fn(),
    onOpenReport: vi.fn(),
    onReport: vi.fn(),
    onOpenWhy: vi.fn(),
    onCloseView: vi.fn(),
    onAsk: vi.fn(),
    onOpenControls: vi.fn(),
  };
}

function renderCard(view: SponsoredCardView = 'default', extra: Partial<SponsoredCardProps> = {}) {
  const props = handlers();
  const utils = render(<SponsoredCard ad={AD} view={view} {...props} {...extra} />);
  return { props, ...utils };
}

function openMenu() {
  fireEvent.click(screen.getByRole('button', { name: text('menu.label') }));
  return screen.getByRole('menu');
}

describe('SponsoredCard default view', () => {
  it('labels the ad Sponsored beside the advertiser, as a named region', () => {
    renderCard();
    const card = screen.getByRole('region', {
      name: text('regionLabel', { advertiser: AD.advertiser }),
    });
    expect(within(card).getByText(text('label'))).toBeTruthy();
    expect(within(card).getByText(AD.advertiser)).toBeTruthy();
    expect(within(card).getByText(AD.title)).toBeTruthy();
    expect(within(card).getByText(AD.body)).toBeTruthy();
  });

  it('offers one clear action, a real same-origin link, and never blocks the navigation', () => {
    const { props } = renderCard();
    const link = screen.getByRole('link', { name: AD.ctaLabel });
    expect(link.getAttribute('href')).toBe(AD.href);
    const notPrevented = fireEvent.click(link);
    expect(props.onCta).toHaveBeenCalledOnce();
    expect(notPrevented).toBe(true);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('renders nothing for a call to action that leaves this origin', () => {
    for (const href of [
      'https://example.com/a',
      '//example.com/a',
      '/\\example.com',
      '/a\tb',
      'a/b',
    ]) {
      const { container, unmount } = render(<SponsoredCard ad={{ ...AD, href }} {...handlers()} />);
      expect(container.firstChild).toBeNull();
      unmount();
    }
  });

  it('draws an image only from a same-origin path, and as decoration', () => {
    const { container, rerender } = renderCard('default', {
      ad: { ...AD, imageUrl: '/ads/acme.png' },
    });
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/ads/acme.png');
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('');
    rerender(
      <SponsoredCard ad={{ ...AD, imageUrl: 'https://example.com/a.png' }} {...handlers()} />,
    );
    expect(container.querySelector('img')).toBeNull();
  });

  it('forwards its ref to the region so a slot can observe it', () => {
    const ref = createRef<HTMLElement>();
    render(<SponsoredCard ref={ref} ad={AD} {...handlers()} />);
    expect(ref.current?.tagName).toBe('SECTION');
    expect(ref.current).toBe(screen.getByTestId('sponsored-card'));
  });
});

describe('SponsoredCard menu', () => {
  it('lists the five actions in order and runs each once, closing the menu', () => {
    const { props } = renderCard();
    const expected: Array<[string, keyof typeof props]> = [
      ['menu.hide', 'onHide'],
      ['menu.report', 'onOpenReport'],
      ['menu.why', 'onOpenWhy'],
      ['menu.ask', 'onAsk'],
      ['menu.controls', 'onOpenControls'],
    ];
    expect(
      within(openMenu())
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(expected.map(([key]) => text(key)));
    for (const [key, handler] of expected) {
      if (!screen.queryByRole('menu')) openMenu();
      fireEvent.click(screen.getByRole('menuitem', { name: text(key) }));
      expect(props[handler]).toHaveBeenCalledOnce();
      expect(screen.queryByRole('menu')).toBeNull();
    }
  });

  it('is operable by keyboard: arrows move, Escape closes and returns focus to the trigger', () => {
    renderCard();
    const trigger = screen.getByRole('button', { name: text('menu.label') });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on a press outside the card', () => {
    renderCard();
    openMenu();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('SponsoredCard hidden view', () => {
  it('is one line, the notice and Undo, and Undo runs the callback', () => {
    const { props } = renderCard('hidden');
    const card = screen.getByTestId('sponsored-card');
    expect(card.textContent).toBe(`${text('hidden.notice')}${text('hidden.undo')}`);
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(text('hidden.undo')) }));
    expect(props.onUndoHide).toHaveBeenCalledOnce();
  });

  it('moves focus to Undo when the ad is hidden, and back to the menu when it returns', () => {
    const props = handlers();
    const { rerender } = render(<SponsoredCard ad={AD} view="default" {...props} />);
    rerender(<SponsoredCard ad={AD} view="hidden" {...props} />);
    const undo = screen.getByRole('button', { name: new RegExp(text('hidden.undo')) });
    expect(document.activeElement).toBe(undo);
    rerender(<SponsoredCard ad={AD} view="default" {...props} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: text('menu.label') }));
  });
});

describe('SponsoredCard report view', () => {
  it('lists the six reasons in order and reports the one picked', () => {
    const { props } = renderCard('report');
    const group = screen.getByRole('group', { name: text('report.title') });
    expect(
      within(group)
        .getAllByRole('button')
        .slice(0, 6)
        .map((button) => button.textContent),
    ).toEqual(SPONSORED_REPORT_REASONS.map((reason) => text(`report.reasons.${reason}`)));
    fireEvent.click(within(group).getByRole('button', { name: text('report.reasons.irrelevant') }));
    expect(props.onReport).toHaveBeenCalledExactlyOnceWith('irrelevant');
  });

  it('moves focus to the first reason, can be cancelled, and Escape leaves it', () => {
    const props = handlers();
    const { rerender } = render(<SponsoredCard ad={AD} view="default" {...props} />);
    rerender(<SponsoredCard ad={AD} view="report" {...props} />);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: text('report.reasons.misleading') }),
    );
    fireEvent.click(screen.getByRole('button', { name: text('cancel') }));
    expect(props.onCloseView).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(props.onCloseView).toHaveBeenCalledTimes(2);
  });

  it('thanks the person in one line and puts focus on it', () => {
    const props = handlers();
    const { rerender } = render(<SponsoredCard ad={AD} view="report" {...props} />);
    rerender(<SponsoredCard ad={AD} view="reported" {...props} />);
    const thanks = screen.getByRole('status');
    expect(thanks.textContent).toBe(text('report.thanks'));
    expect(document.activeElement).toBe(thanks);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('SponsoredCard why view', () => {
  it('names the matched topic and says ads never change answers, keeping the Sponsored label', () => {
    const { props } = renderCard('why', { topic: 'travel' });
    const group = screen.getByRole('group', { name: text('why.title') });
    expect(
      within(group).getByText(text('why.matched', { topic: text('topics.travel') })),
    ).toBeTruthy();
    expect(within(group).getByText(text('why.neverChangesAnswers'))).toBeTruthy();
    expect(screen.getByText(text('label'))).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: text('close') }));
    expect(props.onCloseView).toHaveBeenCalledOnce();
  });

  it('shows a label for every topic key in the catalogue', () => {
    for (const topic of Object.keys(en['topics'] as Tree)) {
      const { unmount } = renderCard('why', { topic });
      expect(
        screen.getByText(text('why.matched', { topic: text(`topics.${topic}`) })),
      ).toBeTruthy();
      unmount();
    }
  });

  it('leaves the topic line out when there is none, and takes focus on open', () => {
    const props = handlers();
    const { rerender } = render(<SponsoredCard ad={AD} view="default" {...props} />);
    rerender(<SponsoredCard ad={AD} view="why" {...props} />);
    expect(screen.queryByText(/Matched topic/)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('group', { name: text('why.title') }));
  });
});

describe('SponsoredCard copy', () => {
  it('uses the same words as the English catalogue', () => {
    expect(SPONSORED_REPORT_REASONS).toEqual(
      Object.keys((en['report'] as Tree)['reasons'] as Tree),
    );
    expect(sponsoredAskDraft(AD)).toBe(
      text('askDraft', { title: AD.title, advertiser: AD.advertiser }),
    );
  });

  it('keeps every English notice to one short line', () => {
    const longAllowed = new Set(['controls.delete.confirmBody']);
    for (const [key, value] of Object.entries(enFlat)) {
      expect(value, key).not.toMatch(/\n/);
      if (!longAllowed.has(key)) expect(value.length, key).toBeLessThanOrEqual(70);
    }
  });

  it('keeps placeholders and punctuation rules identical in all 12 locales', () => {
    const locales = readdirSync(LOCALES_DIR);
    expect(locales).toHaveLength(12);
    const placeholders = (value: string) => (value.match(/\{\{\w+\}\}/g) ?? []).sort();
    for (const locale of locales) {
      const flat = flatten(readLocale(locale));
      expect(Object.keys(flat).sort(), locale).toEqual(Object.keys(enFlat).sort());
      for (const [key, value] of Object.entries(flat)) {
        expect(placeholders(value), `${locale} ${key}`).toEqual(placeholders(enFlat[key] ?? ''));
        expect(value, `${locale} ${key}`).not.toMatch(NEWLINE_OR_EM_DASH);
        if (locale !== 'en') expect(value.trim(), `${locale} ${key}`).not.toBe('');
      }
    }
  });
});
