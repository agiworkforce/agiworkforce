import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  useUiTranslation,
} from '@agiworkforce/ui';
import type { WebImage, WebImagesCardBody } from '@agiworkforce/types';

import { cn } from '../lib/utils';

function httpsHref(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function siteName(sourceUrl: string): string {
  try {
    return new URL(sourceUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

interface ShownImage extends WebImage {
  site: string;
}

function shownImages(images: readonly WebImage[]): ShownImage[] {
  return images.flatMap((image) => {
    const imageUrl = httpsHref(image.imageUrl);
    const sourceUrl = httpsHref(image.sourceUrl);
    return imageUrl && sourceUrl
      ? [{ ...image, imageUrl, sourceUrl, site: siteName(sourceUrl) }]
      : [];
  });
}

export function WebImageStrip({
  body,
  className,
}: {
  body: WebImagesCardBody;
  className?: string;
}) {
  const { t } = useUiTranslation('chat');
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const [openUrl, setOpenUrl] = useState<string | null>(null);
  const images = shownImages(body.images).filter((image) => !failed.has(image.imageUrl));
  const open = images.find((image) => image.imageUrl === openUrl) ?? null;
  if (images.length === 0) return null;

  const markFailed = (imageUrl: string) =>
    setFailed((current) => (current.has(imageUrl) ? current : new Set(current).add(imageUrl)));
  const label = body.title ?? body.query;

  return (
    <figure data-web-images="" className={cn('not-prose my-3 min-w-0', className)}>
      <ul
        aria-label={t('webImages.rowLabel', 'Photos: {{label}}', { label })}
        className="flex snap-x gap-2 overflow-x-auto overscroll-x-contain pb-1"
      >
        {images.map((image) => (
          <li key={image.imageUrl} className="w-40 shrink-0 snap-start">
            <button
              type="button"
              onClick={() => setOpenUrl(image.imageUrl)}
              aria-label={t('webImages.viewLarger', 'View larger: {{title}}', {
                title: image.title,
              })}
              className="block w-full overflow-hidden rounded-xl bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
            >
              <img
                src={image.imageUrl}
                alt={image.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                {...(image.width && image.height
                  ? { width: image.width, height: image.height }
                  : {})}
                onError={() => markFailed(image.imageUrl)}
                className="h-28 w-full object-cover"
              />
            </button>
            <a
              href={image.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              title={image.title}
              className="mt-1 flex min-h-11 items-start truncate text-xs text-[var(--chat-text-secondary)] underline-offset-2 hover:underline sm:min-h-0"
            >
              <span className="truncate">{image.site}</span>
            </a>
          </li>
        ))}
      </ul>
      <Dialog
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) setOpenUrl(null);
        }}
      >
        {open ? (
          <DialogContent
            hideCloseButton
            aria-describedby={undefined}
            className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-4xl flex-col gap-0 overflow-hidden border border-[var(--chat-border)] bg-[var(--chat-bg)] p-0"
          >
            <div className="flex min-h-12 items-center justify-between gap-2 border-b border-[var(--chat-border-subtle)] px-4 py-2">
              <DialogTitle className="min-w-0 truncate text-sm font-medium">
                {open.title}
              </DialogTitle>
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="sm">
                  {t('webImages.close', 'Close')}
                </Button>
              </DialogClose>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center bg-[var(--chat-surface-hover)] p-2">
              <img
                src={open.imageUrl}
                alt={open.title}
                referrerPolicy="no-referrer"
                onError={() => {
                  markFailed(open.imageUrl);
                  setOpenUrl(null);
                }}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            </div>
            <div className="flex min-h-12 items-center px-4 py-2">
              <a
                href={open.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="truncate text-sm text-[var(--chat-text-secondary)] underline underline-offset-2"
              >
                {t('webImages.visitSource', 'Visit {{site}}', { site: open.site })}
              </a>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </figure>
  );
}

/** Whether a markdown image source names one of this row's photos, which is how an answer places the row. */
export function webImageRowMatches(body: WebImagesCardBody, src: string): boolean {
  const wanted = httpsHref(src.trim());
  return wanted !== null && body.images.some((image) => httpsHref(image.imageUrl) === wanted);
}
