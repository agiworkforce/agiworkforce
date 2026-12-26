import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JSZip from 'jszip';
import { toast } from 'sonner';
import { FREE_TRIAL_MODELS } from '@/lib/free-trial-config';
import { AVAILABLE_MODELS } from '@shared/stores/model-store';
import { regenerateModelOptions } from '@features/chat/lib/regenerate-model-options';
import {
  MAX_FILE_TEXT_CHARS,
  getModelMetadataById,
  getModels,
  getProviderOfferings,
  isExecutableImageModel,
  isModelLive,
  turnRequestsReasoning,
} from '@agiworkforce/types';
import {
  MessageBubble,
  consumeMessageEntranceAnimation,
  messageListVariants,
  messageBubbleVariants,
} from './MessageBubble';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useArtifactsStore } from '../../stores/artifacts-store';
import { useReportedResponsesStore } from '../../stores/reported-responses-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { DECLINED_WEB_SEARCH_ANSWER } from '@agiworkforce/cloud-contracts';
import { getImageModelLabel } from '../../lib/imageGenerationOptions';
import {
  WORKBOOK_PREVIEW_TOO_LARGE,
  PRESENTATION_PREVIEW_TOO_LARGE,
} from '../../lib/office-file-preview';
type ScanModule0 = typeof import('@agiworkforce/unified-chat');

const IMAGE_MODEL_ID = getModels({
  modelTypes: ['image'],
  requireCapabilities: { imageGen: true },
}).find(isExecutableImageModel)?.id;
const CHAT_MODEL_ID = getModels({ requireCapabilities: { streaming: true } }).find(
  (model) => isModelLive(model) && model.modelType !== 'image' && model.modelType !== 'video',
)?.id;

if (!IMAGE_MODEL_ID || !CHAT_MODEL_ID) {
  throw new Error('The canonical model catalog must expose live chat and image fixtures');
}

function freeOfferingKey(protocol: string): string {
  const entry = Object.entries(getProviderOfferings()).find(
    ([, offering]) =>
      offering.identityStatus === 'exact' && offering.quotaProbeProtocol === protocol,
  );
  if (!entry) throw new Error(`The catalog must expose a free ${protocol} offering`);
  return entry[0];
}
const FREE_VIDEO_KEY = freeOfferingKey('video-async');
const FREE_IMAGE_KEY = freeOfferingKey('image-sync');
// A free-quota chat offering whose route turns reasoning on, so a pending turn
// on it really did ask the model to think.
const FREE_THINKING_CHAT_KEY = Object.entries(getProviderOfferings()).find(
  ([, offering]) =>
    offering.identityStatus === 'exact' &&
    offering.quotaProbeProtocol === 'chat' &&
    offering.quotaThinkingRequired === true,
)?.[0];
if (!FREE_THINKING_CHAT_KEY) {
  throw new Error('The catalog must expose a free chat offering that reasons');
}

// Inline stub for the dynamically-imported markdown renderer so tests don't
// depend on next/dynamic async resolution. importOriginal preserves every
// other @agiworkforce/unified-chat export this file's import graph needs.
vi.mock('@agiworkforce/unified-chat', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    MarkdownContent: ({
      content,
      literalHtml,
      linkifyNumericCitations,
      citations,
      trustedImageUrls,
      finishedAnswer,
    }: {
      content: string;
      literalHtml?: boolean;
      linkifyNumericCitations?: boolean;
      citations?: readonly { url: string }[];
      trustedImageUrls?: readonly string[];
      finishedAnswer?: string;
    }) => (
      <span
        data-testid="markdown-content"
        data-finished-answer={finishedAnswer ?? ''}
        data-literal-html={literalHtml ? 'true' : 'false'}
        data-linkify-numeric-citations={linkifyNumericCitations ? 'true' : 'false'}
        data-citation-urls={citations?.map((source) => source.url).join('|') ?? ''}
        data-trusted-image-urls={trustedImageUrls?.join('|') ?? ''}
      >
        {content}
      </span>
    ),
  };
});

// ---------------------------------------------------------------------------
// Minimal message factory
// ---------------------------------------------------------------------------

