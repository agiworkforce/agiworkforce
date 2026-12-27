import { isSourceFaviconDomain } from '@agiworkforce/types';
import { cn } from '../lib/utils';
import { sourceFaviconPathFor } from '../lib/message-sources';
import { FaviconImage } from './FaviconImage';

const DEFAULT_MAX = 4;

function siteHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./u, '');
  } catch {
    return null;
  }
}

/**
 * A site's icon through our own address, never the address a source names for itself: that is a
 * third party, which would learn what the person read.
 */
export function siteFaviconSrc(host: string | null | undefined): string | undefined {
  return host && isSourceFaviconDomain(host) ? sourceFaviconPathFor(host) : undefined;
}

/** One favicon per site, in the order the sites first appear, up to `max`. */
export function sourceSiteHosts(sources: readonly { url: string }[], max = DEFAULT_MAX): string[] {
  const hosts: string[] = [];
  for (const source of sources) {
    const host = siteHost(source.url);
    if (host && !hosts.includes(host)) hosts.push(host);
    if (hosts.length >= max) break;
  }
  return hosts;
}

function SiteFavicon({ host }: { host: string }) {
  return (
    <FaviconImage
      src={siteFaviconSrc(host)}
      className="h-4 w-4 rounded-full ring-2 ring-background"
      fallbackClassName="h-4 w-4 rounded-full bg-background text-muted-foreground ring-2 ring-background"
    />
  );
}

/**
 * The sites a step read, as a row of overlapping favicons, the way ChatGPT and
 * Claude mark a search step. Decorative: the step's own label says how many
 * sources there were, so the icons carry no text of their own.
 */
export function SourceFaviconStack({
  sources,
  max = DEFAULT_MAX,
  className,
}: {
  sources: readonly { url: string }[];
  max?: number;
  className?: string;
}) {
  const hosts = sourceSiteHosts(sources, max);
  if (hosts.length === 0) return null;
  return (
    <span
      data-testid="source-favicon-stack"
      aria-hidden="true"
      className={cn(
        // Two sites without an icon would be two equal globes.
        'flex shrink-0 items-center -space-x-1 [&>[data-favicon-fallback]~[data-favicon-fallback]]:hidden',
        className,
      )}
    >
      {hosts.map((host) => (
        <SiteFavicon key={host} host={host} />
      ))}
    </span>
  );
}
