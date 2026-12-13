import { useState, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import {
  View,
  PixelRatio,
  Platform,
  StyleSheet,
  unstable_TextAncestorContext as TextAncestorContext,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { Text } from '@/components/ui/Text';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import { renderMathMarkup } from '@agiworkforce/unified-chat/math-markup';
import { useTheme, useThemeColors, type ColorScheme } from '@/src/ui/theme';
import { codeFontFamily } from '@/src/ui/theme/codeFont';
import { chatTypography, spacing, typeScale } from '@/src/ui/theme/tokens';
import { colors as darkTokens } from '@/src/ui/theme/tokens';
import { speakMathMarkup } from '@/src/features/chat/utils/mathSpeech';
import {
  inlineFrameHeight,
  inlineViewDrop,
  type InlineTextMetrics,
} from '@/src/features/chat/utils/inlineViewPlacement';
import { InlineTextMetricsContext } from './inlineTextMetrics';
import { SideScroller } from './SideScroller';
import { katexStylesFor } from './mathKatexStyles';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import { contentColumnWidth } from '@/src/shared/layout/contentColumn';

interface MathBlockProps {
  latex: string;
  display: boolean;
  color?: string;
}

interface MathDocumentOptions {
  color?: string;
  fontSize?: number;
}

const MATH_DOCUMENT_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:";
const DISPLAY_PADDING = 20;
// TextKit takes a paragraph's line height from its first character, and a placeholder has none,
// so a formula that opened a paragraph would collapse that paragraph's line height. A zero-width
// non-joiner is a combining mark for line breaking, so it adds no break point and removes none:
// a zero-width space would let "(" end a line without its formula, and a joiner or word joiner
// would carry the word before it.
const INLINE_MATH_LEAD = '\u200C';
const INLINE_GUTTER = spacing['2xl'] * 2;
const MEASURED_SIZE_CACHE_SIZE = 256;
const MAX_RECLAIM_RECOVERIES = 3;

interface MathSize {
  height: number;
  width: number | null;
  baseline: number | null;
}

export interface InlineMathPlacement {
  height: number;
  baseline: number;
  fontScale: number;
  pixelRatio: number;
  platform: string;
  text?: InlineTextMetrics;
}

// The height of the slot an inline formula takes in its line. On iOS a view taller than the line
// is placed lower than inlineViewDrop says (seen on the iPad simulator: E = mc^2, 33 pt in a 26 pt
// line, landed 5.5 pt low), so a taller formula gets a slot one line high and hangs from its
// bottom, which keeps every slot inside the measured rule.
export function inlineMathSlotHeight(
  height: number,
  fontScale: number,
  platform: string,
  text: InlineTextMetrics = chatTypography.body,
): number {
  return platform === 'ios' ? Math.min(height, text.lineHeight * fontScale) : height;
}

// How far to move a measured inline formula so its baseline lands on the baseline of the text
// around it.
export function inlineMathShift({
  height,
  baseline,
  fontScale,
  pixelRatio,
  platform,
  text,
}: InlineMathPlacement): number {
  const slot = inlineMathSlotHeight(height, fontScale, platform, text);
  const formulaDescent = inlineFrameHeight(slot, pixelRatio) - slot + height - baseline;
  return formulaDescent - inlineViewDrop(platform, fontScale, text);
}

const measuredSizes = new Map<string, MathSize>();

function sizeKey(latex: string, display: boolean, fontSize: number): string {
  return `${display ? 'display' : 'inline'}:${fontSize}:${latex}`;
}

function rememberSize(key: string, size: MathSize) {
  measuredSizes.delete(key);
  measuredSizes.set(key, size);
  if (measuredSizes.size > MEASURED_SIZE_CACHE_SIZE) {
    const oldest = measuredSizes.keys().next().value;
    if (oldest !== undefined) measuredSizes.delete(oldest);
  }
}

function initialSize(display: boolean, key: string): MathSize {
  return measuredSizes.get(key) ?? { height: display ? 60 : 32, width: null, baseline: null };
}

export function readMathSize(data: string, display: boolean): MathSize | null {
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch (error) {
    console.warn('[MathBlock] Ignored invalid WebView message:', error);
    return null;
  }
  if (!message || typeof message !== 'object') return null;
  const { type, height, width, baseline } = message as Record<string, unknown>;
  if (type !== 'size' || typeof height !== 'number' || !(height > 0)) return null;
  const measuredWidth = typeof width === 'number' && width > 0 ? width : null;
  if (display) {
    return { height: height + DISPLAY_PADDING, width: measuredWidth, baseline: null };
  }
  return {
    height,
    width: measuredWidth,
    baseline: typeof baseline === 'number' && baseline >= 0 ? baseline : null,
  };
}

export function buildMathDocument(
  markup: string,
  display: boolean,
  colors: ColorScheme,
  options: MathDocumentOptions = {},
): string {
  const fontSize = options.fontSize ?? chatTypography.body.fontSize;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0"/>
<meta http-equiv="Content-Security-Policy" content="${MATH_DOCUMENT_POLICY}"/>
<style>${katexStylesFor(markup)}</style>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: transparent;
    color: ${options.color ?? colors.textPrimary};
    font-size: ${fontSize}px;
    overflow: hidden;
    width: 100%;
  }
  #math-root {
    padding: ${display ? '10px 12px' : '6px 6px 2px 4px'};
    display: inline-block;
    width: ${display ? 'max-content' : 'auto'};
    min-width: ${display ? '100%' : '0'};
    white-space: nowrap;
    text-align: ${display ? 'center' : 'left'};
    line-height: ${display ? '1.6' : 'normal'};
  }
  #math-baseline { display: inline-block; width: 0; height: 0; }
  .katex-display { margin: 0; }
</style>
</head>
<body>
<div id="math-root">${markup}${display ? '' : '<span id="math-baseline"></span>'}</div>
<script>
(function() {
  function reportSize() {
    try {
      var el = document.getElementById('math-root');
      var box = el.getBoundingClientRect();
      var marker = document.getElementById('math-baseline');
      window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'size',
        height: ${display ? 'el.scrollHeight' : 'Math.ceil(box.height)'},
        width: Math.ceil(box.width),
        baseline: marker ? marker.getBoundingClientRect().bottom - box.top : null
      }));
    } catch (e) {
      console.warn('[MathBlock] Failed to post rendered size:', e);
    }
  }
  var fonts = document.fonts;
  if (fonts && fonts.ready) {
    // Lay out first so the fonts this formula uses are already loading when ready is read.
    document.getElementById('math-root').getBoundingClientRect();
    fonts.ready.then(reportSize, reportSize);
  } else {
    reportSize();
  }
})();
</script>
</body>
</html>`;
}

export function MathBlock({ latex, display, color }: MathBlockProps) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const { contentWidth } = useResponsiveLayout();
  const inTextLine = useContext(TextAncestorContext) && !display;
  const text = useContext(InlineTextMetricsContext);
  const fontSize = chatTypography.body.fontSize * fontScale;
  const cacheKey = sizeKey(latex, display, fontSize);
  const [size, setSize] = useState<MathSize>(() => initialSize(display, cacheKey));
  const [frameWidth, setFrameWidth] = useState<number | null>(null);
  const [webViewError, setWebViewError] = useState(false);
  const [reclaims, setReclaims] = useState(0);

  const math = useMemo(() => renderMathMarkup(latex, display, 'htmlAndMathml'), [latex, display]);
  const html = useMemo(
    () =>
      math.ok
        ? buildMathDocument(math.markup, display, colors, {
            fontSize,
            ...(color ? { color } : {}),
          })
        : '',
    [math, display, colors, fontSize, color],
  );
  const spoken = useMemo(() => (math.ok ? speakMathMarkup(math.mathml) : ''), [math]);

  useEffect(() => {
    setWebViewError(false);
    setReclaims(0);
    setSize(initialSize(display, cacheKey));
  }, [cacheKey, display]);

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const measured = readMathSize(event.nativeEvent.data, display);
      if (!measured) return;
      rememberSize(cacheKey, measured);
      setSize((current) =>
        current.height === measured.height &&
        current.width === measured.width &&
        current.baseline === measured.baseline
          ? current
          : measured,
      );
    },
    [display, cacheKey],
  );

  const onFrameLayout = useCallback((event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    setFrameWidth((current) => (current === measured ? current : measured));
  }, []);

  if (!latex.trim()) return null;
  if (!math.ok || webViewError) return <MathFallback latex={latex} display={display} />;

  const onWebViewError = (error: unknown) => {
    console.warn('[MathBlock] WebView render failed:', error);
    setWebViewError(true);
  };

  const onReclaimed = () => {
    if (reclaims < MAX_RECLAIM_RECOVERIES) setReclaims((value) => value + 1);
    else setWebViewError(true);
  };

  const inlineLimit = Math.max(0, contentColumnWidth('reading', contentWidth) - INLINE_GUTTER);
  const limit = display ? frameWidth : inlineLimit;
  const overflows = size.width !== null && limit !== null && size.width > limit;
  const speech = spoken || latex;
  const shift =
    inTextLine && size.baseline !== null
      ? PixelRatio.roundToNearestPixel(
          inlineMathShift({
            height: size.height,
            baseline: size.baseline,
            fontScale,
            pixelRatio: PixelRatio.get(),
            platform: Platform.OS,
            text,
          }),
        )
      : 0;

  const webView = (
    <WebView
      key={reclaims}
      source={{ html }}
      style={styles.webView}
      scrollEnabled={false}
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      onMessage={onMessage}
      onError={(event) => onWebViewError(event.nativeEvent)}
      onHttpError={(event) => onWebViewError(event.nativeEvent)}
      onContentProcessDidTerminate={onReclaimed}
      onRenderProcessGone={onReclaimed}
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={(req) =>
        req.url === 'about:blank' || req.url === 'about:srcdoc'
      }
      javaScriptEnabled
      domStorageEnabled={false}
      allowsInlineMediaPlayback={false}
      mediaPlaybackRequiresUserAction
      bounces={false}
      overScrollMode="never"
    />
  );
  const frame: ReactNode = overflows ? (
    <SideScroller
      testID="math-scroll"
      bounces={false}
      showsHorizontalScrollIndicator
      contentContainerStyle={{ width: size.width ?? undefined, height: size.height }}
    >
      {webView}
    </SideScroller>
  ) : (
    webView
  );

  const slotHeight = inTextLine
    ? inlineMathSlotHeight(size.height, fontScale, Platform.OS, text ?? undefined)
    : size.height;
  const hangs = slotHeight < size.height;
  const block = (
    <View
      onLayout={display ? onFrameLayout : undefined}
      style={[
        display ? styles.blockContainer : styles.inlineContainer,
        { height: slotHeight },
        hangs ? styles.hangingSlot : null,
        !display && size.width !== null ? { width: overflows ? inlineLimit : size.width } : null,
        shift !== 0 ? { transform: [{ translateY: shift }] } : null,
      ]}
      accessibilityLabel={display ? `Math equation: ${speech}` : `Inline math: ${speech}`}
      accessibilityRole="image"
    >
      {hangs ? (
        <View testID="inline-math-hanging" style={[styles.hangingFormula, { height: size.height }]}>
          {frame}
        </View>
      ) : (
        frame
      )}
    </View>
  );
  if (!inTextLine || Platform.OS !== 'ios') return block;
  return (
    <>
      <Text variant="inline">{INLINE_MATH_LEAD}</Text>
      {block}
    </>
  );
}

export function MathFallback({ latex, display }: MathBlockProps) {
  const colors = useThemeColors();
  if (display) {
    return (
      <View style={[styles.fallbackBlock, { backgroundColor: `${colors.teal}14` }]}>
        <Text style={styles.fallbackText} selectable>
          {latex}
        </Text>
      </View>
    );
  }
  return (
    <Text style={[styles.fallbackInline, { backgroundColor: `${colors.teal}14` }]} selectable>
      {` ${latex} `}
    </Text>
  );
}

const styles = StyleSheet.create({
  blockContainer: {
    width: '100%',
    borderRadius: 6,
    marginVertical: 6,
    overflow: 'hidden',
  },
  inlineContainer: {
    borderRadius: 4,
    overflow: 'hidden',
    alignSelf: 'flex-start',
    minWidth: 40,
  },
  hangingSlot: {
    overflow: 'visible',
  },
  hangingFormula: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  webView: {
    flex: 1,
    backgroundColor: darkTokens.transparent,
  },
  fallbackBlock: {
    borderRadius: 6,
    padding: 8,
    marginVertical: 6,
  },
  fallbackText: {
    fontFamily: codeFontFamily,
    fontStyle: 'italic',
    fontSize: typeScale.subhead,
    textAlign: 'center',
    lineHeight: 22,
  },
  fallbackInline: {
    fontFamily: codeFontFamily,
    fontStyle: 'italic',
    fontSize: typeScale.footnote,
  },
});
