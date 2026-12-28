import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConversationPreview } from '../components/ConversationPreview';
import { DeskConversations } from '../components/DeskConversations';
import { DeskLiveConversations } from '../components/DeskLiveConversations';
import { DeskMetrics } from '../components/DeskMetrics';
import { DeskReview } from '../components/DeskReview';

afterEach(() => vi.unstubAllGlobals());

describe('a part of the desk that could not load', () => {
  it.each<[string, ReactElement]>([
    ['All conversations', <DeskConversations key="1" onOpenCase={vi.fn()} />],
    ['With the assistant now', <DeskLiveConversations key="2" onOpenCase={vi.fn()} />],
    ['Review', <DeskReview key="3" onOpenCase={vi.fn()} />],
    ['Metrics', <DeskMetrics key="4" />],
    ['One conversation', <ConversationPreview key="5" conversationId="c" onClose={vi.fn()} />],
  ])('%s can be read again', async (_name, part) => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}>{part}</QueryClientProvider>);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
