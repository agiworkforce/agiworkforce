import { describe, expect, it } from 'vitest';

import Page, { metadata } from '../page';
import { WebChatRoot } from '@/features/chat/components/WebChatRoot';

describe('deep links into a new chat', () => {
  it('opens an ordinary new chat, with nothing chosen, whatever address led here', () => {
    const element = Page() as { type: unknown; props: Record<string, unknown> };
    expect(element.type).toBe(WebChatRoot);
    expect(element.props).toEqual({});
  });
});

describe('the new chat tab title', () => {
  it('names the product, as the open chat will once it loads, not the marketing tagline', () => {
    expect(metadata.title).toEqual({ absolute: 'AGI' });
  });
});
