import { cn } from '../lib/utils';
import { truncate } from '../lib/utils';
import type { Citation } from '../lib/types';
import { safeExternalHref } from './markdown/citationMarkers';
import { FaviconImage } from './FaviconImage';
import { siteFaviconSrc } from './SourceFaviconStack';

interface CitationPillProps {
  citation: Citation;
  className?: string;
}

export function CitationPill({ citation, className }: CitationPillProps) {
  const label = citation.domain || citation.title;
  const displayText = truncate(label, 20);
  const fullTitle = citation.title || citation.url;
  const href = safeExternalHref(citation.url);

  if (!href) {
    return (
      <span
        title={fullTitle}
        className={cn(
          'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-compact',
          'bg-[var(--chat-surface-hover)] text-[var(--chat-text-secondary)] text-caption',
          className,
        )}
      >
        <span className="truncate">{displayText}</span>
      </span>
    );
  }

  const handleClick = () => {
    window.open(href, '_blank', 'noopener,noreferrer');
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      title={fullTitle}
      aria-label={`Open citation: ${fullTitle}`}
      className={cn(
        'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-compact',
        'bg-[var(--chat-surface-hover)] text-[var(--chat-text-secondary)] text-caption',
        'hover:bg-[var(--chat-surface-overlay)] cursor-pointer transition-colors',
        className,
      )}
    >
      <FaviconImage
        src={siteFaviconSrc(new URL(href).hostname)}
        size={12}
        className="h-3 w-3 shrink-0 rounded-detail"
        fallbackClassName="h-3 w-3 shrink-0"
      />
      <span className="truncate">{displayText}</span>
      {citation.additionalCount !== undefined && citation.additionalCount > 0 && (
        <span className="text-[var(--chat-text-muted)]">+{citation.additionalCount}</span>
      )}
    </button>
  );
}
