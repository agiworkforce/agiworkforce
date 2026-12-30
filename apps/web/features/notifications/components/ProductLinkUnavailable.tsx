import Link from 'next/link';
import type { ProductLinkTarget, ProductLinkUnavailableState } from '@agiworkforce/types';
import { PageTitle } from '@shared/components/PaneTitle';

const NOUN: Record<ProductLinkTarget, string> = {
  chat: 'chat',
  file: 'file',
  artifact: 'artifact',
  work: 'Task',
  research: 'research report',
  schedule: 'schedule',
  'browser-task': 'browser task',
};

const RETURN: Record<ProductLinkTarget, { href: string; label: string }> = {
  chat: { href: '/chat', label: 'Back to chats' },
  file: { href: '/chat/library', label: 'Open Library' },
  artifact: { href: '/chat/library?surface=artifact', label: 'Open Library' },
  work: { href: '/tasks', label: 'Open Tasks' },
  research: { href: '/chat', label: 'Back to chats' },
  schedule: { href: '/chat/schedules', label: 'Open Scheduled' },
  'browser-task': { href: '/tasks', label: 'Open Tasks' },
};

export function productLinkUnavailableCopy(
  target: ProductLinkTarget,
  state: ProductLinkUnavailableState,
): { title: string; body: string } {
  const noun = NOUN[target];
  switch (state) {
    case 'deleted':
      return {
        title: `This ${noun} was deleted`,
        body:
          target === 'file' || target === 'artifact'
            ? "It's in Recently deleted in Library. You can still restore it."
            : 'It was deleted, or its chat was.',
      };
    case 'expired':
      return {
        title: `This ${noun} has ended`,
        body: 'It reached its end date. See past runs or create a new one in Schedules.',
      };
    case 'unauthorized':
      return {
        title: 'You don’t have access to this',
        body: `This ${noun} isn't available to this account and workspace. Switch account or workspace, or ask its owner to share it.`,
      };
    case 'not_found':
      return {
        title: `This ${noun} isn’t available`,
        body: "This link doesn't lead anywhere. The item may be deleted.",
      };
  }
}

export function ProductLinkUnavailable({
  target,
  state,
}: {
  target: ProductLinkTarget;
  state: ProductLinkUnavailableState;
}) {
  const { title, body } = productLinkUnavailableCopy(target, state);
  const back = RETURN[target];
  return (
    <section
      data-testid="product-link-unavailable"
      data-state={state}
      className="mx-auto flex min-h-full w-full max-w-[30rem] flex-col items-center justify-center gap-3 px-4 py-16 text-center"
    >
      <PageTitle>{title}</PageTitle>
      <p className="text-sm leading-relaxed text-[var(--chat-text-secondary)]">{body}</p>
      <Link
        href={back.href}
        className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-[var(--chat-surface-hover)] px-4 text-sm font-medium text-[var(--chat-text-primary)] outline-none transition-colors hover:bg-[var(--chat-surface-elevated)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
      >
        {back.label}
      </Link>
    </section>
  );
}
