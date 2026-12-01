import { afterEach, describe, expect, it } from 'vitest';
import { collectServedHeadMetadata, removeOrphanedHeadMetadata } from '../orphaned-head-metadata';

function add(tag: string, attributes: Record<string, string>, text?: string): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  if (text) element.textContent = text;
  document.head.appendChild(element);
  return element;
}

function markOwnedByReact(element: Element): Element {
  Object.assign(element, { __reactFiber$test: {} });
  return element;
}

function served() {
  return {
    charset: add('meta', { charset: 'utf-8' }),
    title: add('title', {}, 'Blog'),
    description: add('meta', { name: 'description', content: 'Old page' }),
    canonical: add('link', { rel: 'canonical', href: 'https://example.test/blog' }),
    stylesheet: add('link', { rel: 'stylesheet', href: '/a.css' }),
    preload: add('link', { rel: 'preload', href: '/font.woff2', as: 'font' }),
  };
}

afterEach(() => {
  document.head.replaceChildren();
});

describe('removeOrphanedHeadMetadata', () => {
  it('removes the served metadata React never owned once the next page has rendered its own', () => {
    const old = served();
    const tags = collectServedHeadMetadata(document.head);
    const next = [
      markOwnedByReact(add('title', {}, 'Guide')),
      markOwnedByReact(add('link', { rel: 'canonical', href: 'https://example.test/guide' })),
    ];

    expect(removeOrphanedHeadMetadata(document.head, tags)).toBe(3);

    for (const gone of [old.title, old.description, old.canonical])
      expect(gone.isConnected).toBe(false);
    for (const kept of [old.charset, old.stylesheet, old.preload, ...next]) {
      expect(kept.isConnected).toBe(true);
    }
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
  });

  it('leaves served tags that React hydrated or adopted for React to remove', () => {
    const old = served();
    markOwnedByReact(old.title);
    markOwnedByReact(old.canonical);
    const tags = collectServedHeadMetadata(document.head);

    expect(removeOrphanedHeadMetadata(document.head, tags)).toBe(1);
    expect(old.title.isConnected).toBe(true);
    expect(old.canonical.isConnected).toBe(true);
    expect(old.description.isConnected).toBe(false);
  });

  it('never removes a tag the server did not send', () => {
    const tags = collectServedHeadMetadata(document.head);
    markOwnedByReact(add('title', {}, 'Guide'));
    const added = add('meta', { name: 'theme-color', content: '#000' });

    expect(removeOrphanedHeadMetadata(document.head, tags)).toBe(0);
    expect(added.isConnected).toBe(true);
  });

  it('removes nothing until a head tag carries React ownership, so an uncommitted head or a changed marker fails closed', () => {
    const old = served();
    const tags = collectServedHeadMetadata(document.head);
    add('title', {}, 'Guide');

    expect(removeOrphanedHeadMetadata(document.head, tags)).toBeNull();
    expect(old.title.isConnected).toBe(true);
    expect(old.canonical.isConnected).toBe(true);
    expect(tags.size).toBeGreaterThan(0);
  });
});
