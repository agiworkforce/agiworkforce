'use client';

import { useEffect, useState, type ComponentType } from 'react';
import type {
  MarkdownContentProps,
  StreamingMarkdownContentProps,
} from '@agiworkforce/unified-chat';
import { preloadTranscriptMarkdown } from '../../lib/preload-transcript-markdown';

const TRY_AGAIN_MS = 5_000;

type Renderer = 'MarkdownContent' | 'StreamingMarkdownContent';

/**
 * Loads a renderer of message text. Without a connection the words are shown as they are until
 * it arrives: a renderer that fails to load would take the whole conversation off the screen.
 */
function load<Props extends { content: string }>(renderer: Renderer) {
  const read = async () =>
    (await preloadTranscriptMarkdown())?.[renderer] as ComponentType<Props> | undefined;

  function PlainWords(props: Props) {
    const [Loaded, setLoaded] = useState<ComponentType<Props> | null>(null);
    useEffect(() => {
      if (Loaded) return undefined;
      let left = false;
      const tryAgain = () =>
        void read().then((loaded) => {
          if (loaded && !left) setLoaded(() => loaded);
        });
      const timer = setInterval(tryAgain, TRY_AGAIN_MS);
      window.addEventListener('online', tryAgain);
      return () => {
        left = true;
        clearInterval(timer);
        window.removeEventListener('online', tryAgain);
      };
    }, [Loaded]);
    return Loaded ? (
      <Loaded {...props} />
    ) : (
      <div className="whitespace-pre-wrap break-words">{props.content}</div>
    );
  }

  return async (): Promise<ComponentType<Props>> => (await read()) ?? PlainWords;
}

export const loadMarkdownContent = load<MarkdownContentProps>('MarkdownContent');
export const loadStreamingMarkdownContent = load<StreamingMarkdownContentProps>(
  'StreamingMarkdownContent',
);
