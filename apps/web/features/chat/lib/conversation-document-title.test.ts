import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_PAGE_TITLE_METADATA,
  NEW_CHAT_METADATA,
  conversationDocumentTitle,
} from './conversation-document-title';

describe('in-app tab titles', () => {
  it('titles a chat with its name and the product, and a new chat with the product alone', () => {
    expect(conversationDocumentTitle('Trip plan', true)).toBe('Trip plan · AGI');
    expect(conversationDocumentTitle(null, false)).toBe('AGI');
    expect(NEW_CHAT_METADATA.title).toEqual({ absolute: 'AGI' });
  });

  it('gives every page under the app the same format as a chat', () => {
    expect(APP_PAGE_TITLE_METADATA.title).toEqual({ template: '%s · AGI', default: 'AGI' });
  });

  it('is the metadata the signed-in app layout exports, so Library and Study do not inherit the public site format', () => {
    const layout = readFileSync(path.join(process.cwd(), 'app/chat/layout.tsx'), 'utf8');
    expect(layout).toMatch(/export const metadata = APP_PAGE_TITLE_METADATA;/u);
  });
});
