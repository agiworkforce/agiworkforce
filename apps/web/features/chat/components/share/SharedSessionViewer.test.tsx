import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getModels, isModelLive } from '@agiworkforce/types';
import { getManagedModelPresentationLabel } from '@agiworkforce/unified-chat';
import { SkipLinks } from '@/shared/components/accessibility/SkipLinks';

import { SharedSessionViewer, type SharedSession } from './SharedSessionViewer';

const BASE_SESSION: SharedSession = {
  title: 'Shared chat',
  messages: [],
  total_messages: 0,
  expires_at: '2026-08-01T00:00:00.000Z',
  created_at: '2026-07-01T00:00:00.000Z',
};

describe('SharedSessionViewer page landmark', () => {
  it('gives the shared transcript one main landmark targeted by the global skip link', () => {
    const { container } = render(
      <>
        <SkipLinks />
        <SharedSessionViewer
          session={{
            ...BASE_SESSION,
            messages: [
              { role: 'user', content: 'Summarize this plan.' },
              { role: 'assistant', content: 'The next step is ready.' },
            ],
            total_messages: 2,
          }}
          signedIn
          token="tok123"
        />
      </>,
    );

    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(container.querySelectorAll('#main-content')).toHaveLength(1);
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      `#${main.id}`,
    );
    expect(within(main).getByRole('heading', { level: 1, name: BASE_SESSION.title })).toBeVisible();
    expect(within(main).getByText('Summarize this plan.')).toBeVisible();
    expect(within(main).getByText('The next step is ready.')).toBeVisible();
    expect(within(main).getByRole('link', { name: 'Open in AGI' })).toHaveAttribute(
      'href',
      '/chat/from-share/tok123',
    );
  });
});

describe('SharedSessionViewer attachments', () => {
  it('shows an explicit placeholder instead of silently dropping an attachment', () => {
    render(
      <SharedSessionViewer
        session={{
          ...BASE_SESSION,
          messages: [
            {
              role: 'user',
              content: 'here is the diagram',
              attachments: [{ name: 'diagram.png', type: 'image', mimeType: 'image/png' }],
            },
          ],
          total_messages: 1,
        }}
        token="tok123"
        signedIn={false}
      />,
    );

    expect(screen.getByText(/diagram\.png/)).toBeVisible();
    expect(screen.getByText(/attachment omitted from shared snapshot/i)).toBeVisible();
    expect(screen.getByText('here is the diagram')).toBeVisible();
  });

  it('renders no attachment placeholder when a message has none', () => {
    render(
      <SharedSessionViewer
        session={{
          ...BASE_SESSION,
          messages: [{ role: 'assistant', content: 'no files here' }],
          total_messages: 1,
        }}
        token="tok123"
        signedIn={false}
      />,
    );

    expect(screen.queryByText(/attachment omitted from shared snapshot/i)).toBeNull();
  });
});

describe('SharedSessionViewer model identity', () => {
  it('names the model through the shared ModelBadge', () => {
    const modelId = getModels({ requireCapabilities: { streaming: true } }).find(
      (model) => isModelLive(model) && model.modelType !== 'image' && model.modelType !== 'video',
    )?.id;
    if (!modelId) throw new Error('catalog has no live chat model');
    const { container } = render(
      <SharedSessionViewer
        session={{ ...BASE_SESSION, model_id: modelId }}
        token="tok123"
        signedIn={false}
      />,
    );

    const badge = container.querySelector('[data-model-badge]');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe(getManagedModelPresentationLabel(modelId));
  });

  it('renders no model badge when the snapshot has no model', () => {
    const { container } = render(
      <SharedSessionViewer session={BASE_SESSION} token="tok123" signedIn={false} />,
    );

    expect(container.querySelector('[data-model-badge]')).toBeNull();
  });
});

describe('SharedSessionViewer answer rendering', () => {
  it('renders an assistant answer as markdown, not literal syntax', () => {
    const { container } = render(
      <SharedSessionViewer
        session={{
          ...BASE_SESSION,
          messages: [{ role: 'assistant', content: '- Keep it warm.\n- Feed it often.' }],
          total_messages: 1,
        }}
        token="tok123"
        signedIn={false}
      />,
    );

    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(screen.queryByText(/^- Keep it warm/)).toBeNull();
  });

  it('renders a user message as markdown, the way the live chat does', () => {
    const { container } = render(
      <SharedSessionViewer
        session={{
          ...BASE_SESSION,
          messages: [{ role: 'user', content: '- apples\n- pears' }],
          total_messages: 1,
        }}
        token="tok123"
        signedIn={false}
      />,
    );

    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(screen.queryByText(/^- apples/)).toBeNull();
  });

  it('keeps html a person typed as literal text', () => {
    render(
      <SharedSessionViewer
        session={{
          ...BASE_SESSION,
          messages: [{ role: 'user', content: 'Use <b>bold</b> here' }],
          total_messages: 1,
        }}
        token="tok123"
        signedIn={false}
      />,
    );

    expect(screen.getByText(/<b>bold<\/b>/)).toBeInTheDocument();
  });

  it('shows no model badge for a model that no longer resolves', () => {
    const { container } = render(
      <SharedSessionViewer
        session={{ ...BASE_SESSION, model_id: 'retired-model-that-never-existed' }}
        token="tok123"
        signedIn={false}
      />,
    );

    expect(container.querySelector('[data-model-badge]')).toBeNull();
    expect(screen.queryByText('Unavailable model')).toBeNull();
  });
});

describe('SharedSessionViewer account entry', () => {
  it('starts a signed-out viewer who opens the chat on sign-up and brings them back to it', () => {
    render(<SharedSessionViewer session={BASE_SESSION} token="tok123" signedIn={false} />);

    expect(screen.getByRole('link', { name: 'Open in AGI' })).toHaveAttribute(
      'href',
      '/signup?redirectTo=%2Fchat%2Ffrom-share%2Ftok123',
    );
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute(
      'href',
      '/signup?redirectTo=%2Fshare%2Ftok123',
    );
    expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute(
      'href',
      '/login?redirectTo=%2Fshare%2Ftok123',
    );
  });

  it('opens the chat straight away for a signed-in viewer and offers no account links', () => {
    render(<SharedSessionViewer session={BASE_SESSION} token="tok123" signedIn />);

    expect(screen.getByRole('link', { name: 'Open in AGI' })).toHaveAttribute(
      'href',
      '/chat/from-share/tok123',
    );
    expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'sign in' })).toBeNull();
  });
});
