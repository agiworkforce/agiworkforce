import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { useChatStore } from '@shared/stores/web-chat-store';
import { ArtifactsPanel } from '@/features/chat/components/artifacts/ArtifactsPanel';
import { InlineArtifactCards } from '@/features/chat/components/artifacts/InlineArtifactCards';
import { useArtifactsStore } from '@/features/chat/stores/artifacts-store';
import { extractArtifacts } from '@/features/chat/utils/artifact-detector';
import {
  ARTIFACT_SCENE_ACTIONS,
  ARTIFACT_SCENE_MESSAGE,
  ArtifactScenePreview,
} from './ScenePreviews';

const CONVERSATION_ID = 'scene-conversation';
const MESSAGE_ID = 'scene-message';

function scene(): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<ArtifactScenePreview />);
  return host;
}

const texts = (root: HTMLElement, selector: string) =>
  Array.from(root.querySelectorAll(selector), (node) => node.textContent);

function derived() {
  return extractArtifacts(
    ARTIFACT_SCENE_MESSAGE,
    {},
    undefined,
    EXPLICIT_ARTIFACT_DERIVATION_POLICY,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({}), { status: 404 })),
  );
  window.localStorage.setItem('agi:artifact-privacy-notice-seen:v2', '1');
  useArtifactsStore.getState().reset();
  useChatStore.setState({ activeConversationId: CONVERSATION_ID });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('the artifact scene is a picture of the product it advertises', () => {
  it('draws the cards the product renders for the same reply', () => {
    const artifacts = derived().map((artifact) => ({
      id: artifact.id,
      type: artifact.type,
      title: artifact.title,
      language: artifact.language ?? 'html',
      content: artifact.content,
    }));
    render(<InlineArtifactCards artifacts={artifacts} />);

    const list = screen.getByRole('list', { name: 'Artifacts' });
    const cards = within(list).getAllByTestId('artifact-card');
    const root = scene();
    expect(cards.map((card) => card.querySelector('.truncate')?.textContent)).toEqual(
      texts(root, '.agi-scene-card-title'),
    );
    for (const [index, card] of cards.entries()) {
      expect(card).toHaveTextContent(texts(root, '.agi-scene-card-sub')[index]!);
      expect(within(card).queryByText('Hide')).toBeNull();
      expect(within(card).queryByText('Open')).toBeNull();
    }
    expect(root.querySelector('.agi-scene-cards[data-grouped]') !== null).toBe(cards.length > 1);
    expect(screen.getByRole('button', { name: 'Download all' })).toBeInTheDocument();
    expect(root.querySelector('.agi-scene-ghost')?.textContent).toBe('Download all');
  });

  it('draws the panel header controls the product renders, in the same order', () => {
    for (const artifact of derived()) {
      useArtifactsStore.getState().addArtifactForMessage(
        MESSAGE_ID,
        {
          id: artifact.id,
          type: artifact.type,
          title: artifact.title,
          language: artifact.language ?? 'html',
          content: artifact.content,
        },
        CONVERSATION_ID,
      );
    }
    const [first] = derived();
    useArtifactsStore.getState().selectArtifact(first!.id);
    useArtifactsStore.getState().setPanelOpen(true);

    render(<ArtifactsPanel />);

    const panel = screen.getByTestId('artifacts-panel');
    const more = within(panel).getByRole('button', { name: 'More artifact actions' });
    const actions = more.parentElement!.parentElement!;
    const productLabels = Array.from(actions.querySelectorAll('button'), (button) =>
      button.getAttribute('aria-label'),
    ).filter((label): label is string => Boolean(label));
    expect(productLabels).toEqual(ARTIFACT_SCENE_ACTIONS.map((action) => action.label));

    const root = scene();
    for (const title of texts(root, '.agi-scene-file-tab')) {
      expect(within(panel).getByRole('button', { name: title! })).toBeInTheDocument();
    }
    expect(within(panel).queryByRole('heading', { name: 'Artifacts' })).toBeNull();
    expect(root.querySelector('.agi-scene-artifacts-title')).toBeNull();
  });
});
