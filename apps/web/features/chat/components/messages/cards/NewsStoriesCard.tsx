'use client';

import { safeExternalHref } from '@agiworkforce/unified-chat';
import { sourceFaviconUrl } from '../../../utils/research-sources';
import { storyAge, type NewsStory } from '../../../utils/news-stories';

export function NewsStoriesCard({ stories, now }: { stories: NewsStory[]; now?: Date }) {
  // A search result's address is untrusted: `javascript://host/%0a...` has a host
  // and a long path, so it passes the story filter but must never become a link.
  const linked = stories.flatMap((story) => {
    const href = safeExternalHref(story.url);
    return href ? [{ story, href }] : [];
  });
  if (linked.length === 0) return null;
  return (
    <section aria-label="Top stories" data-testid="news-stories" className="my-3">
      <p className="mb-2 text-xs font-medium text-[color:var(--chat-text-muted)]">Top stories</p>
      <ul className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
        {linked.map(({ story, href }) => {
          const favicon = sourceFaviconUrl(story.url, story.favicon);
          return (
            <li key={story.url} className="w-60 shrink-0 snap-start">
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="news-story"
                className="flex h-full min-h-28 flex-col gap-2 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] p-3 transition-colors hover:bg-[var(--chat-border)]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-[color:var(--chat-text-muted)]">
                  {favicon ? (
                    <img src={favicon} alt="" className="size-4 shrink-0 rounded-sm" />
                  ) : null}
                  <span className="truncate">{story.outlet}</span>
                  {story.publishedAt ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{storyAge(story.publishedAt, now)}</span>
                    </>
                  ) : null}
                </span>
                <span className="line-clamp-3 text-sm font-medium leading-snug text-[color:var(--chat-text-primary)]">
                  {story.title}
                </span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
