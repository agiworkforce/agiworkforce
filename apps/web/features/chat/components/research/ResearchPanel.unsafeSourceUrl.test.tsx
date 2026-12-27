import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ResearchPanel, SourcesControl } from './ResearchPanel';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { sourceFaviconPathFor } from '@agiworkforce/unified-chat/message-sources';

const CONVERSATION_ID = 'conv-research-unsafe-urls';
const SAFE_URL = 'https://example.org/report?id=7';

beforeEach(() => {
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
  useResearchPanelStore.setState({ panelOpen: false });
});

describe('ResearchPanel · source urls that are not http(s)', () => {
  it('renders a javascript:, data: or host-less source as plain text with no link and no favicon', async () => {
    useResearchPanelStore.getState().openPanel(
      CONVERSATION_ID,
      'msg-unsafe',
      [
        {
          url: 'javascript:alert(document.cookie)',
          title: 'Script source',
          favicon: 'https://cdn.example.net/script.png',
          citationIndex: 1,
        },
        {
          url: 'data:text/html,<script>alert(1)</script>',
          title: 'Data source',
          favicon: 'https://cdn.example.net/data.png',
          citationIndex: 2,
        },
        {
          url: 'example.com/page',
          title: 'Hostless source',
          favicon: 'https://cdn.example.net/hostless.png',
          citationIndex: 3,
        },
      ],
      [{ url: SAFE_URL, title: 'Safe source' }],
    );
    render(<ResearchPanel />);

    for (const title of ['Script source', 'Data source', 'Hostless source']) {
      expect(await screen.findByText(title)).toBeInTheDocument();
      expect(screen.getByText(title).closest('a')).toBeNull();
    }

    const links = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('target') === '_blank');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('Safe source');
    expect(links[0]).toHaveAttribute('href', SAFE_URL);

    const faviconSources = [...document.querySelectorAll('img')].map((img) =>
      img.getAttribute('src'),
    );
    expect(faviconSources).toEqual([sourceFaviconPathFor('example.org')]);
  });

  it('draws no favicon for a refused source in the sources button preview', () => {
    render(
      <SourcesControl
        messageId="msg-preview"
        cited={[
          {
            url: 'data:text/html,<script>alert(1)</script>',
            title: 'Data source',
            favicon: 'https://cdn.example.net/data.png',
            citationIndex: 1,
          },
          {
            url: SAFE_URL,
            title: 'Safe source',
            favicon: 'https://cdn.example.org/safe.png',
            citationIndex: 2,
          },
        ]}
        more={[]}
      />,
    );

    const faviconSources = [...document.querySelectorAll('img')].map((img) =>
      img.getAttribute('src'),
    );
    expect(faviconSources).toEqual([sourceFaviconPathFor(new URL(SAFE_URL).hostname)]);
  });
});