function makeMessage(overrides: Partial<Parameters<typeof MessageBubble>[0]['message']> = {}) {
  return {
    id: 'msg-1',
    role: 'user' as const,
    content: 'Hello',
    timestamp: new Date('2024-01-01T12:00:00Z'),
    isStreaming: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MessageBubble', () => {
  describe('animation variants exports', () => {
    it('exports messageListVariants with staggerChildren', () => {
      expect(messageListVariants['hidden']).toBeDefined();
      expect(messageListVariants['visible']).toBeDefined();
      // Stagger is nested inside transition
      const visible = messageListVariants['visible'] as Record<string, unknown>;
      const transition = visible['transition'] as Record<string, unknown>;
      expect(transition?.['staggerChildren']).toBeGreaterThan(0);
    });

    it('exports messageBubbleVariants with opacity and y transitions', () => {
      const hidden = messageBubbleVariants['hidden'] as Record<string, unknown>;
      const visible = messageBubbleVariants['visible'] as Record<string, unknown>;
      expect(hidden['opacity']).toBe(0);
      expect(hidden['y']).toBeGreaterThan(0);
      expect(visible['opacity']).toBe(1);
      expect(visible['y']).toBe(0);
    });
  });

  describe('entrance animation wrapper', () => {
    it('allows a message entrance only on its first mount key', () => {
      const key = `conversation:message:${crypto.randomUUID()}`;
      expect(consumeMessageEntranceAnimation(key)).toBe(true);
      expect(consumeMessageEntranceAnimation(key)).toBe(false);
    });

    it('renders the motion.div container (mocked as plain div)', () => {
      const { container } = render(<MessageBubble message={makeMessage()} />);
      // The motion mock renders a plain div · verify the outer element exists
      const outer = container.firstChild as HTMLElement;
      expect(outer).toBeInTheDocument();
      expect(outer.tagName).toBe('DIV');
    });

    it('applies group class to outer container for hover actions', () => {
      const { container } = render(<MessageBubble message={makeMessage()} />);
      const groupEl = container.querySelector('.group');
      expect(groupEl).toBeInTheDocument();
    });
  });

  describe('user messages', () => {
    it('renders message content', () => {
      render(<MessageBubble message={makeMessage({ content: 'Hello world' })} />);
      expect(screen.getByText('Hello world')).toHaveAttribute('data-literal-html', 'true');
    });

    it('renders the user message inside a right-aligned bubble', () => {
      const { container } = render(<MessageBubble message={makeMessage({ content: 'Hi' })} />);
      // User content lives in the .user-bubble pill (ChatGPT/Claude pattern).
      expect(container.querySelector('.user-bubble')).toBeInTheDocument();
    });

    it('bounds the user bubble so one unbroken token cannot outgrow the column', () => {
      const { container } = render(
        <MessageBubble
          message={makeMessage({ content: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'.repeat(4) })}
        />,
      );
      const bubble = container.querySelector('.user-bubble') as HTMLElement;
      expect(bubble.className).toContain('wrap-anywhere');
      expect(bubble.className).toContain('max-w-full');
      expect(bubble.className).not.toContain('max-w-none');
      expect(bubble.parentElement?.className).toContain('min-w-0');
      expect(bubble.parentElement?.className).toContain('max-w-full');
      expect(container.querySelector('.message-body')?.className).toContain('min-w-0');
    });

    it('applies flex-row-reverse for right-alignment', () => {
      const { container } = render(<MessageBubble message={makeMessage({ role: 'user' })} />);
      // The .group container should be the outer motion div
      const outer = container.firstChild as HTMLElement;
      expect(outer.className).toMatch(/flex-row-reverse|message-row-user/);
    });

    it('does not render any avatar (flat ChatGPT/Claude layout)', () => {
      const { container } = render(<MessageBubble message={makeMessage({ role: 'user' })} />);
      // Neither user nor assistant avatars are rendered in the redesigned bubble.
      expect(container.querySelector('.message-avatar')).not.toBeInTheDocument();
    });
  });

  describe('assistant messages', () => {
    const assistantMsg = () => makeMessage({ role: 'assistant', content: 'I can help' });

    beforeEach(() => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    });

    it('renders message content', () => {
      render(<MessageBubble message={assistantMsg()} />);
      expect(screen.getByText('I can help')).toHaveAttribute('data-literal-html', 'false');
    });

    it('renders assistant content flat (no user bubble)', () => {
      const { container } = render(<MessageBubble message={assistantMsg()} />);
      // Assistant messages are flat left-aligned prose, never wrapped in .user-bubble.
      expect(container.querySelector('.user-bubble')).not.toBeInTheDocument();
      expect(screen.getByText('I can help')).toBeInTheDocument();
    });

    it('renders provider-managed code execution progress without a duplicate thinking state', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: true,
            metadata: { isExecutingCode: true },
          })}
        />,
      );

      expect(screen.getByText('Code Execution')).toBeInTheDocument();
      expect(screen.getByText('Running Python…')).toBeInTheDocument();
      expect(screen.queryByText('Thinking...')).not.toBeInTheDocument();
    });

    it('renders persisted stdout, stderr, exit status, and plot output', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              codeExecutionResult: {
                stdout: '42',
                stderr: 'warning',
                returnCode: 2,
                images: [{ mediaType: 'image/png', data: 'cG5n' }],
              },
            },
          })}
        />,
      );

      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getByText('warning')).toBeInTheDocument();
      expect(screen.getByText('Exit code: 2')).toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'Code execution output 1' })).toHaveAttribute(
        'src',
        'data:image/png;base64,cG5n',
      );
    });

    it('does not render execution images with unsafe media types', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              codeExecutionResult: {
                stdout: '',
                stderr: '',
                returnCode: 0,
                images: [{ mediaType: 'image/svg+xml', data: 'PHN2Zz48L3N2Zz4=' }],
              },
            },
          })}
        />,
      );

      expect(
        screen.queryByRole('img', { name: 'Code execution output 1' }),
      ).not.toBeInTheDocument();
    });

    it('collapses and expands execution output from its header control', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              codeExecutionResult: {
                stdout: 'collapsible output',
                stderr: '',
                returnCode: 0,
              },
            },
          })}
        />,
      );

      const toggle = screen.getByRole('button', { name: /Code Execution/i });
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('collapsible output')).toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('collapsible output')).not.toBeInTheDocument();

      fireEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('collapsible output')).toBeInTheDocument();
    });

    it('re-renders when execution progress becomes a result', () => {
      const { rerender } = render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: { isExecutingCode: true },
          })}
        />,
      );

      expect(screen.getByText('Running Python…')).toBeInTheDocument();

      rerender(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              isExecutingCode: false,
              codeExecutionResult: {
                stdout: 'finished',
                stderr: '',
                returnCode: 0,
              },
            },
          })}
        />,
      );

      expect(screen.queryByText('Running Python…')).not.toBeInTheDocument();
      expect(screen.getByText('finished')).toBeInTheDocument();
    });

    it('does not repeat sources under the prose that the search tool box already lists', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'A sourced answer.',
            metadata: {
              citations: [
                {
                  title: 'Primary source',
                  url: 'https://example.com/research',
                  cited_text: 'Supporting detail',
                },
              ],
            },
          })}
        />,
      );

      expect(screen.getByText('A sourced answer.')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Source 1: Primary source' })).toBeNull();
      expect(screen.queryByRole('link', { name: /https:\/\/example\.com\/research/ })).toBeNull();
    });

    it('uses the resolved source order for completed model-authored numbered lists', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: [
              'Official examples [1][2].',
              '',
              'Five relevant sources:',
              '1. [Example Domains](https://www.iana.org/help/example-domains)',
              '2. [Reserved Domains](https://www.iana.org/domains/reserved)',
              '',
              'Read both pages.',
            ].join('\n'),
            metadata: {
              searchResults: [
                {
                  url: 'https://www.iana.org/help/http-changes',
                  title: 'HTTP changes',
                  snippet: '',
                },
                {
                  url: 'https://www.iana.org/help/example-domains',
                  title: 'Example Domains',
                  snippet: '',
                },
                {
                  url: 'https://www.iana.org/domains/reserved',
                  title: 'Reserved Domains',
                  snippet: '',
                },
              ],
            },
          })}
        />,
      );

      const markdown = screen.getByTestId('markdown-content');
      expect(markdown).toHaveTextContent('Official examples [2][3].');
      expect(markdown).toHaveAttribute('data-linkify-numeric-citations', 'true');
    });

    it('keeps numeric citations unlinked when a listed source was not delivered', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: [
              'A claim [1].',
              '',
              'Sources:',
              '1. [Unseen page](https://unseen.example/report)',
              '',
              'Check the page itself.',
            ].join('\n'),
            metadata: {
              searchResults: [
                {
                  url: 'https://www.iana.org/help/example-domains',
                  title: 'Example Domains',
                  snippet: '',
                },
                {
                  url: 'https://www.iana.org/domains/reserved',
                  title: 'Reserved Domains',
                  snippet: '',
                },
              ],
              citations: [
                { url: 'https://www.iana.org/help/example-domains', title: 'Example Domains' },
                { url: 'https://www.iana.org/help/example-domains', title: 'Example Domains' },
                { url: 'https://www.iana.org/domains/reserved', title: 'Reserved Domains' },
              ],
            },
          })}
        />,
      );

      const markdown = screen.getByTestId('markdown-content');
      expect(markdown).toHaveTextContent('A claim [1].');
      expect(markdown).toHaveAttribute('data-linkify-numeric-citations', 'false');
      expect(markdown).toHaveAttribute(
        'data-citation-urls',
        'https://www.iana.org/help/example-domains|https://www.iana.org/domains/reserved',
      );
    });

    it('vouches for images only by the URLs of its own search results and citations', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'A photo ![tower](https://attacker.example/p.png?d=secret)',
            metadata: {
              searchResults: [
                {
                  url: 'https://www.iana.org/help/example-domains',
                  title: 'Example Domains',
                  snippet: '',
                },
              ],
              citations: [
                { url: 'https://www.iana.org/domains/reserved', title: 'Reserved Domains' },
              ],
            },
          })}
        />,
      );

      const trusted = screen
        .getByTestId('markdown-content')
        .getAttribute('data-trusted-image-urls')
        ?.split('|');
      expect(new Set(trusted)).toEqual(
        new Set([
          'https://www.iana.org/help/example-domains',
          'https://www.iana.org/domains/reserved',
        ]),
      );
    });

    it('vouches for no image in a reply that searched nothing', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'A photo ![tower](https://attacker.example/p.png?d=secret)',
          })}
        />,
      );

      expect(screen.getByTestId('markdown-content')).toHaveAttribute('data-trusted-image-urls', '');
    });

    it('renders the previous chats that informed an assistant turn', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'A recalled answer.',
            metadata: {
              pastChatSources: [
                {
                  id: 'past_chat:web_messages/message-1',
                  conversationId: 'conversation-1',
                  messageId: 'message-1',
                  title: 'Sailing notes',
                  createdAt: '2026-09-08T10:00:00.000Z',
                },
              ],
            },
          })}
        />,
      );

      expect(
        screen.getByRole('link', { name: /Open the source conversation Sailing notes/ }),
      ).toHaveAttribute('href', '/chat/conversation-1?highlightMessage=message-1');
    });

    it('shows the image placeholder without a duplicate Thinking indicator', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: true,
            metadata: {
              toolType: 'image-generation',
              imageGenPrompt: 'Draw a star',
              imageGenAspect: '16:9',
              imageGenModel: IMAGE_MODEL_ID,
            },
          })}
        />,
      );

      const imageLabel = getImageModelLabel(IMAGE_MODEL_ID);
      expect(
        screen.getByText(imageLabel ? `Generating with ${imageLabel}` : 'Creating your image'),
      ).toHaveAttribute('role', 'status');
      expect(screen.getByTestId('media-generation-placeholder')).toHaveAttribute(
        'data-category',
        'image',
      );
      expect(screen.getByTestId('media-generation-frame').getAttribute('style')).toContain(
        `aspect-ratio: ${16 / 9}`,
      );
      expect(screen.queryByLabelText('Generating image')).toBeNull();
      expect(screen.queryByText('Thinking...')).toBeNull();
    });

    /**
     * Both video states existed in this component with nothing in the product
     * writing `toolType: 'video-generation'`, so neither was reachable. This
     * asserts the exact metadata transition the composer flow performs
     * (WebChatPage's handleGenerateVideo): the in-flight turn carries the tool
     * type and NO videoUrl, and completion adds videoUrl/thumbnailUrl. If the
     * in-flight patch ever gains a videoUrl, the placeholder is skipped and
     * this fails.
     */
    it('shows the placeholder while a video is in flight and the player once it lands', () => {
      const inFlight = makeMessage({
        role: 'assistant',
        content: '',
        isStreaming: true,
        metadata: { toolType: 'video-generation' },
      });
      const { rerender } = render(<MessageBubble message={inFlight} />);

      expect(screen.getByText('Creating your video')).toHaveAttribute('role', 'status');
      expect(screen.getByTestId('media-generation-placeholder')).toHaveAttribute(
        'data-category',
        'video',
      );
      expect(screen.queryByText('Your video is ready.')).toBeNull();
      expect(document.querySelector('video')).toBeNull();
      // The placeholder IS the progress indicator; a stacked "Thinking..." would
      // claim a reasoning step that is not happening (same rule as image).
      expect(screen.queryByText('Thinking...')).toBeNull();

      rerender(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoUrl: 'https://cdn.example.com/clip.mp4',
              thumbnailUrl: 'https://cdn.example.com/clip.jpg',
            },
          })}
        />,
      );

      expect(screen.queryByTestId('media-generation-placeholder')).toBeNull();
      expect(screen.getByText('Your video is ready.')).toBeInTheDocument();
      const video = document.querySelector('video');
      expect(video).toHaveAttribute('src', 'https://cdn.example.com/clip.mp4');
      expect(video).toHaveAttribute('poster', 'https://cdn.example.com/clip.jpg');
      expect(screen.getByLabelText('Download video')).toHaveAttribute(
        'href',
        'https://cdn.example.com/clip.mp4',
      );
    });

    it('keeps the video download visible on a device with no hover', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoUrl: 'https://cdn.example.com/clip.mp4',
            },
          })}
        />,
      );

      const download = screen.getByLabelText('Download video');
      expect(download.className).toContain('[@media(hover:none)]:opacity-100');
      expect(download.className).toContain('[@media(pointer:coarse)]:h-11');
    });

    it('offers a bounded retry and keeps the download link when the video fails to load', async () => {
      const user = userEvent.setup();
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoUrl: 'https://cdn.example.com/clip.mp4',
            },
          })}
        />,
      );

      for (let failure = 0; failure < 2; failure += 1) {
        fireEvent.error(document.querySelector('video') as HTMLVideoElement);
        expect(screen.getByText('Video failed to load')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Download video' })).toHaveAttribute(
          'href',
          'https://cdn.example.com/clip.mp4',
        );
        await user.click(screen.getByRole('button', { name: 'Retry' }));
        expect(document.querySelector('video')).not.toBeNull();
      }

      fireEvent.error(document.querySelector('video') as HTMLVideoElement);
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Download video' })).toBeInTheDocument();
    });

    /**
     * Observed against the live route (503, no video provider key is
     * configured today): the failed turn kept shimmering forever directly
     * above its own failure text, because "no videoUrl" is true for a dead
     * task as well as a live one. The in-flight signal is `isStreaming`.
     */
    it('removes the placeholder once a failed video turn settles', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Video generation failed: Service temporarily unavailable',
            isStreaming: false,
            metadata: { toolType: 'video-generation' },
          })}
        />,
      );

      expect(screen.queryByTestId('media-generation-placeholder')).toBeNull();
      expect(
        screen.getByText(/Video generation failed: Service temporarily unavailable/),
      ).toBeInTheDocument();
    });

    /**
     * A free-quota media turn goes through the chat stream, which creates its
     * pending assistant message with no tool type. The route answers only when
     * the media is finished, so that message sat on "Thinking..." for the whole
     * generation.
     */
    it.each([
      ['video', FREE_VIDEO_KEY, 'Creating your video'],
      ['image', FREE_IMAGE_KEY, 'Creating your image'],
    ] as const)(
      'shows the %s placeholder for a pending free-quota turn that carries no tool type',
      (category, model, label) => {
        render(
          <MessageBubble
            message={makeMessage({
              role: 'assistant',
              content: '',
              isStreaming: true,
              model,
              metadata: { model, requestedModel: model },
            })}
          />,
        );

        expect(screen.getByText(label)).toHaveAttribute('role', 'status');
        expect(screen.getByTestId('media-generation-placeholder')).toHaveAttribute(
          'data-category',
          category,
        );
        expect(screen.queryByText('Thinking...')).toBeNull();
        expect(screen.queryByRole('progressbar')).toBeNull();
        expect(screen.queryByRole('button', { name: /stop generating/i })).toBeNull();
      },
    );

    it('shows the one live Thinking label, not a placeholder, for a pending free-quota chat turn', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: true,
            timestamp: new Date(),
            model: FREE_THINKING_CHAT_KEY,
            metadata: {
              model: FREE_THINKING_CHAT_KEY,
              requestedModel: FREE_THINKING_CHAT_KEY,
              reasoningRequested: turnRequestsReasoning({
                modelId: FREE_THINKING_CHAT_KEY,
                requestedThinking: false,
              }),
            },
          })}
        />,
      );

      expect(screen.getByText('Thinking')).toHaveClass('chat-activity-shimmer');
      expect(screen.queryByText('Generating response…')).toBeNull();
      expect(screen.queryByText('Thinking...')).toBeNull();
      expect(screen.queryByTestId('media-generation-placeholder')).toBeNull();
    });

    it('counts the wait on the bare Thinking label once it passes five seconds', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: true,
            timestamp: new Date(Date.now() - 95_000),
            model: FREE_THINKING_CHAT_KEY,
            metadata: {
              model: FREE_THINKING_CHAT_KEY,
              requestedModel: FREE_THINKING_CHAT_KEY,
              reasoningRequested: turnRequestsReasoning({
                modelId: FREE_THINKING_CHAT_KEY,
                requestedThinking: false,
              }),
            },
          })}
        />,
      );

      expect(screen.getByText(/^Thinking 1m \d+s$/)).toHaveClass('chat-activity-shimmer');
    });

    it('removes the free-quota placeholder when the turn ends without media', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'The free video could not be generated.',
            isStreaming: false,
            model: FREE_VIDEO_KEY,
            metadata: { model: FREE_VIDEO_KEY, requestedModel: FREE_VIDEO_KEY },
          })}
        />,
      );

      expect(screen.queryByTestId('media-generation-placeholder')).toBeNull();
      expect(screen.getByText('The free video could not be generated.')).toBeInTheDocument();
    });

    it('says a finished free-quota video is ready once, not twice', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Video generated.',
            isStreaming: false,
            model: FREE_VIDEO_KEY,
            metadata: {
              model: FREE_VIDEO_KEY,
              requestedModel: FREE_VIDEO_KEY,
              toolType: 'video-generation',
              videoStatus: 'completed',
              videoUrl: '/api/files/11111111-1111-4111-8111-111111111111',
            },
          })}
        />,
      );

      expect(screen.getByText('Your video is ready.')).toBeInTheDocument();
      expect(screen.queryByText('Video generated.')).toBeNull();
      expect(screen.queryByText(/finished without returning a response/i)).toBeNull();
      expect(document.querySelector('video')).toHaveAttribute(
        'src',
        '/api/files/11111111-1111-4111-8111-111111111111',
      );
    });

    it('offers status resumption when a durable video outlives the client observation window', () => {
      const onResumeVideo = vi.fn();

      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoTaskId: '11111111-1111-4111-8111-111111111111',
              videoStatus: 'processing',
              videoProgress: 42,
            },
          })}
          onResumeVideo={onResumeVideo}
        />,
      );

      expect(screen.queryByTestId('media-generation-placeholder')).toBeNull();
      expect(screen.getByText('Your video is still being generated')).toBeInTheDocument();
      expect(screen.getByText(/42% complete/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Resume checking' }));
      expect(onResumeVideo).toHaveBeenCalledOnce();
      expect(onResumeVideo).toHaveBeenCalledWith('msg-1');
    });

    it('uses a video-specific retry only for a terminally failed durable task', () => {
      const onRetryVideo = vi.fn();
      const onRegenerate = vi.fn();

      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Video generation failed: provider rejected the request',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoTaskId: '11111111-1111-4111-8111-111111111111',
              videoStatus: 'failed',
              videoRetryable: true,
            },
          })}
          onRegenerate={onRegenerate}
          onRetryVideo={onRetryVideo}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Regenerate response' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Try video again' }));
      expect(onRetryVideo).toHaveBeenCalledOnce();
      expect(onRetryVideo).toHaveBeenCalledWith('msg-1');
      expect(onRegenerate).not.toHaveBeenCalled();
    });

    it('keeps an unbound legacy video failure non-replayable', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Video start response was interrupted.',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoStatus: 'failed',
            },
          })}
          onRegenerate={vi.fn()}
          onRetryVideo={vi.fn()}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Regenerate response' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Try video again' })).toBeNull();
      expect(screen.getByText(/older attempt cannot be replayed safely/i)).toBeInTheDocument();
    });

    it('does not show a persisted unbound placeholder as an endlessly queued provider task after reload', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '\u200B',
            isStreaming: false,
            metadata: {
              toolType: 'video-generation',
              videoStatus: 'queued',
            },
          })}
          onResumeVideo={vi.fn()}
        />,
      );

      expect(screen.queryByTestId('media-generation-placeholder')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Resume checking' })).toBeNull();
      expect(screen.getByText('Video start was not confirmed')).toBeInTheDocument();
      expect(screen.getByText(/you can safely try again/i)).toBeInTheDocument();
    });

    it('renders assistant tool activity in the compact timeline', async () => {
      const msg = makeMessage({
        role: 'assistant',
        content: 'I searched the docs.',
        metadata: {
          tools: [{ id: 'tool-1', name: 'web_search', status: 'completed', durationMs: 120 }],
        },
      });

      render(<MessageBubble message={msg} />);

      // web_search maps to the "Searched the web" action phrase in the compact summary
      expect(screen.getByText(/searched the web/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /toggle tool timeline/i }));

      await waitFor(() => {
        // web_search is humanized to "Web search" (no query args on this tool entry)
        expect(screen.getByText('Web search')).toBeInTheDocument();
      });
    });

    it('prefers one canonical inline agent spine over the duplicate legacy tool timeline', () => {
      const msg = makeMessage({
        role: 'assistant',
        content: 'Verified answer.',
        metadata: {
          agentActivity: {
            schemaVersion: 1,
            sessionId: 'session-1',
            turnId: 'turn-1',
            lastSequence: 2,
            status: 'running',
            startedAtMs: 1_000,
            updatedAtMs: 1_500,
            entries: [
              {
                kind: 'tool',
                id: 'tool:search-1',
                toolCallId: 'search-1',
                name: 'web_search',
                category: 'web-search',
                summary: 'Searching official sources',
                status: 'running',
                input: { query: 'official docs' },
                startedAtMs: 1_100,
              },
            ],
          },
          tools: [{ id: 'legacy-search', name: 'web_search', status: 'completed' }],
        },
      });

      render(<MessageBubble message={msg} />);

      // The canonical agent-activity spine renders as a "…agent activity" toggle
      // (Show when collapsed, Hide when the run is live/open) inside a section.
      const activityTrigger = screen.getByRole('button', { name: /agent activity/i });
      expect(activityTrigger).toBeInTheDocument();
      // A running activity is open, so its tool entry is visible in the spine
      // (shown both in the toggle summary and the expanded entry body).
      expect(screen.getAllByText('Searching official sources').length).toBeGreaterThan(0);
      // The duplicate legacy tool timeline must NOT also render.
      expect(screen.queryByRole('button', { name: /toggle tool timeline/i })).toBeNull();
    });

    it('keeps a real legacy search action when the canonical envelope has no tool entries', () => {
      const msg = makeMessage({
        role: 'assistant',
        content: 'Verified answer.',
        metadata: {
          agentActivity: {
            schemaVersion: 1,
            sessionId: 'session-1',
            turnId: 'turn-1',
            lastSequence: 2,
            status: 'completed',
            startedAtMs: 1_000,
            updatedAtMs: 1_500,
            completedAtMs: 1_500,
            entries: [],
          },
          tools: [{ id: 'search-action', name: 'web_search', status: 'completed' }],
        },
      });

      render(<MessageBubble message={msg} />);

      expect(screen.getByText(/searched the web/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /toggle tool timeline/i })).toBeInTheDocument();
    });

    it('reads a completed assistant response aloud through the list-owned controller', async () => {
      const user = userEvent.setup();
      const onReadAloud = vi.fn();
      const msg = assistantMsg();

      render(<MessageBubble message={msg} isReadAloudSupported onReadAloud={onReadAloud} />);

      await user.click(screen.getByLabelText('More message actions'));
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Read message aloud' }));
      expect(onReadAloud).toHaveBeenCalledWith(msg.id, msg.content);
    });

    it('shows an honest stop action only for the response currently being read', async () => {
      const user = userEvent.setup();
      const onReadAloud = vi.fn();
      const msg = assistantMsg();

      render(
        <MessageBubble
          message={msg}
          isReadAloudSupported
          isReadingAloud
          onReadAloud={onReadAloud}
        />,
      );

      await user.click(screen.getByLabelText('More message actions'));
      const stopItem = screen.getByRole('menuitemcheckbox', { name: 'Stop reading message' });
      expect(stopItem).toHaveAttribute('aria-checked', 'true');
      await user.click(stopItem);
      expect(onReadAloud).toHaveBeenCalledWith(msg.id, msg.content);
    });

    it('hands the answer text to the system share sheet under a label that says so', async () => {
      const user = userEvent.setup();
      const share = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      try {
        render(<MessageBubble message={assistantMsg()} />);
        await user.click(screen.getByLabelText('More message actions'));
        await user.click(screen.getByRole('menuitem', { name: 'Share answer text' }));
        expect(share).toHaveBeenCalledWith({ text: assistantMsg().content });
      } finally {
        Reflect.deleteProperty(navigator, 'share');
      }
    });

    // WEB-SHARE-ANSWER-LINK-COPY-01: without a share sheet the item could only copy,
    // which Copy already does, so it is not offered rather than silently acting as Copy.
    it('offers no share item without a share sheet, and none for user messages', async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      const { rerender } = render(<MessageBubble message={assistantMsg()} />);
      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.queryByTestId('message-share')).toBeNull();
      expect(screen.queryByRole('menuitem', { name: /share answer/i })).toBeNull();
      expect(writeText).not.toHaveBeenCalled();
      await user.keyboard('{Escape}');

      Object.defineProperty(navigator, 'share', { value: vi.fn(), configurable: true });
      try {
        rerender(<MessageBubble message={makeMessage({ role: 'user' })} />);
        await user.click(screen.getByLabelText('More message actions'));
        expect(screen.queryByTestId('message-share')).toBeNull();
      } finally {
        Reflect.deleteProperty(navigator, 'share');
      }
    });

    // WEB-REPORT-RESPONSE-CATEGORY-01: the menu item opens the reason picker and
    // files nothing until the person submits a chosen reason.
    it('opens the report dialog without filing, then files the chosen reason and note', async () => {
      const user = userEvent.setup();
      const fetchMock = vi.fn().mockResolvedValue(Response.json({ success: true }));
      vi.stubGlobal('fetch', fetchMock);
      try {
        const { unmount } = render(<MessageBubble message={assistantMsg()} />);
        await user.click(screen.getByLabelText('More message actions'));
        await user.click(screen.getByRole('menuitem', { name: 'Report this response' }));
        const dialog = await screen.findByTestId('report-response-dialog');
        expect(fetchMock).not.toHaveBeenCalledWith('/api/content-report', expect.anything());
        await user.click(screen.getByRole('radio', { name: 'Inaccurate or misleading' }));
        await user.type(screen.getByLabelText('Details (optional)'), 'Wrong year');
        await user.click(screen.getByRole('button', { name: 'Submit report' }));
        await waitFor(() => expect(dialog).not.toBeInTheDocument());
        const reportCall = fetchMock.mock.calls.find(([url]) => url === '/api/content-report');
        expect(JSON.parse(String(reportCall?.[1]?.body))).toMatchObject({
          messageId: assistantMsg().id,
          category: 'inaccurate',
          userNote: 'Wrong year',
        });
        await user.click(screen.getByLabelText('More message actions'));
        expect(screen.getByRole('menuitem', { name: 'Reported' })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
        await user.keyboard('{Escape}');

        // A reload mounts a fresh bubble over what the browser kept.
        const kept = localStorage.getItem('agi-reported-responses');
        expect(kept).toContain(assistantMsg().id);
        useReportedResponsesStore.setState({ messageIds: [] });
        localStorage.setItem('agi-reported-responses', kept!);
        await useReportedResponsesStore.persist.rehydrate();
        unmount();
        render(<MessageBubble message={assistantMsg()} />);
        await user.click(screen.getByLabelText('More message actions'));
        expect(screen.getByRole('menuitem', { name: 'Reported' })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
      } finally {
        useReportedResponsesStore.setState({ messageIds: [] });
        vi.unstubAllGlobals();
      }
    });

    it('hands focus from the menu to the report dialog and back to the menu trigger', async () => {
      const user = userEvent.setup();
      render(<MessageBubble message={assistantMsg()} />);
      const trigger = screen.getByLabelText('More message actions');
      await user.click(trigger);
      await user.click(screen.getByRole('menuitem', { name: 'Report this response' }));
      const dialog = await screen.findByTestId('report-response-dialog');
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(document.body.style.pointerEvents).not.toBe('none');
    });

    it('does not offer read aloud to user messages or unsupported browsers', async () => {
      const user = userEvent.setup();
      const onReadAloud = vi.fn();
      const { rerender } = render(
        <MessageBubble
          message={makeMessage({ role: 'user' })}
          isReadAloudSupported
          onReadAloud={onReadAloud}
        />,
      );

      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.queryByRole('menuitemcheckbox', { name: 'Read message aloud' })).toBeNull();
      await user.keyboard('{Escape}');

      rerender(<MessageBubble message={assistantMsg()} onReadAloud={onReadAloud} />);
      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.queryByRole('menuitemcheckbox', { name: 'Read message aloud' })).toBeNull();
    });
  });

  describe('streaming state', () => {
    it('shows generation progress when streaming with empty content', () => {
      const msg = makeMessage({
        isStreaming: true,
        content: '',
        timestamp: new Date(),
        metadata: { reasoningRequested: true },
      });
      render(<MessageBubble message={msg} />);
      expect(screen.getByText('Thinking')).toHaveClass('chat-activity-shimmer');
      expect(screen.queryByText('Generating response…')).toBeNull();
      expect(screen.queryByText('Thinking...')).toBeNull();
    });

    it('shows a concrete response activity instead of the generic thinking fallback', () => {
      const msg = makeMessage({
        role: 'assistant',
        isStreaming: true,
        content: '',
        metadata: {
          agentActivity: {
            schemaVersion: 1,
            sessionId: 'conversation-1',
            turnId: 'assistant-1',
            lastSequence: -1,
            status: 'running',
            startedAtMs: 1_000,
            updatedAtMs: 1_000,
            entries: [
              {
                kind: 'progress',
                id: 'progress:starting',
                progressId: 'starting',
                summary: 'Generating response',
                status: 'running',
                startedAtMs: 1_000,
              },
            ],
          },
        },
      });

      render(<MessageBubble message={msg} />);

      expect(screen.getAllByText('Generating response').length).toBeGreaterThan(0);
      expect(screen.queryByText('Thinking...')).toBeNull();
    });

    it('hides action buttons when streaming', () => {
      const msg = makeMessage({ isStreaming: true, content: 'partial' });
      render(<MessageBubble message={msg} />);
      expect(screen.queryByLabelText('Copy message')).not.toBeInTheDocument();
    });

    it('shows action buttons when not streaming', () => {
      const msg = makeMessage({ isStreaming: false, content: 'done' });
      render(<MessageBubble message={msg} />);
      expect(screen.getByLabelText('Copy message')).toBeInTheDocument();
    });
  });

  describe('clipboard copy', () => {
    beforeEach(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
        writable: true,
        configurable: true,
      });
    });

    it('copies message content via navigator.clipboard (no Tauri)', async () => {
      const msg = makeMessage({ content: 'copy me' });
      render(<MessageBubble message={msg} />);

      const copyBtn = screen.getByLabelText('Copy message');
      fireEvent.click(copyBtn);

      await waitFor(() => {
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith('copy me');
      });
    });

    it('keeps one notice on screen through five quick presses', async () => {
      const success = vi.spyOn(toast, 'success').mockReturnValue('copied');
      render(<MessageBubble message={makeMessage({ content: 'copy me' })} />);

      for (let press = 0; press < 5; press += 1) {
        fireEvent.click(screen.getByLabelText(/Copy message|Message copied/));
        await waitFor(() => expect(success).toHaveBeenCalledTimes(press + 1));
      }

      const ids = success.mock.calls.map(([, options]) => options?.id);
      expect(new Set(ids).size).toBe(1);
      expect(ids[0]).toEqual(expect.any(String));
      success.mockRestore();
    });

    it('handles a refused clipboard write without an uncaught rejection or a copied tick', async () => {
      const writeText = vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      const unhandled = vi.fn();
      process.on('unhandledRejection', unhandled);
      try {
        render(<MessageBubble message={makeMessage({ content: 'copy me' })} />);
        fireEvent.click(screen.getByLabelText('Copy message'));

        await waitFor(() => expect(writeText).toHaveBeenCalledWith('copy me'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(unhandled).not.toHaveBeenCalled();
        expect(screen.queryByLabelText('Message copied')).toBeNull();
        expect(screen.getByLabelText('Copy message')).toBeInTheDocument();
      } finally {
        process.off('unhandledRejection', unhandled);
      }
    });

    it('shows "Message copied" aria-label after copy', async () => {
      const msg = makeMessage({ content: 'copy me' });
      render(<MessageBubble message={msg} />);

      fireEvent.click(screen.getByLabelText('Copy message'));

      await waitFor(() => {
        expect(screen.getByLabelText('Message copied')).toBeInTheDocument();
      });
    });

    it('cancels the pending copy-feedback reset when the turn unmounts', async () => {
      vi.useFakeTimers();
      const timeout = vi.spyOn(globalThis, 'setTimeout');
      const clear = vi.spyOn(globalThis, 'clearTimeout');
      const view = render(<MessageBubble message={makeMessage({ content: 'copy me' })} />);
      try {
        await act(async () => fireEvent.click(screen.getByLabelText('Copy message')));
        expect(screen.getByLabelText('Message copied')).toBeInTheDocument();
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith('copy me');
        const index = timeout.mock.calls.findLastIndex(([, delay]) => delay === 2000);
        expect(index).toBeGreaterThanOrEqual(0);
        const handle = timeout.mock.results[index]!.value;
        view.unmount();
        expect(clear).toHaveBeenCalledWith(handle);
      } finally {
        view.unmount();
        timeout.mockRestore();
        clear.mockRestore();
        vi.useRealTimers();
      }
    });

    it('does not schedule feedback if the clipboard completes after the turn unmounts', async () => {
      vi.useFakeTimers();
      let finishCopy!: () => void;
      const writeText = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishCopy = resolve;
          }),
      );
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      const view = render(<MessageBubble message={makeMessage({ content: 'copy me' })} />);
      try {
        fireEvent.click(screen.getByLabelText('Copy message'));
        expect(writeText).toHaveBeenCalledWith('copy me');
        view.unmount();
        const pending = vi.getTimerCount();
        await act(async () => finishCopy());
        expect(vi.getTimerCount()).toBe(pending);
      } finally {
        view.unmount();
        vi.useRealTimers();
      }
    });
  });

  describe('pin indicator', () => {
    it('shows pin icon when message is pinned', () => {
      const msg = makeMessage({ metadata: { isPinned: true } });
      const { container, rerender } = render(<MessageBubble message={msg} />);
      const indicator = container.querySelector('svg.text-accent-text');
      expect(indicator).toBeInTheDocument();
      expect(indicator).toHaveClass('text-accent-text');
      expect(indicator).toHaveAttribute('aria-hidden', 'true');

      rerender(<MessageBubble message={makeMessage({ metadata: { isPinned: false } })} />);
      expect(container.querySelector('svg.text-accent-text')).not.toBeInTheDocument();
    });
  });

  describe('action row visibility', () => {
    const HOVER_GATE = 'group-hover:opacity-100';

    it('hides the row on an earlier assistant turn until hover or focus', async () => {
      const user = userEvent.setup();
      render(<MessageBubble message={makeMessage({ role: 'assistant', content: 'Earlier' })} />);
      const row = screen.getByTestId('message-action-row');
      expect(row).toHaveClass('opacity-0');
      expect(row).toHaveClass(HOVER_GATE);
      expect(row).toHaveClass('group-focus-within:opacity-100');
      const copy = screen.getByRole('button', { name: 'Copy message' });
      await user.tab();
      expect(copy).toHaveFocus();
      expect(row).toContainElement(document.activeElement as HTMLElement);
    });

    it('keeps the row visible on the latest assistant turn', () => {
      render(
        <MessageBubble
          message={makeMessage({ role: 'assistant', content: 'Latest' })}
          isLatestTurn
        />,
      );
      const row = screen.getByTestId('message-action-row');
      expect(row).toHaveClass('opacity-100');
      expect(row).not.toHaveClass('opacity-0');
    });

    it('hover-gates the user bubble row even on the latest turn and keeps it to edit, copy and more', async () => {
      const user = userEvent.setup();
      const onBranch = vi.fn();
      render(
        <MessageBubble
          message={makeMessage({ id: 'u-1' })}
          onEdit={vi.fn()}
          onBranch={onBranch}
          onPin={vi.fn()}
          isLatestTurn
        />,
      );
      const row = screen.getByTestId('message-action-row');
      expect(row).toHaveClass('opacity-0');
      expect(row).toHaveClass(HOVER_GATE);
      const labels = Array.from(row.querySelectorAll('button')).map((button) =>
        button.getAttribute('aria-label'),
      );
      expect(labels).toEqual(['Edit message', 'Copy message', 'More message actions']);

      await user.click(screen.getByLabelText('More message actions'));
      await user.click(screen.getByRole('menuitem', { name: 'Branch conversation from here' }));
      expect(onBranch).toHaveBeenCalledWith('u-1');
    });

    it('keeps read aloud, pin and the timestamp out of the assistant row', () => {
      render(
        <MessageBubble
          message={makeMessage({ role: 'assistant', content: 'Reply' })}
          onRegenerate={vi.fn()}
          onBranch={vi.fn()}
          onPin={vi.fn()}
          onReadAloud={vi.fn()}
          isReadAloudSupported
          isLatestTurn
        />,
      );
      const row = screen.getByTestId('message-action-row');
      const labels = Array.from(row.querySelectorAll('button')).map((button) =>
        button.getAttribute('aria-label'),
      );
      expect(labels).toEqual([
        'Copy message',
        'Good response',
        'Bad response',
        'Regenerate response',
        'Branch conversation from here',
        'More message actions',
      ]);
      expect(row.querySelector('time')).toBeNull();
    });
  });

  describe('regenerate model choice', () => {
    const options = [
      { id: 'model-a', name: 'Model A' },
      { id: 'model-b', name: 'Model B' },
    ];

    it('regenerates directly when the page offers no model choice', () => {
      const onRegenerate = vi.fn();
      render(
        <MessageBubble
          message={makeMessage({ id: 'msg-9', role: 'assistant', content: 'Reply' })}
          onRegenerate={onRegenerate}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Regenerate response' }));
      expect(onRegenerate).toHaveBeenCalledWith('msg-9');
    });

    it('names the retry under a question as starting again from that question', () => {
      const onRegenerate = vi.fn();
      render(
        <MessageBubble
          message={makeMessage({ id: 'question-1', role: 'user', content: 'First question' })}
          onRegenerate={onRegenerate}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Retry this message' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Retry from this message' }));
      expect(onRegenerate).toHaveBeenCalledWith('question-1');
    });

    it('offers the retry on a turn stopped before any text, which the stopped notice leaves to it', () => {
      const onRegenerate = vi.fn();
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-stopped',
            role: 'assistant',
            content: '',
            metadata: { finishReason: 'stopped' },
          })}
          onRegenerate={onRegenerate}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Regenerate response' }));
      expect(onRegenerate).toHaveBeenCalledWith('msg-stopped');
    });

    it('opens a menu with try again and the offered models, marking the current one', async () => {
      const user = userEvent.setup();
      const onRegenerate = vi.fn();
      const onRegenerateWithModel = vi.fn();
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-9',
            role: 'assistant',
            content: 'Reply',
            model: 'model-b',
          })}
          onRegenerate={onRegenerate}
          onRegenerateWithModel={onRegenerateWithModel}
          regenerateModelOptions={options}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Regenerate response' }));
      expect(onRegenerate).not.toHaveBeenCalled();
      const current = screen.getByRole('menuitem', { name: 'Model B' });
      expect(current.querySelector('svg')).not.toBeNull();
      expect(screen.getByRole('menuitem', { name: 'Model A' }).querySelector('svg')).toBeNull();

      await user.click(screen.getByRole('menuitem', { name: 'Model A' }));
      expect(onRegenerateWithModel).toHaveBeenCalledWith('msg-9', 'model-a');

      await user.click(screen.getByRole('button', { name: 'Regenerate response' }));
      await user.click(screen.getByRole('menuitem', { name: 'Try again' }));
      expect(onRegenerate).toHaveBeenCalledWith('msg-9');
    });
    it('offers and marks the promoted model for a Free reply while the promotion runs, and not after', async () => {
      const user = userEvent.setup();
      const promoted = AVAILABLE_MODELS.find(
        (model) => model.providerKey === 'anthropic' && !FREE_TRIAL_MODELS.includes(model.id),
      )!;
      const free = AVAILABLE_MODELS.find((model) => FREE_TRIAL_MODELS.includes(model.id))!;
      const onRegenerateWithModel = vi.fn();
      const reply = makeMessage({
        id: 'msg-promo',
        role: 'assistant',
        content: 'Reply',
        model: promoted.id,
      });
      const { rerender } = render(
        <MessageBubble
          message={reply}
          onRegenerate={vi.fn()}
          onRegenerateWithModel={onRegenerateWithModel}
          regenerateModelOptions={regenerateModelOptions([free, promoted], true, promoted.id)}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Regenerate response' }));
      const promotedItem = screen.getByRole('menuitem', { name: promoted.name });
      expect(promotedItem.querySelector('svg')).not.toBeNull();
      await user.click(promotedItem);
      expect(onRegenerateWithModel).toHaveBeenCalledWith('msg-promo', promoted.id);

      rerender(
        <MessageBubble
          message={reply}
          onRegenerate={vi.fn()}
          onRegenerateWithModel={onRegenerateWithModel}
          regenerateModelOptions={regenerateModelOptions([free, promoted], true, null)}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Regenerate response' }));
      expect(screen.queryByRole('menuitem', { name: promoted.name })).toBeNull();
      expect(screen.getByRole('menuitem', { name: free.name })).toBeTruthy();
    });
  });

  describe('streaming marker', () => {
    it('flags the assistant body while it streams so the caret can attach to the last block', () => {
      const { rerender } = render(
        <MessageBubble
          message={makeMessage({ role: 'assistant', content: 'Partial', isStreaming: true })}
        />,
      );
      expect(document.querySelector('.message-text')?.getAttribute('data-streaming')).toBe('true');

      rerender(
        <MessageBubble
          message={makeMessage({ role: 'assistant', content: 'Partial', isStreaming: false })}
        />,
      );
      expect(document.querySelector('.message-text')?.hasAttribute('data-streaming')).toBe(false);
    });

    it('never flags the user bubble', () => {
      render(<MessageBubble message={makeMessage({ isStreaming: true })} />);
      expect(document.querySelector('.message-text')?.hasAttribute('data-streaming')).toBe(false);
    });
  });

  describe('pin toggle button', () => {
    it('renders the pin action only when onPin is provided', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<MessageBubble message={makeMessage()} />);
      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.queryByRole('menuitemcheckbox', { name: 'Pin message' })).toBeNull();
      await user.keyboard('{Escape}');

      rerender(<MessageBubble message={makeMessage()} onPin={vi.fn()} />);
      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.getByRole('menuitemcheckbox', { name: 'Pin message' })).toBeInTheDocument();
    });

    it('calls onPin with the message id when clicked', async () => {
      const user = userEvent.setup();
      const onPin = vi.fn();
      render(<MessageBubble message={makeMessage({ id: 'msg-42' })} onPin={onPin} />);

      await user.click(screen.getByLabelText('More message actions'));
      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Pin message' }));
      expect(onPin).toHaveBeenCalledWith('msg-42');
    });

    it('reflects pinned state via its label and aria-checked', async () => {
      const user = userEvent.setup();
      render(
        <MessageBubble message={makeMessage({ metadata: { isPinned: true } })} onPin={vi.fn()} />,
      );
      await user.click(screen.getByLabelText('More message actions'));
      const item = screen.getByRole('menuitemcheckbox', { name: 'Unpin message' });
      expect(item).toHaveAttribute('aria-checked', 'true');
    });
  });

  describe('branch indicator', () => {
    it('shows git fork icon when hasBranches is true', () => {
      const msg = makeMessage({ role: 'assistant', content: 'branched' });
      const { container } = render(<MessageBubble message={msg} hasBranches />);
      const forkIcon = container.querySelector('.text-primary');
      expect(forkIcon).toBeInTheDocument();
    });

    it('renders persisted branch navigation and switches to the selected conversation', () => {
      const onSwitch = vi.fn();
      const msg = makeMessage({ id: 'fork-point', role: 'assistant', content: 'branched' });
      render(
        <MessageBubble
          message={msg}
          branchNavigation={{
            branches: [
              {
                id: 'conversation-main',
                name: 'Original',
                forkPointMessageId: 'fork-point',
              },
              {
                id: 'conversation-branch',
                name: 'Alternative',
                forkPointMessageId: 'fork-point',
              },
            ],
            activeBranchId: 'conversation-main',
            onSwitch,
          }}
        />,
      );

      expect(screen.getByText('1/2')).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText('Next branch'));
      expect(onSwitch).toHaveBeenCalledWith('conversation-branch');
    });

    // shell-nav-ia-gap-08: Branch is a PERSISTENT icon in the action row beside
    // copy/regenerate (Manus's "Continue in new task" placement), not a
    // dropdown entry. It must not be in both places, a duplicated control is
    // its own defect, so these assert the row and the menu's absence.
    it('creates a branch from the persistent action row, not the overflow menu', async () => {
      const user = userEvent.setup();
      const onBranch = vi.fn();
      const msg = makeMessage({ id: 'fork-point', role: 'assistant', content: 'branch me' });
      render(<MessageBubble message={msg} onBranch={onBranch} />);

      await user.click(screen.getByLabelText('Branch conversation from here'));
      expect(onBranch).toHaveBeenCalledWith('fork-point');

      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.queryByRole('menuitem', { name: /branch/i })).not.toBeInTheDocument();
    });

    it('disables duplicate branch creation while the request is in flight', async () => {
      render(
        <MessageBubble
          message={makeMessage({ role: 'assistant' })}
          onBranch={vi.fn()}
          isBranching
        />,
      );

      expect(screen.getByLabelText('Creating branch…')).toBeDisabled();
    });
  });

  describe('thinking steps', () => {
    const msgWithThinking = makeMessage({
      role: 'assistant',
      content: 'Answer',
      metadata: {
        thinkingSteps: ['Step A', 'Step B'],
      },
    });

    it('renders thinking process toggle button', () => {
      render(<MessageBubble message={msgWithThinking} />);
      expect(screen.getByLabelText('Toggle thinking process visibility')).toBeInTheDocument();
    });

    it('shows step count in toggle button', () => {
      render(<MessageBubble message={msgWithThinking} />);
      expect(screen.getByText(/Thinking process \(2 steps\)/)).toBeInTheDocument();
    });

    it('expands thinking steps on click', async () => {
      render(<MessageBubble message={msgWithThinking} />);
      const toggle = screen.getByLabelText('Toggle thinking process visibility');

      expect(screen.queryByText('Step A')).not.toBeInTheDocument();
      fireEvent.click(toggle);

      await waitFor(() => {
        expect(screen.getByText('Step A')).toBeInTheDocument();
        expect(screen.getByText('Step B')).toBeInTheDocument();
      });
    });

    it('collapses thinking steps on second click', async () => {
      render(<MessageBubble message={msgWithThinking} />);
      const toggle = screen.getByLabelText('Toggle thinking process visibility');

      fireEvent.click(toggle);
      await waitFor(() => expect(screen.getByText('Step A')).toBeInTheDocument());

      fireEvent.click(toggle);
      await waitFor(() => expect(screen.queryByText('Step A')).not.toBeInTheDocument());
    });
  });

  describe('token metadata in dropdown', () => {
    it('renders the catalog display name instead of a transport model identifier', async () => {
      const user = userEvent.setup();
      const modelName = getModelMetadataById(CHAT_MODEL_ID)?.name;
      expect(modelName).toBeTruthy();

      render(
        <MessageBubble
          message={makeMessage({ role: 'assistant', content: 'test', model: CHAT_MODEL_ID })}
        />,
      );

      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.getAllByText(modelName!).length).toBeGreaterThan(0);
      if (modelName !== CHAT_MODEL_ID) {
        expect(screen.queryByText(CHAT_MODEL_ID)).not.toBeInTheDocument();
      }
    });

    it('renders without error when tokensUsed and model are set', () => {
      const msg = makeMessage({
        role: 'assistant',
        content: 'test',
        metadata: { tokensUsed: 1234, model: CHAT_MODEL_ID },
      });
      // The token count appears inside the dropdown menu (portal) · just verify no render error
      expect(() => render(<MessageBubble message={msg} />)).not.toThrow();
    });

    it('does not resurrect a retired managed model identifier from historical messages', async () => {
      const user = userEvent.setup();
      const retiredFixtureId = 'fixture-retired-managed-model';
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'historical answer',
            model: retiredFixtureId,
          })}
        />,
      );

      await user.click(screen.getByLabelText('More message actions'));
      expect(screen.getAllByText('Unavailable model').length).toBeGreaterThan(0);
      expect(screen.queryByText(retiredFixtureId)).not.toBeInTheDocument();
    });
  });

  describe('reaction callbacks', () => {
    it('calls onReact with "up" when thumbs-up clicked', () => {
      const onReact = vi.fn();
      const msg = makeMessage({ id: 'msg-react', role: 'assistant', content: 'test' });
      render(<MessageBubble message={msg} onReact={onReact} />);

      fireEvent.click(screen.getByLabelText('Good response'));
      expect(onReact).toHaveBeenCalledWith('msg-react', 'up');
    });

    it('calls onReact with "down" when thumbs-down clicked', () => {
      const onReact = vi.fn();
      const msg = makeMessage({ id: 'msg-react', role: 'assistant', content: 'test' });
      render(<MessageBubble message={msg} onReact={onReact} />);

      fireEvent.click(screen.getByLabelText('Bad response'));
      expect(onReact).toHaveBeenCalledWith('msg-react', 'down');
    });

    it('does not show reaction buttons for user messages', () => {
      const onReact = vi.fn();
      const msg = makeMessage({ role: 'user', content: 'user msg' });
      render(<MessageBubble message={msg} onReact={onReact} />);

      expect(screen.queryByLabelText('Rate as good response')).not.toBeInTheDocument();
    });
  });

  describe('dropdown menu trigger', () => {
    it('renders "More message actions" trigger button', () => {
      const msg = makeMessage({ id: 'msg-pin', role: 'assistant', content: 'test' });
      render(<MessageBubble message={msg} onPin={vi.fn()} />);
      // The trigger is always rendered even before the menu opens
      expect(screen.getByLabelText('More message actions')).toBeInTheDocument();
    });

    it('renders more-actions button for user messages too', () => {
      const msg = makeMessage({ role: 'user', content: 'test' });
      render(<MessageBubble message={msg} onDelete={vi.fn()} />);
      expect(screen.getByLabelText('More message actions')).toBeInTheDocument();
    });

    it('callback props are passed correctly (onPin defined)', () => {
      const onPin = vi.fn();
      const msg = makeMessage({ id: 'msg-pin', role: 'assistant', content: 'test' });
      // Just verify that render doesn't throw when callbacks are provided
      expect(() => render(<MessageBubble message={msg} onPin={onPin} />)).not.toThrow();
    });

    it('callback props are passed correctly (onDelete defined)', () => {
      const onDelete = vi.fn();
      const msg = makeMessage({ id: 'msg-del', role: 'assistant', content: 'test' });
      expect(() => render(<MessageBubble message={msg} onDelete={onDelete} />)).not.toThrow();
    });

    it('callback props are passed correctly (onRegenerate for assistant)', () => {
      const onRegenerate = vi.fn();
      const msg = makeMessage({ id: 'msg-regen', role: 'assistant', content: 'test' });
      expect(() =>
        render(<MessageBubble message={msg} onRegenerate={onRegenerate} />),
      ).not.toThrow();
    });

    it('callback props are passed correctly (onEdit for user)', () => {
      const onEdit = vi.fn();
      const msg = makeMessage({ id: 'msg-edit', role: 'user', content: 'test' });
      expect(() => render(<MessageBubble message={msg} onEdit={onEdit} />)).not.toThrow();
    });
  });

  describe('animationIndex prop', () => {
    it('accepts animationIndex without errors', () => {
      expect(() => {
        render(<MessageBubble message={makeMessage()} animationIndex={3} />);
      }).not.toThrow();
    });

    it('defaults animationIndex to 0 when not provided', () => {
      expect(() => {
        render(<MessageBubble message={makeMessage()} />);
      }).not.toThrow();
    });
  });

  describe('no Tauri dependencies', () => {
    it('renders without window.__TAURI__ being defined', () => {
      // Ensure Tauri global is not set (web environment)
      expect((window as unknown as Record<string, unknown>)['__TAURI__']).toBeUndefined();

      // Component should render successfully without Tauri
      expect(() => {
        render(<MessageBubble message={makeMessage()} />);
      }).not.toThrow();
    });

    it('uses navigator.clipboard for copy, not Tauri invoke', async () => {
      const clipboardWrite = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: clipboardWrite },
        writable: true,
        configurable: true,
      });

      render(<MessageBubble message={makeMessage({ content: 'test content' })} />);
      fireEvent.click(screen.getByLabelText('Copy message'));

      await waitFor(() => {
        expect(clipboardWrite).toHaveBeenCalledWith('test content');
      });

      // Verify no Tauri invoke was used (window.__TAURI__ is not defined)
      expect((window as unknown as Record<string, unknown>)['__TAURI__']).toBeUndefined();
    });
  });

  // Regression: a non-renderable fenced code block (python/csv/json/generic) must
  // render EXACTLY ONCE. It used to render twice, once via <MarkdownContent> and
  // again via an inline <ArtifactBlock content={cleanedContent}> that re-parsed the
  // same body, producing the visible stacked duplicate ("PYTHON" skeleton over the
  // final "python" block). ArtifactBlock was removed from the message body; assert
  // the code text appears only once.
  describe('code block de-duplication', () => {
    it('renders a python code block exactly once (no ArtifactBlock duplicate)', () => {
      const sentinel = 'UNIQUE_PY_SENTINEL_42';
      const msg = makeMessage({
        id: 'msg-code',
        role: 'assistant',
        content: `Here is code:\n\n\`\`\`python\n${sentinel} = 1\nprint(${sentinel})\n\`\`\`\n`,
      });
      render(<MessageBubble message={msg} />);

      // python is not a renderable artifact, so cleanedContent keeps the fence and
      // MarkdownContent (mocked) renders it once. Count total occurrences in the DOM.
      const occurrences = (document.body.textContent?.split(sentinel).length ?? 1) - 1;
      // The sentinel appears twice inside the single rendered content (assignment +
      // print), but it must NOT be duplicated by a second renderer: with the mocked
      // MarkdownContent rendering content verbatim once, 2 occurrences === one render.
      expect(occurrences).toBe(2);
      expect(screen.getAllByTestId('markdown-content')).toHaveLength(1);
    });
  });

  describe('explicit artifact derivation', () => {
    beforeEach(() => {
      useArtifactsStore.getState().clearArtifacts();
      useChatStore.getState().setActiveConversation('conv-explicit-artifacts');
    });

    it('keeps an unmarked fenced HTML script example visible as inert source', () => {
      const source = '<script>alert("inert")</script>';
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-inert-html',
            role: 'assistant',
            content: `Example:\n\n\`\`\`html\n${source}\n\`\`\``,
            metadata: { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY },
          })}
        />,
      );

      expect(screen.getByTestId('markdown-content')).toHaveTextContent(source);
      expect(useArtifactsStore.getState().getMessageArtifacts('msg-inert-html')).toHaveLength(0);
      expect(screen.queryByRole('button', { name: /open artifact/i })).toBeNull();
    });

    it('promotes a complete unmarked HTML document to an artifact and keeps its source out of the transcript', () => {
      const page =
        '<!doctype html>\n<html lang="en">\n<head><title>Pricing</title></head>\n<body><h1>Pricing</h1></body>\n</html>';
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-complete-html',
            role: 'assistant',
            content: `Here is the page.\n\n\`\`\`html\n${page}\n\`\`\``,
            metadata: { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY },
          })}
        />,
      );

      expect(useArtifactsStore.getState().getMessageArtifacts('msg-complete-html')).toHaveLength(1);
      expect(screen.getByTestId('markdown-content')).not.toHaveTextContent('<body>');
    });

    it('shows prose written after an artifact under the artifact, not above it', async () => {
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-artifact-order',
            role: 'assistant',
            content:
              'Here is your calculator.\n\n```html\n<!-- @artifact -->\n<main>CALC</main>\n```\n\nPress Esc to clear.',
            metadata: { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY },
          })}
        />,
      );

      const preview = await screen.findByTestId('inline-interactive-artifact');
      const trailing = screen.getByTestId('message-trailing-prose');
      expect(trailing).toHaveTextContent('Press Esc to clear.');
      const lead = (await screen.findAllByTestId('markdown-content'))[0];
      if (!lead) throw new Error('the lead prose did not render');
      expect(lead).toHaveTextContent('Here is your calculator.');
      expect(lead).not.toHaveTextContent('Press Esc to clear.');
      expect(lead).not.toHaveTextContent('CALC');
      expect(
        preview.compareDocumentPosition(trailing) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(lead.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('promotes marked HTML while keeping its source out of the transcript', async () => {
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-marked-html',
            role: 'assistant',
            content: 'Preview:\n\n```html\n<!-- @artifact -->\n<main>EXPLICIT_PREVIEW</main>\n```',
            metadata: { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY },
          })}
        />,
      );

      expect(await screen.findByTestId('markdown-content')).not.toHaveTextContent(
        'EXPLICIT_PREVIEW',
      );
      await waitFor(() =>
        expect(useArtifactsStore.getState().getMessageArtifacts('msg-marked-html')).toHaveLength(1),
      );
      expect(screen.getByRole('button', { name: /open in panel/i })).toBeTruthy();
    });
  });

  // Raster-image attachment rendering (claude.ai parity): image attachments
  // render a real <img> thumbnail that opens the full-size lightbox on click,
  // with a graceful broken-image fallback. Non-image attachments keep a chip.
  describe('image attachment rendering', () => {
    const imageAttachment = {
      id: 'att-img-1',
      name: 'diagram.png',
      type: 'image/png',
      size: 2048,
      url: `blob:${window.location.origin}/att-img-1`,
    };

    it('renders an image attachment as a clickable thumbnail (not a plain link)', () => {
      render(<MessageBubble message={makeMessage({ attachments: [imageAttachment] })} />);
      const trigger = screen.getByRole('button', { name: /view diagram\.png full size/i });
      const img = screen.getByAltText('diagram.png') as HTMLImageElement;
      expect(img).toBeTruthy();
      expect(img.getAttribute('src')).toBe(imageAttachment.url);
      expect(trigger).toBeTruthy();
    });

    it('opens the full-size lightbox when the thumbnail is clicked', () => {
      render(<MessageBubble message={makeMessage({ attachments: [imageAttachment] })} />);
      expect(screen.queryByRole('dialog', { name: /image preview/i })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /view diagram\.png full size/i }));
      expect(screen.getByRole('dialog', { name: /image preview/i })).toBeTruthy();
    });

    it('shows a labelled fallback (no torn image) when the source fails to load', () => {
      render(<MessageBubble message={makeMessage({ attachments: [imageAttachment] })} />);
      const img = screen.getByAltText('diagram.png');
      fireEvent.error(img);
      // The <img> is replaced by a text fallback carrying the file name.
      expect(screen.queryByAltText('diagram.png')).toBeNull();
      expect(screen.getByText('diagram.png')).toBeTruthy();
    });

    it('keeps non-image attachments as an icon+name chip link', () => {
      const pdf = {
        id: 'att-pdf-1',
        name: 'report.pdf',
        type: 'application/pdf',
        size: 4096,
        url: `blob:${window.location.origin}/att-pdf-1`,
      };
      render(<MessageBubble message={makeMessage({ attachments: [pdf] })} />);
      const link = screen.getByRole('link', { name: /report\.pdf/i }) as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe(pdf.url);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.hasAttribute('download')).toBe(false);
      // Not rendered as an image thumbnail.
      expect(screen.queryByRole('button', { name: /view report\.pdf full size/i })).toBeNull();
    });

    it('downloads non-previewable attachments intentionally', () => {
      render(
        <MessageBubble
          message={makeMessage({
            attachments: [
              {
                id: 'att-text-1',
                name: 'notes.txt',
                type: 'text/plain',
                size: 120,
                url: '/api/files/att-text-1',
              },
            ],
          })}
        />,
      );

      const link = screen.getByRole('link', { name: /notes\.txt/i }) as HTMLAnchorElement;
      expect(link.getAttribute('download')).toBe('notes.txt');
      expect(link.hasAttribute('target')).toBe(false);
    });
  });

  describe('generated files (x_generated_files metadata)', () => {
    beforeEach(() => {
      useArtifactsStore.getState().clearArtifacts();
      useChatStore.getState().setActiveConversation('conv-generated-files');
    });

    const genFile = (overrides: Record<string, unknown> = {}) => ({
      id: 'gf-1',
      fileName: 'chart.png',
      mimeType: 'image/png',
      uri: '/api/files/gf-1',
      byteCount: 1024,
      kind: 'image',
      checksumSha256: 'a'.repeat(64),
      ...overrides,
    });

    it('renders an image generated file as a thumbnail that opens the lightbox', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Here is your chart.',
            metadata: { generatedFiles: [genFile()] },
          })}
        />,
      );
      const img = screen.getByAltText('chart.png') as HTMLImageElement;
      // Same-origin authenticated serve route, the renderable url shape.
      expect(img.getAttribute('src')).toBe('/api/files/gf-1');
      fireEvent.click(screen.getByRole('button', { name: /view chart\.png full size/i }));
      expect(screen.getByRole('dialog', { name: /image preview/i })).toBeTruthy();
    });

    it('projects an image generated file into the artifact panel without a duplicate inline card', async () => {
      render(
        <MessageBubble
          message={makeMessage({
            id: 'message-image-file',
            role: 'assistant',
            content: 'Here is your chart.',
            metadata: { generatedFiles: [genFile()] },
          })}
        />,
      );

      await waitFor(() =>
        expect(
          useArtifactsStore
            .getState()
            .getConversationArtifacts('conv-generated-files')
            .find((artifact) => artifact.id === 'genfile-gf-1'),
        ).toMatchObject({
          type: 'image',
          language: 'png',
          title: 'chart.png',
          content: '/api/files/gf-1',
          messageId: 'message-image-file',
        }),
      );
      expect(screen.queryByRole('button', { name: /open artifact: chart\.png/i })).toBeNull();
    });

    it('projects a persisted image-generation result into the artifact panel', async () => {
      render(
        <MessageBubble
          message={makeMessage({
            id: 'message-generated-image',
            role: 'assistant',
            content: '',
            metadata: {
              toolType: 'image-generation',
              imageUrl: '/api/files/generated-image',
              imageGenPrompt: 'A crystal robot beside a lake',
              imageGenModel: IMAGE_MODEL_ID,
            },
          })}
        />,
      );

      await waitFor(() =>
        expect(
          useArtifactsStore
            .getState()
            .getConversationArtifacts('conv-generated-files')
            .find((artifact) => artifact.id === 'generated-image-message-generated-image'),
        ).toMatchObject({
          type: 'image',
          language: 'png',
          title: 'A crystal robot beside a lake',
          content: '/api/files/generated-image',
          messageId: 'message-generated-image',
        }),
      );
      expect(
        screen.queryByRole('button', { name: /open artifact: a crystal robot beside a lake/i }),
      ).toBeNull();
    });

    it('renders a PDF generated file as an artifact card (PDF viewer path)', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Report attached.',
            metadata: {
              generatedFiles: [
                genFile({
                  id: 'gf-pdf',
                  fileName: 'report.pdf',
                  mimeType: 'application/pdf',
                  uri: '/api/files/gf-pdf',
                  kind: 'pdf',
                }),
              ],
            },
          })}
        />,
      );
      expect(screen.getByRole('button', { name: /open artifact: report\.pdf/i })).toBeTruthy();
      // The artifact card carries its own download; no second deliverable card.
      expect(screen.queryByTestId('deliverable-card')).toBeNull();
    });

    it('restores generated-file provenance onto a matching persisted PDF artifact', async () => {
      useArtifactsStore.getState().addArtifactForMessage(
        'message-1',
        {
          id: 'genfile-gf-pdf',
          type: 'document',
          language: 'pdf',
          title: 'report.pdf',
          content: '',
        },
        'conv-generated-files',
      );

      render(
        <MessageBubble
          message={makeMessage({
            id: 'message-1',
            role: 'assistant',
            content: 'Report attached.',
            metadata: {
              generatedFiles: [
                genFile({
                  id: 'gf-pdf',
                  fileName: 'report.pdf',
                  mimeType: 'application/pdf',
                  uri: '/api/files/gf-pdf',
                  kind: 'pdf',
                }),
              ],
            },
          })}
        />,
      );

      await waitFor(() =>
        expect(
          useArtifactsStore
            .getState()
            .getConversationArtifacts('conv-generated-files')
            .find((artifact) => artifact.id === 'genfile-gf-pdf')?.generatedFile,
        ).toEqual(expect.objectContaining({ uri: '/api/files/gf-pdf' })),
      );
    });

    const WORKBOOK_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const DECK_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

    const workbookFile = genFile({
      id: 'gf-xlsx',
      fileName: 'budget.xlsx',
      mimeType: WORKBOOK_MIME,
      uri: '/api/files/gf-xlsx',
      kind: 'xlsx',
    });
    const deckFile = genFile({
      id: 'gf-pptx',
      fileName: 'workshop.pptx',
      mimeType: DECK_MIME,
      uri: '/api/files/gf-pptx',
      kind: 'pptx',
    });

    const workbookBytes = () =>
      new JSZip()
        .file(
          'xl/worksheets/sheet1.xml',
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
            '<row r="1"><c r="A1" t="inlineStr"><is><t>Item</t></is></c><c r="B1" t="inlineStr"><is><t>Quantity</t></is></c></row>' +
            '<row r="2"><c r="A2" t="inlineStr"><is><t>Mugs</t></is></c><c r="B2"><v>3</v></c></row>' +
            '</sheetData></worksheet>',
        )
        .generateAsync({ type: 'arraybuffer' });
    const deckBytes = () =>
      new JSZip()
        .file(
          'ppt/slides/slide1.xml',
          '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
            '<p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Repair together</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
        )
        .generateAsync({ type: 'arraybuffer' });

    const cardFormatLine = (fileName: string) => {
      const open = screen.getByRole('button', { name: `Open artifact: ${fileName}` });
      return document.getElementById(open.getAttribute('aria-describedby') ?? '')?.textContent;
    };

    const saveOfficePreviewArtifacts = (messageId: string) => {
      const { addArtifactForMessage } = useArtifactsStore.getState();
      addArtifactForMessage(
        messageId,
        {
          id: 'genfile-gf-xlsx',
          type: 'spreadsheet',
          language: 'csv',
          title: 'budget.xlsx',
          content: 'Item,Quantity\nMugs,3',
        },
        'conv-generated-files',
      );
      addArtifactForMessage(
        messageId,
        {
          id: 'genfile-gf-pptx',
          type: 'presentation',
          language: 'markdown',
          title: 'workshop.pptx',
          content: '# Repair together',
        },
        'conv-generated-files',
      );
    };

    it('fills a freshly generated deck artifact with its slides once the file is read', async () => {
      const deck = await deckBytes();
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(() => gate.then(() => new Response(deck))),
      );
      try {
        render(
          <MessageBubble
            message={makeMessage({
              id: 'message-deck-fill',
              role: 'assistant',
              content: 'Your deck is ready.',
              metadata: { generatedFiles: [deckFile] },
            })}
          />,
        );
        // The bytes arrive only after the first render has run its effects.
        await act(async () => {
          await Promise.resolve();
        });
        release();
        await waitFor(() =>
          expect(
            useArtifactsStore
              .getState()
              .getConversationArtifacts('conv-generated-files')
              .find((artifact) => artifact.id === 'genfile-gf-pptx')?.content,
          ).toContain('Repair together'),
        );
        expect(useArtifactsStore.getState().getArtifactVersions('genfile-gf-pptx')).toHaveLength(1);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('names a generated workbook and deck by their file format, not their preview format', async () => {
      const workbook = await workbookBytes();
      const deck = await deckBytes();
      vi.stubGlobal(
        'fetch',
        vi.fn((uri: string) =>
          Promise.resolve(new Response(uri === workbookFile.uri ? workbook : deck)),
        ),
      );
      try {
        render(
          <MessageBubble
            message={makeMessage({
              id: 'message-office-fresh',
              role: 'assistant',
              content: 'Files attached.',
              metadata: { generatedFiles: [workbookFile, deckFile] },
            })}
          />,
        );

        await waitFor(() => expect(cardFormatLine('budget.xlsx')).toContain('Spreadsheet · XLSX'));
        await waitFor(() => expect(cardFormatLine('workshop.pptx')).toContain('Slides · PPTX'));
        expect(cardFormatLine('budget.xlsx')).not.toContain('CSV');
        expect(cardFormatLine('workshop.pptx')).not.toContain('MD');
        expect(screen.queryByTestId('deliverable-card')).toBeNull();
        expect(screen.queryByTestId('artifact-created-row')).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it.each([false, true])(
      'explains an oversized workbook and retains download (saved: %s)',
      async (saved) => {
        const oversized = await new JSZip()
          .file(
            'xl/worksheets/sheet1.xml',
            `<worksheet><row><c r="A1"><v>${'x'.repeat(MAX_FILE_TEXT_CHARS + 1)}</v></c></row></worksheet>`,
          )
          .generateAsync({ type: 'arraybuffer' });
        vi.stubGlobal(
          'fetch',
          vi.fn(() => Promise.resolve(new Response(oversized))),
        );
        const messageId = `message-office-oversized-${saved}`;
        try {
          if (saved) saveOfficePreviewArtifacts(messageId);
          render(
            <MessageBubble
              message={makeMessage({
                id: messageId,
                role: 'assistant',
                content: 'File attached.',
                metadata: { generatedFiles: [workbookFile] },
              })}
            />,
          );

          expect(
            await screen.findByText(`budget.xlsx: ${WORKBOOK_PREVIEW_TOO_LARGE}`),
          ).toBeTruthy();
          if (saved) {
            expect(screen.getByRole('button', { name: 'Download budget.xlsx' })).toBeTruthy();
            expect(cardFormatLine('budget.xlsx')).toContain('Spreadsheet · XLSX');
          } else {
            const download = screen.getByTestId('deliverable-card');
            expect(download.getAttribute('href')).toBe(workbookFile.uri);
            expect(download.getAttribute('download')).toBe(workbookFile.fileName);
            expect(screen.queryByRole('button', { name: 'Open artifact: budget.xlsx' })).toBeNull();
          }
        } finally {
          vi.unstubAllGlobals();
        }
      },
    );

    it.each([false, true])(
      'explains an oversized presentation and retains download (saved: %s)',
      async (saved) => {
        const oversized = await new JSZip()
          .file(
            'ppt/slides/slide1.xml',
            `<sld><sp><p><t>${'x'.repeat(MAX_FILE_TEXT_CHARS)}</t></p></sp></sld>`,
          )
          .generateAsync({ type: 'arraybuffer' });
        vi.stubGlobal(
          'fetch',
          vi.fn(() => Promise.resolve(new Response(oversized))),
        );
        const messageId = `message-presentation-oversized-${saved}`;
        try {
          if (saved) saveOfficePreviewArtifacts(messageId);
          render(
            <MessageBubble
              message={makeMessage({
                id: messageId,
                role: 'assistant',
                content: 'File attached.',
                metadata: { generatedFiles: [deckFile] },
              })}
            />,
          );

          expect(
            await screen.findByText(`workshop.pptx: ${PRESENTATION_PREVIEW_TOO_LARGE}`),
          ).toBeTruthy();
          expect(screen.getByRole('button', { name: 'Download workshop.pptx' })).toBeTruthy();
          expect(cardFormatLine('workshop.pptx')).toContain('Slides · PPTX');
        } finally {
          vi.unstubAllGlobals();
        }
      },
    );

    it('still opens a deck in the panel when its text cannot be read', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response('not a deck', { status: 500 }))),
      );
      try {
        render(
          <MessageBubble
            message={makeMessage({
              id: 'message-presentation-unreadable',
              role: 'assistant',
              content: 'File attached.',
              metadata: { generatedFiles: [{ ...deckFile, byteCount: 9 * 1024 * 1024 }] },
            })}
          />,
        );

        await waitFor(() => expect(cardFormatLine('workshop.pptx')).toContain('Slides · PPTX'));
        expect(screen.queryByTestId('deliverable-card')).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('keeps a saved workbook and deck on their file format and file download while the previews load again', async () => {
      const workbook = await workbookBytes();
      const fetchMock = vi.fn((_uri: string, init?: RequestInit) =>
        init?.signal ? Promise.resolve(new Response(workbook)) : new Promise<Response>(() => {}),
      );
      const createObjectURL = vi.fn((_blob: Blob) => 'blob:https://app.local/budget');
      const savedNames: string[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        savedNames.push(this.download);
      });
      const urlStatics = {
        createObjectURL: URL.createObjectURL,
        revokeObjectURL: URL.revokeObjectURL,
      };
      Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
      vi.stubGlobal('fetch', fetchMock);
      try {
        saveOfficePreviewArtifacts('message-office-saved');
        render(
          <MessageBubble
            message={makeMessage({
              id: 'message-office-saved',
              role: 'assistant',
              content: 'Files attached.',
              metadata: { generatedFiles: [workbookFile, deckFile] },
            })}
          />,
        );

        expect(cardFormatLine('budget.xlsx')).toContain('Spreadsheet · XLSX');
        expect(cardFormatLine('workshop.pptx')).toContain('Slides · PPTX');
        expect(screen.queryByTestId('deliverable-card')).toBeNull();
        expect(screen.queryByTestId('artifact-created-row')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Download budget.xlsx' }));
        await waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/files/gf-xlsx',
          expect.objectContaining({ signal: expect.any(AbortSignal) }),
        );
        const saved = createObjectURL.mock.calls[0]?.[0];
        expect(saved?.type).toBe(WORKBOOK_MIME);
        expect(saved?.size).toBe(workbook.byteLength);
        expect(savedNames).toEqual(['budget.xlsx']);
      } finally {
        Object.assign(URL, urlStatics);
        click.mockRestore();
        vi.unstubAllGlobals();
      }
    });

    it('keeps a saved workbook on its file format when the file can no longer be fetched', async () => {
      const fetchMock = vi.fn(() => Promise.resolve(new Response('gone', { status: 404 })));
      vi.stubGlobal('fetch', fetchMock);
      try {
        saveOfficePreviewArtifacts('message-office-gone');
        render(
          <MessageBubble
            message={makeMessage({
              id: 'message-office-gone',
              role: 'assistant',
              content: 'Files attached.',
              metadata: { generatedFiles: [workbookFile, deckFile] },
            })}
          />,
        );

        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(cardFormatLine('budget.xlsx')).toContain('Spreadsheet · XLSX');
        expect(cardFormatLine('workshop.pptx')).toContain('Slides · PPTX');
        expect(screen.queryByTestId('deliverable-card')).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('fetches CSV content same-origin and renders it as a spreadsheet artifact', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response('name,score\nada,10\n', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      try {
        render(
          <MessageBubble
            message={makeMessage({
              role: 'assistant',
              content: 'Data attached.',
              metadata: {
                generatedFiles: [
                  genFile({
                    id: 'gf-csv',
                    fileName: 'data.csv',
                    mimeType: 'text/csv',
                    uri: '/api/files/gf-csv',
                    kind: 'csv',
                  }),
                ],
              },
            })}
          />,
        );
        await waitFor(() =>
          expect(screen.getByRole('button', { name: /open artifact: data\.csv/i })).toBeTruthy(),
        );
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/files/gf-csv',
          expect.objectContaining({ credentials: 'same-origin' }),
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('fetches generated HTML source and renders it in the artifact workbench', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response('<h1>Sandbox report</h1>', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      try {
        render(
          <MessageBubble
            message={makeMessage({
              role: 'assistant',
              content: 'Dashboard attached.',
              metadata: {
                generatedFiles: [
                  genFile({
                    id: 'gf-html',
                    fileName: 'dashboard.html',
                    mimeType: 'text/html',
                    uri: '/api/files/gf-html',
                    kind: 'html',
                    surface: 'artifact',
                    previewable: true,
                  }),
                ],
              },
            })}
          />,
        );
        await waitFor(() =>
          expect(
            screen.getByRole('button', { name: /open artifact: dashboard\.html/i }),
          ).toBeTruthy(),
        );
        expect(fetchMock).toHaveBeenCalledWith(
          '/api/files/gf-html',
          expect.objectContaining({ credentials: 'same-origin' }),
        );
        expect(screen.queryByTestId('deliverable-card')).toBeNull();
        await waitFor(() =>
          expect(
            useArtifactsStore
              .getState()
              .getConversationArtifacts('conv-generated-files')
              .map((artifact) => artifact.title),
          ).toContain('dashboard.html'),
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('places generated plain text in the artifact workbench instead of stranding it as a link', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response('sandbox notes', { status: 200 })),
      );
      try {
        render(
          <MessageBubble
            message={makeMessage({
              role: 'assistant',
              content: 'Notes attached.',
              metadata: {
                generatedFiles: [
                  genFile({
                    id: 'gf-text',
                    fileName: 'notes.txt',
                    mimeType: 'text/plain',
                    uri: '/api/files/gf-text',
                    kind: 'other',
                    surface: 'artifact',
                    previewable: true,
                  }),
                ],
              },
            })}
          />,
        );
        await waitFor(() =>
          expect(screen.getByRole('button', { name: /open artifact: notes\.txt/i })).toBeTruthy(),
        );
        expect(screen.queryByTestId('deliverable-card')).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('falls back to an honest download chip when the CSV fetch fails', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 403 })));
      try {
        render(
          <MessageBubble
            message={makeMessage({
              role: 'assistant',
              content: 'Data attached.',
              metadata: {
                generatedFiles: [
                  genFile({
                    id: 'gf-csv2',
                    fileName: 'data.csv',
                    mimeType: 'text/csv',
                    uri: '/api/files/gf-csv2',
                    kind: 'csv',
                  }),
                ],
              },
            })}
          />,
        );
        const link = (await screen.findByRole('link', { name: /data\.csv/i })) as HTMLAnchorElement;
        expect(link.getAttribute('href')).toBe('/api/files/gf-csv2');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('gives a deliverable its type line and a download control', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Brief attached.',
            metadata: {
              generatedFiles: [
                genFile({
                  id: 'gf-md',
                  fileName: 'brief.md',
                  mimeType: 'text/markdown',
                  uri: '/api/files/gf-md',
                  byteCount: 2048,
                  kind: 'markdown',
                }),
              ],
            },
          })}
        />,
      );

      const card = screen.getByTestId('deliverable-card') as HTMLAnchorElement;
      expect(card.getAttribute('href')).toBe('/api/files/gf-md');
      expect(card.getAttribute('download')).toBe('brief.md');
      expect(screen.getByText('Document, MD · 2.0 KB')).toBeVisible();
    });

    it('renders non-renderable kinds (archive) as a download chip', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Bundle attached.',
            metadata: {
              generatedFiles: [
                genFile({
                  id: 'gf-zip',
                  fileName: 'bundle.zip',
                  mimeType: 'application/zip',
                  uri: '/api/files/gf-zip',
                  kind: 'archive',
                }),
              ],
            },
          })}
        />,
      );
      const link = screen.getByRole('link', { name: /bundle\.zip/i }) as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/api/files/gf-zip');
    });
  });

  describe('empty assistant turn notice', () => {
    const noOutputNotice = () => screen.queryByText(/finished without returning a response/i);

    it('reports an empty turn the model actually completed', () => {
      render(<MessageBubble message={makeMessage({ role: 'assistant', content: '' })} />);
      expect(noOutputNotice()).toBeInTheDocument();
    });

    it('stays quiet while the turn is paused for connector input', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            isStreaming: false,
            metadata: {
              tools: [
                { id: 'tool-1', name: 'connector_lookup', status: 'awaiting_input', input: {} },
              ],
            },
          } as never)}
        />,
      );
      expect(noOutputNotice()).toBeNull();
    });

    /**
     * Observed live on 2026-09-08: a project turn reached for code execution,
     * stopped for approval, and rendered this notice while the header read
     * "Approvals (1 pending)", the task dock read 1/2, and Approve and Reject
     * sat inside the activity row. Regenerate, which the notice recommends,
     * abandons the decision and repeats the same stop.
     *
     * The run status is deliberately `paused` here, not `awaiting-approval`:
     * that is what a real paused turn reported, because `task-state-changed`
     * overwrites the status `approval-requested` set. The unresolved approval
     * on the entry is what survives, so it is what the check reads.
     */
    it('stays quiet while the turn is holding an approval the user has not answered', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              agentActivity: {
                schemaVersion: 1,
                sessionId: 'session-1',
                turnId: 'turn-1',
                lastSequence: 1,
                startedAtMs: 0,
                updatedAtMs: 0,
                status: 'paused',
                entries: [
                  {
                    kind: 'tool',
                    id: 'tool:1',
                    toolCallId: 'call-1',
                    name: 'execute_code',
                    category: 'code-execution',
                    summary: 'Review Execute Code action',
                    status: 'awaiting-approval',
                    approval: { id: 'approval-1' },
                    startedAtMs: 0,
                  },
                ],
              },
            },
          })}
        />,
      );
      expect(noOutputNotice()).not.toBeInTheDocument();
    });

    it('reports the empty turn once that approval has been answered', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              agentActivity: {
                schemaVersion: 1,
                sessionId: 'session-1',
                turnId: 'turn-1',
                lastSequence: 2,
                startedAtMs: 0,
                updatedAtMs: 0,
                status: 'partial',
                entries: [
                  {
                    kind: 'tool',
                    id: 'tool:1',
                    toolCallId: 'call-1',
                    name: 'execute_code',
                    category: 'code-execution',
                    summary: 'Review Execute Code action',
                    status: 'failed',
                    approval: { id: 'approval-1', decision: 'denied' },
                    startedAtMs: 0,
                  },
                ],
              },
            },
          })}
        />,
      );
      expect(noOutputNotice()).toBeInTheDocument();
    });

    /**
     * A research run paused for approval streams its plan and no message text:
     * the queued queries and their Start/Cancel controls ARE the turn's output,
     * so the notice under them told the user the model had said nothing while
     * it was waiting on them.
     */
    it('shows one status for a running research turn, not a second tool row beneath the card', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              research: {
                phase: 'awaiting_approval',
                label: 'Review the plan to start searching',
                steps: [],
              },
              tools: [{ id: 'research-tool', name: 'web_search', status: 'completed' }],
            },
          })}
        />,
      );
      expect(screen.queryByRole('button', { name: /toggle tool timeline/i })).toBeNull();
    });

    it('stays quiet while a research plan is waiting for the user to start it', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              research: {
                phase: 'awaiting_approval',
                label: 'Review the plan to start searching',
                steps: [
                  {
                    id: 'plan-1',
                    type: 'search',
                    description: 'solid-state battery pilot lines 2026',
                    status: 'pending',
                  },
                ],
              },
            },
          })}
        />,
      );
      expect(noOutputNotice()).not.toBeInTheDocument();
    });

    /**
     * `AGI-28`: a finished run's report is durable, but the row that renders it
     * was not. When the client save of a research turn fails -- and its
     * metadata is the largest any turn produces, so it is the save most likely
     * to -- the server's own write is the only record, and a reload showed the
     * answer with no header, no phase and no plan. This is that reload: the
     * only research state present is the one the server projected from the
     * stored report.
     */
    it('rebuilds a finished research turn from the state the server stored', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Solid-state pilot lines reached 2 GWh in 2026. [1]',
            metadata: {
              research: {
                phase: 'complete',
                sources: 2,
                elapsedMs: 94_000,
                steps: [
                  {
                    id: 'plan-1',
                    type: 'search',
                    description: 'solid-state battery pilot lines 2026',
                    status: 'completed',
                  },
                ],
              },
              searchResults: [
                { url: 'https://example.com/a', title: 'Pilot lines', snippet: '' },
                { url: 'https://example.com/b', title: 'Capacity', snippet: '' },
              ],
            },
          })}
        />,
      );

      const activity = screen.getByTestId('research-activity');
      expect(activity).toHaveAttribute('aria-label', 'Deep research: Research complete');
      expect(activity).toHaveTextContent('Research complete');
      expect(screen.getByTestId('research-activity-facts')).toHaveTextContent('2 sources · 1m 34s');
      expect(screen.getByRole('button', { name: /view 2 sources/i })).toBeInTheDocument();
      fireEvent.click(activity);
      expect(useResearchPanelStore.getState()).toMatchObject({
        panelOpen: true,
        view: 'report',
        researchMessageId: 'msg-1',
      });
      expect(screen.queryByText(/<thinking>/)).toBeNull();
    });

    it('stays quiet on an empty turn the provider rejected, which has its own notice', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: {
              streamError: {
                message: 'The provider rejected this request. Try again, or choose another model.',
                code: '400',
                retryable: false,
              },
            },
          })}
        />,
      );
      expect(noOutputNotice()).not.toBeInTheDocument();
    });

    it('stays quiet on an empty turn whose finish reason is an error', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: '',
            metadata: { finishReason: 'error' },
          })}
        />,
      );
      expect(noOutputNotice()).not.toBeInTheDocument();
    });
  });

  describe('no-sources notice', () => {
    const noSourcesNotice = () => screen.queryByText('Web search found no results.');

    const codeExecutionActivity = {
      schemaVersion: 1 as const,
      sessionId: 's1',
      turnId: 't1',
      lastSequence: 1,
      status: 'completed' as const,
      startedAtMs: 0,
      updatedAtMs: 100,
      entries: [
        {
          kind: 'tool' as const,
          id: 'tool-1',
          toolCallId: 'call-1',
          name: 'code_execution',
          category: 'code-execution' as const,
          summary: 'Ran code',
          status: 'completed' as const,
          startedAtMs: 0,
          completedAtMs: 50,
        },
      ],
    };

    const failedFetchActivity = {
      schemaVersion: 1 as const,
      sessionId: 's1',
      turnId: 't1',
      lastSequence: 1,
      status: 'failed' as const,
      startedAtMs: 0,
      updatedAtMs: 100,
      entries: [
        {
          kind: 'tool' as const,
          id: 'tool-1',
          toolCallId: 'call-1',
          name: 'url_fetch',
          category: 'web-fetch' as const,
          summary: 'The tool failed for example.com',
          status: 'failed' as const,
          startedAtMs: 0,
          completedAtMs: 50,
        },
      ],
    };

    it('stays quiet on a search-enabled turn that never attempted a search (Pascal/code-execution)', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: "Here's the Pascal's triangle file.",
            metadata: {
              webSearchRequested: true,
              agentActivity: codeExecutionActivity,
            },
          })}
        />,
      );
      expect(noSourcesNotice()).not.toBeInTheDocument();
    });

    it('shows the notice when the user asked for a search and it produced zero sources', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Based on what I already know, here is an answer.',
            metadata: {
              webSearchRequested: true,
              webSearchAskedInText: true,
              agentActivity: failedFetchActivity,
            },
          })}
        />,
      );
      expect(noSourcesNotice()).toBeInTheDocument();
    });

    it('does not offer a search retry when the account cannot run another search', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Search could not run because the included allowance is exhausted.',
            metadata: {
              webSearchRequested: true,
              webSearchAskedInText: true,
              agentActivity: {
                schemaVersion: 1,
                sessionId: 's1',
                turnId: 't1',
                lastSequence: 1,
                status: 'completed',
                startedAtMs: 0,
                updatedAtMs: 100,
                entries: [
                  {
                    kind: 'tool',
                    id: 'search-1',
                    toolCallId: 'call-1',
                    name: 'web_search',
                    category: 'web-search',
                    summary:
                      'Web search unavailable: 20 included searches used in the last 30 days.',
                    status: 'failed',
                    unavailable: true,
                    startedAtMs: 0,
                    completedAtMs: 50,
                  },
                ],
              },
            },
          })}
          onRegenerate={vi.fn()}
        />,
      );

      expect(noSourcesNotice()).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Retry this response with web search' }),
      ).toBeNull();
    });

    it('stays quiet when the person declined the search the answer needed', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: DECLINED_WEB_SEARCH_ANSWER,
            metadata: {
              webSearchRequested: true,
              webSearchAskedInText: true,
              agentActivity: {
                schemaVersion: 1,
                sessionId: 's1',
                turnId: 't1',
                lastSequence: 3,
                status: 'completed',
                startedAtMs: 0,
                updatedAtMs: 100,
                entries: [
                  {
                    kind: 'tool',
                    id: 'search-1',
                    toolCallId: 'call-1',
                    name: 'web_search',
                    category: 'web-search',
                    summary: 'Tool use denied',
                    status: 'failed',
                    error: 'Tool use denied',
                    approval: { id: 'call-1', decision: 'denied' },
                    startedAtMs: 0,
                    completedAtMs: 50,
                  },
                ],
              },
            },
          })}
          onRegenerate={vi.fn()}
        />,
      );

      expect(screen.getByText(DECLINED_WEB_SEARCH_ANSWER)).toBeInTheDocument();
      expect(noSourcesNotice()).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Retry this response with web search' }),
      ).toBeNull();
    });

    it('stays quiet when only the toggle asked and the search produced zero sources', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Based on what I already know, here is an answer.',
            metadata: {
              webSearchRequested: true,
              agentActivity: failedFetchActivity,
            },
          })}
        />,
      );
      expect(noSourcesNotice()).not.toBeInTheDocument();
    });

    it('stays quiet when web search was never requested for the turn', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Based on what I already know, here is an answer.',
            metadata: {
              agentActivity: failedFetchActivity,
            },
          })}
        />,
      );
      expect(noSourcesNotice()).not.toBeInTheDocument();
    });
  });

  describe('search-not-invoked notice', () => {
    const notInvokedNotice = () => screen.queryByText('Answered without a web search.');

    it('names the real failure when a required search never ran', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'From what I recall, the headline was about the merger.',
            metadata: { webSearchRequested: true, webSearchAskedInText: true },
          })}
        />,
      );
      expect(notInvokedNotice()).toBeInTheDocument();
      expect(screen.queryByText('Web search found no results.')).not.toBeInTheDocument();
    });

    it('says the answer came from saved memories, not the own-knowledge notice, on a memory-grounded turn', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'You prefer window seats.',
            metadata: {
              webSearchRequested: true,
              webSearchAskedInText: true,
              memoryCitations: { count: 1, memories: [] },
            },
          })}
        />,
      );
      expect(screen.getByText('Answered from your memories.')).toBeInTheDocument();
      expect(notInvokedNotice()).not.toBeInTheDocument();
    });

    it('offers a one-click resend that requires the search', async () => {
      const onRegenerate = vi.fn();
      const user = userEvent.setup();
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'From what I recall, the headline was about the merger.',
            metadata: { webSearchRequested: true, webSearchAskedInText: true },
          })}
          onRegenerate={onRegenerate}
        />,
      );

      await user.click(
        screen.getByRole('button', { name: /send this turn again with a web search required/i }),
      );
      expect(onRegenerate).toHaveBeenCalledTimes(1);
    });

    it('stays quiet when search was merely switched on and the message never asked for one', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'ready',
            metadata: { webSearchRequested: true },
          })}
        />,
      );
      expect(notInvokedNotice()).not.toBeInTheDocument();
    });

    it('drops a Sources list the model wrote into the body once the panel lists the sources', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Starts at $2,499 [1].\n\nSources:\n[1]: apple.com\n[2]: 9to5mac.com',
            metadata: {
              tools: [{ name: 'web_search', status: 'completed' }],
              searchResults: [
                { url: 'https://www.apple.com/mac-studio/', title: 'Mac Studio' },
                { url: 'https://9to5mac.com/mac-studio', title: 'Mac Studio price' },
              ],
            } as never,
          })}
        />,
      );
      expect(screen.queryByText(/^Sources:/)).not.toBeInTheDocument();
      expect(screen.queryByText(/9to5mac\.com/)).not.toBeInTheDocument();
    });

    it('stays quiet once the search actually ran', () => {
      render(
        <MessageBubble
          message={makeMessage({
            role: 'assistant',
            content: 'Per Reuters, the headline was about the merger.',
            metadata: {
              webSearchRequested: true,
              tools: [{ name: 'web_search', status: 'completed' }],
              searchResults: [{ url: 'https://example.com', title: 'Example' }],
            } as never,
          })}
        />,
      );
      expect(notInvokedNotice()).not.toBeInTheDocument();
    });
  });

  describe('an answer a failure cut off part way', () => {
    it('repairs the cut like a Stop but states the failure, never the Stop notice', async () => {
      render(
        <MessageBubble
          message={makeMessage({
            id: 'msg-cut',
            role: 'assistant',
            content: 'Shorter wavelengths **scatter more',
            metadata: {
              finishReason: 'error',
              streamError: {
                message: 'The response was interrupted; what arrived is kept.',
                code: 'stream_interrupted',
              },
            } as never,
          })}
        />,
      );
      expect(await screen.findByTestId('markdown-content')).toHaveAttribute(
        'data-finished-answer',
        'stopped',
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Response failed: The response was interrupted; what arrived is kept.',
      );
      expect(screen.queryByText(/Response stopped/)).toBeNull();
    });
  });
});
