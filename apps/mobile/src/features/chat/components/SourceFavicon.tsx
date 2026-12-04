import { useState } from 'react';
import { Image } from 'expo-image';
import { Globe } from 'lucide-react-native';
import { parseSourceFaviconDomain, SOURCE_FAVICON_DOMAIN_PARAM } from '@agiworkforce/types';
import { citationPublisherDomain } from '@agiworkforce/unified-chat/citation-publisher';
import { sourceFaviconPathFor } from '@agiworkforce/unified-chat/message-sources';
import { API_URL } from '@/lib/constants';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { radii, useThemeColors, type ColorScheme } from '@/src/ui/theme';

export interface FaviconSource {
  readonly url: string;
  readonly title?: string;
}

/**
 * The publisher's icon through our own server's icon route. A source's own
 * favicon address names a third party, which would learn what the person read,
 * so it is never used.
 */
export function sourceFaviconUri(source: FaviconSource, apiBase: string = API_URL): string | null {
  const domain = citationPublisherDomain(source);
  if (!domain) return null;
  const checked = parseSourceFaviconDomain(
    new URLSearchParams([[SOURCE_FAVICON_DOMAIN_PARAM, domain]]),
  );
  return checked ? `${apiBase}${sourceFaviconPathFor(checked)}` : null;
}

/**
 * A source's site icon on a light plate, so a dark mark stays visible in the
 * dark theme. An image is not a fetch, so egressGuard never sees it: the icon
 * loads only while the app mode is Cloud, and Local, a missing domain or a
 * failed load shows a neutral globe, never a letter.
 */
export function SourceFavicon({
  source,
  size,
  colors,
}: {
  source: FaviconSource;
  size: number;
  colors?: ColorScheme;
}) {
  const themeColors = useThemeColors();
  const palette = colors ?? themeColors;
  const cloud = useChatAppModeStore((state) => state.appMode === 'cloud');
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const uri = cloud ? sourceFaviconUri(source) : null;

  if (!uri || failedUri === uri) {
    return <Globe testID="source-favicon-globe" size={size} color={palette.textMuted} />;
  }

  return (
    <Image
      testID="source-favicon"
      source={{ uri }}
      recyclingKey={uri}
      cachePolicy="memory-disk"
      contentFit="contain"
      accessible={false}
      onError={() => setFailedUri(uri)}
      style={{
        width: size,
        height: size,
        borderRadius: radii.full,
        backgroundColor: palette.white,
      }}
    />
  );
}
