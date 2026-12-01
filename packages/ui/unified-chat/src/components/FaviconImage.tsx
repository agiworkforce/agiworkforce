import { useCallback, useState } from 'react';
import { Globe } from 'lucide-react';

import { cn } from '../lib/utils';

/**
 * A site's icon on a light plate, so a dark glyph (the New York Times mark is
 * near-black on transparent) stays visible in the dark theme. A missing,
 * failed or empty image becomes a neutral globe, never a letter or a blank disc.
 */
export function FaviconImage({
  src,
  className,
  fallbackClassName,
  size,
}: {
  src: string | undefined;
  className: string;
  fallbackClassName: string;
  size?: number;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const attach = useCallback(
    (node: HTMLImageElement | null) => {
      if (node && src && node.complete && node.naturalWidth === 0) setFailedSrc(src);
    },
    [src],
  );

  if (!src || failedSrc === src) {
    return <Globe aria-hidden="true" data-favicon-fallback="" className={fallbackClassName} />;
  }

  return (
    <img
      ref={attach}
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      {...(size ? { width: size, height: size } : {})}
      className={cn('bg-[var(--plate-fill)] object-contain', className)}
      onError={() => setFailedSrc(src)}
    />
  );
}
