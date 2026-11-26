import { useState } from 'react';

import { cn } from '../lib/utils';

const DEFAULT_MAX = 4;

function siteHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./u, '');
  } catch {
    return null;
  }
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
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span
        aria-hidden="true"
        className="flex h-4 w-4 items-center justify-center rounded-full bg-muted text-[9px] font-medium uppercase text-muted-foreground ring-2 ring-background"
      >
        {host.charAt(0)}
      </span>
    );
  }
  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-4 w-4 rounded-full bg-background object-contain ring-2 ring-background"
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
      className={cn('flex shrink-0 items-center -space-x-1', className)}
    >
      {hosts.map((host) => (
        <SiteFavicon key={host} host={host} />
      ))}
    </span>
  );
}
