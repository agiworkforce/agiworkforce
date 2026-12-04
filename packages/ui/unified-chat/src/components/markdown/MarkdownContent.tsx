import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { defaultUrlTransform, type UrlTransform } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import * as Tooltip from '@radix-ui/react-tooltip';
import { Button, useUiTranslation } from '@agiworkforce/ui';
import { cn } from '../../lib/utils';
import {
  imageTitle,
  markdownImageSource,
  readableImageAlt,
  trustedImageKeys,
} from './markdownImageSources';
import { MARKDOWN_SANITIZE_SCHEMA, SANITIZED_ID_PREFIX } from './markdownSanitizeSchema';
import { preprocessMath } from './preprocessMath';
import { completeFinalBlock, dropOpenLinkDestination } from './completeInlineTokens';
import { isLengthFinishReason } from '../../lib/continue-generation';
import { reactNodeText } from './reactNodeText';
import {
  rehypeStreamReveal,
  STREAM_REVEAL_ATTRIBUTE,
  type StreamRevealChunk,
} from './rehypeStreamReveal';
import { StreamRevealSpan } from './StreamRevealSpan';
import { MarkdownTable } from './MarkdownTable';
import { ScrollEdgeCues, useScrollEdges } from '../ScrollEdgeCue';
import { restoreHyphenatedLabels } from './checklistLabels';
import { CodeBlock, rendersCodeBlock } from './CodeBlock';
import { CodeBlockEditorContext } from './codeBlockEditor';
import { extractSvgSlides } from './svgGallery';
import { SvgConceptGallery } from './SvgConceptGallery';
import { LITERAL_HTML_REMARK_PLUGINS, REMARK_PLUGINS } from './remarkPlugins';
import { StreamTailContext, useIsStreamTail } from './streamTailContext';
import { EmailBlock } from './EmailBlock';
import { EmailFenceOffsetContext } from './EmailSendContext';
import { WritingBlock } from './WritingBlock';
import {
  RichBlockEditContext,
  RichBlockEditScope,
  type AssistantFenceEditHandler,
} from './RichBlockEdit';
import { EMAIL_BLOCK_LANGUAGE, isRichBlockLanguage, parseEmailBlock } from './richBlocks';
import { AnswerSurface } from './AnswerSurface';
import { isAnswerSurfaceLanguage, liftAnswerBadges } from './answerSurfaces';
import { settleStreamingFence, writingLabel } from './assistantFence';
import { FollowUpActionProvider } from './FollowUpAction';
import {
  TaskItemIndexContext,
  TaskToggleContext,
  taskIndexAtOffset,
  type TaskToggle,
} from './taskList';
import {
  CITATION_GROUP_HREF_PATTERN,
  CITATION_HREF_PATTERN,
  collapseRepeatedSoleSource,
  findCitationIndexForUrl,
  isCitationOnlyLinkText,
  linkifyCitationMarkers,
  normalizeCitationUrl,
  stripTrackingParams,
} from './citationMarkers';
import { CitationChip, CitationsContext, useMarkdownCitations } from './CitationChip';
import { citationForMarker } from '../../lib/message-sources';
import type { CitationItem, MarkdownCitation } from './CitationChip';
import type { Components } from 'react-markdown';
import { ArrowUpRight, Check, Image as ImageIcon, ImageOff } from 'lucide-react';
import 'katex/dist/katex.min.css';
import './math-layout.css';
import { approvedImageKeys, NO_TRUSTED_IMAGES, TrustedImagesContext } from './ImageTrust';
import { AnswerImageRendererContext } from './AnswerImage';
import { useHostBridge } from '../../lib/hostBridge';
import {
  remarkGeneratedFileLinks,
  useGeneratedFileLinks,
  type GeneratedFileLink,
} from './generatedFileLinks';

const IMAGE_LOADING_PLACEHOLDER_CLASS = 'aspect-[4/3] w-full max-w-sm';
const IMAGE_NOTICE_CLASS =
  'my-2 inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground';
const LinkContentContext = createContext(false);

const IMAGE_MAX_RETRIES = 2;

const UnavailableImage = ({
  alt,
  href,
  onRetry,
}: {
  alt?: string;
  href?: string;
  onRetry?: () => void;
}) => {
  const { t } = useUiTranslation('chat');
  const failed = t('markdown.imageFailed', 'Image failed to load');
  return (
    <span className={cn(IMAGE_NOTICE_CLASS, 'flex-wrap gap-y-1.5')}>
      <ImageOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span
        role="img"
        aria-label={
          alt ? t('markdown.imageFailedLabel', 'Image failed to load: {{alt}}', { alt }) : failed
        }
        className="min-w-0 truncate"
      >
        {alt || failed}
      </span>
      {onRetry ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="pointer-coarse:min-h-11"
          onClick={onRetry}
        >
          {t('markdown.retryImage', 'Retry')}
        </Button>
      ) : null}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          download
          className="text-primary hover:underline"
        >
          {t('markdown.downloadImage', 'Download image')}
        </a>
      ) : null}
    </span>
  );
};

const BlockedImage = ({
  host,
  alt,
  onLoad,
}: {
  host: string;
  alt?: string;
  onLoad?: () => void;
}) => {
  const { t } = useUiTranslation('chat');
  return (
    <span className={cn(IMAGE_NOTICE_CLASS, 'flex-wrap gap-y-1.5')}>
      <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {alt ? <span className="min-w-0 truncate text-foreground">{alt}</span> : null}
      <span className="min-w-0 break-words">
        {t('markdown.imageFrom', 'Image from {{host}}', { host })}
      </span>
      {onLoad ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="pointer-coarse:min-h-11"
          aria-label={t('markdown.loadImageLabel', 'Load image from {{host}}', { host })}
          onClick={onLoad}
        >
          {t('markdown.loadImage', 'Load image')}
        </Button>
      ) : null}
    </span>
  );
};

const MarkdownImage = ({ src, alt, title }: { src?: string; alt?: string; title?: string }) => {
  const { t } = useUiTranslation('chat');
  const trustedImages = useContext(TrustedImagesContext);
  const insideLink = useContext(LinkContentContext);
  const source = useMemo(() => (src ? markdownImageSource(src) : null), [src]);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [approvedKey, setApprovedKey] = useState<string | null>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const focusAfterApproval = useRef(false);
  const renderAnswerImage = useContext(AnswerImageRendererContext);

  useEffect(() => {
    if (!approvedKey || !focusAfterApproval.current) return;
    focusAfterApproval.current = false;
    linkRef.current?.focus();
  }, [approvedKey]);

  if (!src) return null;
  const placed = insideLink ? undefined : renderAnswerImage?.({ src, alt: alt ?? '' });
  if (placed) return placed;
  if (!source) return <UnavailableImage alt={alt} />;
  if (status === 'error') {
    return (
      <UnavailableImage
        alt={alt}
        {...(source.kind === 'embedded' ? {} : { href: source.src })}
        {...(attempt < IMAGE_MAX_RETRIES
          ? {
              onRetry: () => {
                setAttempt((current) => current + 1);
                setStatus('loading');
              },
            }
          : {})}
      />
    );
  }

  const crossOrigin = source.kind === 'cross-origin';
  if (crossOrigin && !trustedImages.has(source.key) && !approvedImageKeys.has(source.key)) {
    const approve = () => {
      approvedImageKeys.add(source.key);
      focusAfterApproval.current = true;
      setApprovedKey(source.key);
    };
    return <BlockedImage host={source.host} alt={alt} onLoad={insideLink ? undefined : approve} />;
  }

  const opensInNewTab = source.kind !== 'embedded' && !insideLink;
  const shownAlt = readableImageAlt(alt);
  const shownTitle = imageTitle(title, alt);

  const picture = (
    <>
      {status === 'loading' && (
        <span
          className="absolute inset-0 animate-pulse rounded-lg bg-muted/50 motion-reduce:animate-none"
          aria-hidden="true"
        />
      )}
      {/* Data/blob and arbitrary remote sources cannot use a host-specific
          image optimizer safely, so this renderer intentionally uses img. */}
      <img
        key={attempt}
        src={source.src}
        alt={shownAlt}
        title={shownTitle}
        loading="lazy"
        referrerPolicy={crossOrigin ? 'no-referrer' : undefined}
        onLoad={() => setStatus('loaded')}
        onError={() => setStatus('error')}
        className={cn(
          'max-h-[512px] max-w-full rounded-lg border border-border/50 object-contain',
          opensInNewTab && 'cursor-zoom-in',
        )}
      />
    </>
  );

  const wrapperClassName = cn(
    'relative my-2 inline-block max-w-full align-top',
    status === 'loading' && IMAGE_LOADING_PLACEHOLDER_CLASS,
  );

  if (!opensInNewTab) {
    return (
      <span className={wrapperClassName} title={shownTitle}>
        {picture}
      </span>
    );
  }

  const openLabel = t('markdown.openImage', 'Open image in a new tab');
  return (
    <a
      ref={linkRef}
      href={source.src}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(wrapperClassName, 'no-underline')}
      title={shownTitle || openLabel}
      aria-label={
        shownAlt
          ? t('markdown.openImageLabel', 'Open image in a new tab: {{alt}}', { alt: shownAlt })
          : openLabel
      }
    >
      {picture}
    </a>
  );
};

const PROTOCOL_RELATIVE_PREFIX = '//';
const FRAGMENT_PREFIX = '#';
const PAREN_OPEN_TAIL = /\(\s*$/;
const PAREN_CLOSE_HEAD = /^\s*\)/;

function citationItemsForIndices(
  indices: readonly number[],
  citations: readonly MarkdownCitation[],
): CitationItem[] {
  const items: CitationItem[] = [];
  for (const index of indices) {
    const citation = citationForMarker(citations, index);
    if (citation) items.push({ index, citation });
  }
  return items;
}

function citationChipItems(
  href: string,
  children: React.ReactNode,
  citations: readonly MarkdownCitation[],
): CitationItem[] {
  const groupMatch = CITATION_GROUP_HREF_PATTERN.exec(href);
  if (groupMatch) {
    const indices = (groupMatch[1] ?? '').split(',').map(Number);
    return citationItemsForIndices(indices, citations);
  }
  const citationMatch = CITATION_HREF_PATTERN.exec(href);
  if (citationMatch) {
    const index = Number(citationMatch[1]);
    const citation = citationForMarker(citations, index);
    return citation ? [{ index, citation }] : [];
  }
  if (!isCitationOnlyLinkText(reactNodeText(children), href)) return [];
  const inlineIndex = findCitationIndexForUrl(href, citations);
  if (inlineIndex === undefined) return [];
  const citation = citations[inlineIndex - 1];
  return citation ? [{ index: citation.citationIndex ?? inlineIndex, citation }] : [];
}

function isCitationLinkElement(
  node: React.ReactNode,
  citations: readonly MarkdownCitation[],
): boolean {
  if (!React.isValidElement(node) || node.type !== MarkdownLink) return false;
  const props = node.props as { href?: unknown; children?: React.ReactNode };
  if (typeof props.href !== 'string') return false;
  return citationChipItems(props.href, props.children, citations).length > 0;
}

function citationLinkItems(
  node: React.ReactNode,
  citations: readonly MarkdownCitation[],
): CitationItem[] {
  if (!React.isValidElement(node) || node.type !== MarkdownLink) return [];
  const props = node.props as { href?: unknown; children?: React.ReactNode };
  if (typeof props.href !== 'string') return [];
  return citationChipItems(props.href, props.children, citations);
}

function mergeCitationItems(
  earlier: readonly CitationItem[],
  later: readonly CitationItem[],
): CitationItem[] {
  const seen = new Set(earlier.map((item) => item.citation.url));
  return [...earlier, ...later.filter((item) => !seen.has(item.citation.url))];
}

function unwrapCitationParens(
  children: React.ReactNode,
  citations: readonly MarkdownCitation[],
): React.ReactNode {
  const nodes = React.Children.toArray(children);
  const out: React.ReactNode[] = [];
  let lastItems: CitationItem[] = [];
  let lastAt = -1;
  let openParenAt = -1;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (isCitationLinkElement(node, citations)) {
      const items = citationLinkItems(node, citations);
      const next = nodes[i + 1];
      const closeMatch = typeof next === 'string' ? PAREN_CLOSE_HEAD.exec(next) : null;
      const onlySpaceSince = out
        .slice(lastAt + 1)
        .every((between) => typeof between === 'string' && between.trim() === '');
      if (lastItems.length > 0 && lastAt >= 0 && onlySpaceSince) {
        const merged = mergeCitationItems(lastItems, items);
        const anchor = out[lastAt];
        out.length = lastAt;
        out.push(
          merged.length === lastItems.length ? (
            anchor
          ) : (
            <CitationChip
              key={React.isValidElement(anchor) ? (anchor.key ?? undefined) : undefined}
              items={merged}
            />
          ),
        );
        lastItems = merged;
        const opener = out[openParenAt];
        if (closeMatch && typeof next === 'string' && typeof opener === 'string') {
          const openMatch = PAREN_OPEN_TAIL.exec(opener);
          if (openMatch) {
            out[openParenAt] = opener.slice(0, opener.length - openMatch[0].length);
            nodes[i + 1] = next.slice(closeMatch[0].length);
            openParenAt = -1;
          }
        }
        continue;
      }
      openParenAt = -1;
      const prev = out[out.length - 1];
      const openMatch = typeof prev === 'string' ? PAREN_OPEN_TAIL.exec(prev) : null;
      if (openMatch && typeof prev === 'string') {
        if (closeMatch && typeof next === 'string') {
          out[out.length - 1] = prev.slice(0, prev.length - openMatch[0].length);
          nodes[i + 1] = next.slice(closeMatch[0].length);
        } else {
          openParenAt = out.length - 1;
        }
      }
      lastItems = items;
      lastAt = out.length;
      out.push(node);
      continue;
    }
    if (!(typeof node === 'string' && node.trim() === '')) {
      lastItems = [];
      openParenAt = -1;
    }
    out.push(node);
  }
  return out;
}

// The sanitizer prefixes every id to stop rendered content from clobbering
// DOM globals, so a footnote link must name the prefixed id to land. Other
// in-page links can target ids the page renders outside this content, such
// as research source anchors, and stay as written.
function sanitizedFragmentHref(href: string): string {
  const fragment = href.slice(FRAGMENT_PREFIX.length);
  if (!fragment || fragment.startsWith(SANITIZED_ID_PREFIX)) return href;
  return `${FRAGMENT_PREFIX}${SANITIZED_ID_PREFIX}${fragment}`;
}

const LINK_CLASS =
  'wrap-anywhere text-primary underline decoration-dotted decoration-[color-mix(in_srgb,currentColor_50%,transparent)] underline-offset-4 hover:decoration-solid hover:decoration-current';

function saveBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(objectUrl);
}

// A host whose page is not on the API origin reads the file through its own
// bridge, as the file card does; elsewhere the browser downloads it directly.
const GeneratedFileMarkdownLink = ({
  file,
  children,
}: {
  file: GeneratedFileLink;
  children?: React.ReactNode;
}) => {
  const { t } = useUiTranslation('chat');
  const fetchCloudFile = useHostBridge()?.fetchCloudFile;
  const [failed, setFailed] = useState(false);
  const saveThroughHost = fetchCloudFile
    ? (event: React.MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        setFailed(false);
        fetchCloudFile(file.uri).then(
          (blob) => saveBlob(blob, file.fileName),
          () => setFailed(true),
        );
      }
    : undefined;
  return (
    <>
      <a
        href={file.uri}
        download={file.fileName}
        className={LINK_CLASS}
        data-generated-file-id={file.id}
        {...(saveThroughHost ? { onClick: saveThroughHost } : {})}
      >
        <LinkContentContext.Provider value={true}>{children}</LinkContentContext.Provider>
      </a>
      {failed ? (
        <span role="alert" className="ms-2 text-caption text-[var(--chat-destructive-text)]">
          {t('bubble.downloadFailed', 'Download failed. Try again.')}
        </span>
      ) : null}
    </>
  );
};

const MarkdownLink = ({
  href,
  id,
  children,
  'data-footnote-ref': footnoteRef,
  'data-footnote-backref': footnoteBackref,
}: {
  href?: string;
  id?: string;
  children?: React.ReactNode;
  'data-footnote-ref'?: unknown;
  'data-footnote-backref'?: unknown;
}) => {
  const citations = useMarkdownCitations();
  const generatedFiles = useGeneratedFileLinks();
  // The sanitizer strips an href it refuses (javascript:, data:) but leaves
  // the anchor behind, and a protocol-relative href passes it untouched while
  // resolving to another origin. Neither may reach the reader as a link.
  if (typeof href !== 'string' || href.startsWith(PROTOCOL_RELATIVE_PREFIX)) {
    return <>{children}</>;
  }
  const generatedFile = generatedFiles.find((file) => file.uri === href);
  if (generatedFile) {
    return <GeneratedFileMarkdownLink file={generatedFile}>{children}</GeneratedFileMarkdownLink>;
  }
  const chipItems = citationChipItems(href, children, citations);
  if (chipItems.length > 0) return <CitationChip items={chipItems} />;
  const cleanHref = stripTrackingParams(href);
  // A fragment points inside this same document - a heading link, or a
  // citation whose source went missing. Opening it in a new tab lands the
  // reader on a blank page instead of the thing they asked to see.
  const samePage = cleanHref.startsWith(FRAGMENT_PREFIX);
  const footnoteLink = footnoteRef !== undefined || footnoteBackref !== undefined;
  return (
    <a
      href={samePage && footnoteLink ? sanitizedFragmentHref(cleanHref) : cleanHref}
      id={id}
      className={LINK_CLASS}
      {...(samePage ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
    >
      <LinkContentContext.Provider value={true}>{children}</LinkContentContext.Provider>
      {samePage ? null : (
        <ArrowUpRight
          className="ms-1 inline h-3 w-3 align-baseline"
          aria-hidden="true"
          data-external-link-icon=""
        />
      )}
    </a>
  );
};

function soleMarkdownImage(children: React.ReactNode): { src: string; alt: string } | null {
  const parts = React.Children.toArray(children).filter(
    (child) => !(typeof child === 'string' && child.trim() === ''),
  );
  const only = parts.length === 1 ? parts[0] : undefined;
  if (!React.isValidElement<{ src?: unknown; alt?: unknown }>(only) || only.type !== MarkdownImage)
    return null;
  return typeof only.props.src === 'string'
    ? { src: only.props.src, alt: typeof only.props.alt === 'string' ? only.props.alt : '' }
    : null;
}

const MarkdownParagraph = ({ children }: { children?: React.ReactNode }) => {
  const citations = useMarkdownCitations();
  const renderAnswerImage = useContext(AnswerImageRendererContext);
  const image = renderAnswerImage ? soleMarkdownImage(children) : null;
  const placed = image ? renderAnswerImage?.(image) : undefined;
  if (placed) return placed;
  return (
    <p className="mb-3 wrap-anywhere leading-relaxed">
      {unwrapCitationParens(children, citations)}
    </p>
  );
};

const TASK_LIST_CLASS = 'contains-task-list';
const TASK_LIST_ITEM_CLASS = 'task-list-item';
const CHECKBOX_INPUT_TYPE = 'checkbox';

function hasClassToken(className: unknown, token: string): boolean {
  return typeof className === 'string' && className.split(/\s+/).includes(token);
}

/**
 * The native disabled checkbox paints a white tick on light grey, about 1.5:1,
 * so a completed item read as an open box. The box is drawn here instead: the
 * input keeps the role and the checked state for assistive technology while
 * the square takes the accent fill and the on-fill token declared for it.
 * White is not that token on this surface: apps/web/app/globals.css overrides
 * both accents, and white measures 3.11:1 on what it resolves them to. The
 * boundary stays on the text-muted token in both states, because the accent
 * fill alone reaches only 2.82:1 against the page.
 */
const MarkdownTaskCheckbox = ({ checked, disabled }: { checked?: boolean; disabled?: boolean }) => {
  const toggle = useContext(TaskToggleContext);
  const index = useContext(TaskItemIndexContext);
  const interactive = toggle !== null && index !== null;
  return (
    <span
      className={cn(
        'relative me-2 inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center',
        'translate-y-[0.15em] rounded-compact border border-[var(--chat-text-muted)] align-top',
        checked
          ? 'bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)]'
          : 'bg-transparent',
        interactive && 'cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
      )}
    >
      {interactive ? (
        <input
          type={CHECKBOX_INPUT_TYPE}
          checked={Boolean(checked)}
          onChange={() => toggle.onToggle(index)}
          aria-label={checked ? 'Mark as not done' : 'Mark as done'}
          className="absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none opacity-0"
        />
      ) : (
        <input
          type={CHECKBOX_INPUT_TYPE}
          checked={Boolean(checked)}
          disabled={Boolean(disabled)}
          readOnly
          className="absolute inset-0 m-0 h-full w-full appearance-none opacity-0"
        />
      )}
      {checked && <Check className="h-[11px] w-[11px]" strokeWidth={3.5} aria-hidden="true" />}
    </span>
  );
};

const MarkdownUnorderedList = ({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) => (
  <ul
    className={cn(
      'mb-3',
      hasClassToken(className, TASK_LIST_CLASS) ? 'list-none ps-0' : 'list-disc ps-6',
    )}
  >
    {children}
  </ul>
);

const MarkdownOrderedList = ({
  children,
  start,
}: {
  children?: React.ReactNode;
  start?: number;
}) => (
  <ol className="mb-3 list-decimal ps-6" start={start}>
    {children}
  </ol>
);

const MarkdownListItem = ({
  children,
  className,
  id,
  node,
}: {
  children?: React.ReactNode;
  className?: string;
  id?: string;
  node?: { position?: { start?: { offset?: number } } };
}) => {
  const citations = useMarkdownCitations();
  const toggle = useContext(TaskToggleContext);
  const isTask = hasClassToken(className, TASK_LIST_ITEM_CLASS);
  const offset = node?.position?.start?.offset;
  const taskIndex =
    isTask && toggle && offset !== undefined ? taskIndexAtOffset(toggle.source, offset) : -1;
  const content = unwrapCitationParens(children, citations);
  return (
    <li id={id} className={cn('mb-1 wrap-anywhere', isTask && 'list-none')}>
      {taskIndex >= 0 ? (
        <TaskItemIndexContext.Provider value={taskIndex}>{content}</TaskItemIndexContext.Provider>
      ) : (
        content
      )}
    </li>
  );
};

type MarkdownTableAlignment = React.ComponentPropsWithoutRef<'td'>['align'];
type MarkdownTableTextAlign = React.CSSProperties['textAlign'];

const TABLE_LONG_TOKEN_LENGTH = 24;
const TABLE_WORD_CELL_CLASS = 'min-w-18 break-words';
const TABLE_LONG_TOKEN_CELL_CLASS = 'min-w-36 wrap-anywhere';
const TABLE_INLINE_WRAP_CLASS = '[&_a]:[overflow-wrap:inherit] [&_code]:[overflow-wrap:inherit]';

/**
 * A column is never narrower than its longest word: `wrap-anywhere` counts
 * every letter as a place to break when the browser sizes a column, so a
 * narrow screen squeezed short columns until words split mid-word. Whole words
 * make a table that cannot fit scroll inside its own region instead. Only a
 * token too long to keep whole (a link, a path, a hash) may break anywhere,
 * above a floor wide enough to read.
 */
function markdownTableWrapClass(children: React.ReactNode): string {
  const longestToken = reactNodeText(children)
    .split(/\s+/)
    .reduce((longest, token) => Math.max(longest, token.length), 0);
  return longestToken > TABLE_LONG_TOKEN_LENGTH
    ? TABLE_LONG_TOKEN_CELL_CLASS
    : TABLE_WORD_CELL_CLASS;
}

const TABLE_NUMBER_PATTERN =
  /^[(+\-\u2212\u2013]?\p{Sc}?[+\-\u2212\u2013]?\d[\d,.\u00a0\u202f]*(?:\s?[%A-Za-z]{1,3})?\)?$/u;
const TABLE_NUMBER_CELL_CLASS = 'whitespace-nowrap';

/**
 * A figure is one unit: a sign, a currency symbol or a percent sign that
 * wrapped away from its digits (a minus alone at the end of a line) would
 * read as a different number. The column keeps the figure whole, and a table
 * too wide for the pane scrolls inside its region instead.
 */
function markdownTableNumberClass(children: React.ReactNode): string | undefined {
  return TABLE_NUMBER_PATTERN.test(reactNodeText(children).trim())
    ? TABLE_NUMBER_CELL_CLASS
    : undefined;
}

function markdownTableAlignmentClass(
  align: MarkdownTableAlignment,
  textAlign: MarkdownTableTextAlign,
): string {
  const value = align ?? textAlign;
  if (value === 'center') return 'text-center';
  if (value === 'right') return 'text-end tabular-nums';
  return 'text-start';
}

const TABLE_CELL_FRAME_CLASS =
  'border-b border-[var(--chat-border)] px-3 py-2 align-top first:ps-0 last:pe-0';

const MarkdownTableCell = ({
  children,
  align,
  style,
}: {
  children?: React.ReactNode;
  align?: MarkdownTableAlignment;
  style?: React.CSSProperties;
}) => {
  const citations = useMarkdownCitations();
  return (
    <td
      className={cn(
        TABLE_CELL_FRAME_CLASS,
        markdownTableWrapClass(children),
        markdownTableNumberClass(children),
        TABLE_INLINE_WRAP_CLASS,
        markdownTableAlignmentClass(align, style?.textAlign),
      )}
    >
      {unwrapCitationParens(children, citations)}
    </td>
  );
};

const MarkdownTableHeader = ({
  children,
  align,
  style,
}: {
  children?: React.ReactNode;
  align?: React.ComponentPropsWithoutRef<'th'>['align'];
  style?: React.CSSProperties;
}) => (
  <th
    className={cn(
      TABLE_CELL_FRAME_CLASS,
      'font-semibold',
      markdownTableWrapClass(children),
      markdownTableNumberClass(children),
      TABLE_INLINE_WRAP_CLASS,
      markdownTableAlignmentClass(align, style?.textAlign),
    )}
  >
    {children}
  </th>
);

const LANGUAGE_CLASS_PREFIX = 'language-';
const TRAILING_NEWLINE_PATTERN = /\n$/;

interface HastNode {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: {
    className?: unknown;
    dataAssistantFenceIndex?: unknown;
    dataMarkdownSource?: unknown;
  };
  children?: readonly HastNode[];
}

function hasFenceBody(node: HastNode | undefined): boolean {
  const code = node?.children?.find((child) => child.type === 'element');
  if (code?.tagName !== 'code') return false;
  const text = (code.children ?? []).map((child) => child.value ?? '').join('');
  return text.replace(TRAILING_NEWLINE_PATTERN, '').trim().length > 0;
}

function fenceLanguage(node: HastNode | undefined): string {
  const code = node?.children?.find((child) => child.type === 'element');
  if (code?.tagName !== 'code') return '';
  const classes = Array.isArray(code.properties?.className) ? code.properties.className : [];
  const languageClass = classes.find(
    (value): value is string =>
      typeof value === 'string' && value.startsWith(LANGUAGE_CLASS_PREFIX),
  );
  return languageClass ? languageClass.slice(LANGUAGE_CLASS_PREFIX.length).toLowerCase() : '';
}

function editableFenceIndex(node: HastNode | undefined): number | null {
  const code = node?.children?.find((child) => child.type === 'element');
  const value = code?.properties?.dataAssistantFenceIndex;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const index = Number(value);
  return Number.isSafeInteger(index) && index >= 0 ? index : null;
}

const renderWritingBody = (text: string) => <MarkdownContent content={text} />;

const RichFence = ({
  language,
  source,
  fenceIndex = null,
}: {
  language: string;
  source: string;
  fenceIndex?: number | null;
}) => {
  const streaming = useIsStreamTail();
  if (language === EMAIL_BLOCK_LANGUAGE) {
    const parsed = parseEmailBlock(source, streaming);
    return parsed ? (
      <EmailBlock parsed={parsed} streaming={streaming} fenceIndex={fenceIndex} />
    ) : (
      <MarkdownContent content={source} />
    );
  }
  if (
    language === 'message' ||
    language === 'document' ||
    language === 'post' ||
    language === 'prompt' ||
    language === 'snippet'
  ) {
    return (
      <WritingBlock
        source={source}
        streaming={streaming}
        renderBody={renderWritingBody}
        kind={language}
        label={writingLabel(language)}
      />
    );
  }
  if (isAnswerSurfaceLanguage(language)) {
    const settled = settleStreamingFence(language, source, !streaming);
    if (!settled) return <div data-answer-pending="" aria-busy="true" className="min-h-6" />;
    if (settled.fence.kind === 'fallback') {
      return <p data-answer-fallback={settled.fence.reason}>{settled.fence.text}</p>;
    }
    return (
      <AnswerSurface
        language={language}
        source={settled.source}
        streaming={streaming}
        renderBody={renderWritingBody}
      />
    );
  }
  return <WritingBlock source={source} streaming={streaming} renderBody={renderWritingBody} />;
};

const MarkdownPre = ({
  node,
  children,
  ...rest
}: React.ComponentPropsWithoutRef<'pre'> & { node?: HastNode }) => {
  const streaming = useIsStreamTail();
  if (node?.children?.some((child) => child.properties?.dataMarkdownSource === 'readonly')) {
    return (
      <CodeBlockEditorContext.Provider value={null}>{children}</CodeBlockEditorContext.Provider>
    );
  }
  const language = fenceLanguage(node);
  const source = reactNodeText(children).replace(TRAILING_NEWLINE_PATTERN, '');
  if (isRichBlockLanguage(language)) {
    const index = editableFenceIndex(node);
    const fence = <RichFence language={language} source={source} fenceIndex={index} />;
    return index === null ? (
      fence
    ) : (
      <RichBlockEditScope index={index} language={language} source={source}>
        {fence}
      </RichBlockEditScope>
    );
  }
  const settled = settleStreamingFence(language, source, !streaming);
  if (!settled) return <div data-answer-pending="" aria-busy="true" className="min-h-6" />;
  if (settled.fence.kind === 'fallback') {
    return <p data-answer-fallback={settled.fence.reason}>{settled.fence.text}</p>;
  }
  if (settled.source !== source) {
    return (
      <CodeBlock className={`${LANGUAGE_CLASS_PREFIX}${language}`}>{settled.source}</CodeBlock>
    );
  }
  if (language === 'mermaid') return <>{children}</>;
  if (language === '' && hasFenceBody(node)) {
    return <CodeBlock className="language-text">{children}</CodeBlock>;
  }
  if (rendersCodeBlock(`${LANGUAGE_CLASS_PREFIX}${language}`)) return <>{children}</>;
  return <pre {...rest}>{children}</pre>;
};

const MarkdownSpan: Components['span'] = ({ node: _node, className, children, ...rest }) => {
  const streaming = useIsStreamTail();
  const revealedAt = (rest as Record<string, unknown>)[STREAM_REVEAL_ATTRIBUTE];
  if (typeof revealedAt === 'number' && !className) {
    return <StreamRevealSpan at={revealedAt}>{children}</StreamRevealSpan>;
  }
  const names = Array.isArray(className)
    ? className
    : typeof className === 'string'
      ? className.split(' ')
      : [];
  if (streaming && names.includes('katex-error')) return null;
  if (names.includes('answer-badge')) {
    return (
      <span
        data-answer-badge=""
        className="mx-0.5 inline-flex items-center rounded-full bg-[color-mix(in_srgb,var(--chat-success)_18%,transparent)] px-2 py-0.5 text-xs font-medium text-[var(--chat-success-text)]"
      >
        {children}
      </span>
    );
  }
  const classText = Array.isArray(className) ? className.join(' ') : className;
  if (names.includes('katex-display')) {
    return (
      <MathDisplay {...rest} className={classText}>
        {children}
      </MathDisplay>
    );
  }
  return (
    <span {...rest} className={classText}>
      {children}
    </span>
  );
};

const MathDisplay = ({ children, ...rest }: React.ComponentPropsWithoutRef<'span'>) => {
  const { ref, edges } = useScrollEdges<HTMLSpanElement>();
  return (
    <span className="relative block">
      <span {...rest} ref={ref} data-markdown-math-display="">
        {children}
      </span>
      <ScrollEdgeCues edges={edges} />
    </span>
  );
};

const markdownComponents: Components = {
  code: CodeBlock as Components['code'],
  pre: MarkdownPre as Components['pre'],
  img: MarkdownImage as Components['img'],
  h1: ({ children }) => (
    <h1 data-markdown-heading="" className="mb-3 mt-7 wrap-anywhere text-h1 first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 data-markdown-heading="" className="mb-3 mt-7 wrap-anywhere text-h2 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 data-markdown-heading="" className="mb-2 mt-5 wrap-anywhere text-h3 first:mt-0">
      {children}
    </h3>
  ),
  p: MarkdownParagraph as Components['p'],
  ul: MarkdownUnorderedList as Components['ul'],
  ol: MarkdownOrderedList as Components['ol'],
  li: MarkdownListItem as Components['li'],
  input: MarkdownTaskCheckbox as Components['input'],
  span: MarkdownSpan,
  blockquote: ({ children }) => (
    <blockquote className="mb-3 border-s-2 border-border ps-4 text-muted-foreground [&>:last-child]:mb-0">
      {children}
    </blockquote>
  ),
  table: MarkdownTable as Components['table'],
  th: MarkdownTableHeader as Components['th'],
  td: MarkdownTableCell as Components['td'],
  a: MarkdownLink as Components['a'],
};

const EMPTY_CITATIONS: readonly MarkdownCitation[] = [];

const IMAGE_ELEMENT = 'img';
const IMAGE_SOURCE_ATTRIBUTE = 'src';

const markdownUrlTransform: UrlTransform = (url, key, node) =>
  key === IMAGE_SOURCE_ATTRIBUTE &&
  node.tagName === IMAGE_ELEMENT &&
  markdownImageSource(url)?.kind === 'embedded'
    ? url
    : defaultUrlTransform(url);

const REHYPE_PLUGINS = [
  rehypeRaw,
  [rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA],
  rehypeKatex,
] satisfies React.ComponentProps<typeof ReactMarkdown>['rehypePlugins'];

export interface MarkdownContentProps {
  content: string;
  isStreaming?: boolean;
  skipPreprocess?: boolean;
  citations?: readonly MarkdownCitation[];
  trustedImageUrls?: readonly string[];
  linkifyNumericCitations?: boolean;
  literalHtml?: boolean;
  onTaskToggle?: (index: number) => void;
  onFollowUp?: (text: string) => void;
  footnoteScope?: string;
  onFenceEdit?: AssistantFenceEditHandler;
  fenceIndexOffset?: number;
  finishedAnswer?: FinishedAnswer;
  revealChunks?: readonly StreamRevealChunk[];
}

/** How an answer ended: in full, stopped by the person, or at its output-length limit. */
export type FinishedAnswer = 'complete' | 'stopped' | 'length';

export function finishedAnswerFor(finishReason: unknown): FinishedAnswer {
  if (finishReason === 'stopped') return 'stopped';
  return isLengthFinishReason(finishReason) ? 'length' : 'complete';
}

export function settleFinishedAnswer(content: string, finished: FinishedAnswer): string {
  return finished === 'complete' ? dropOpenLinkDestination(content) : completeFinalBlock(content);
}

/**
 * Canonical chat markdown renderer, shared by web and desktop.
 *
 * Source of truth ported from apps/web/features/chat/components/messages/
 * MarkdownContent.tsx (round-consolidated into unified-chat). Plugin order
 * (raw HTML -> sanitize -> KaTeX) and the KaTeX CSS import are both
 * load-bearing, see inline comments below and markdownSanitizeSchema.ts.
 * Syntax highlighting is deliberately NOT a rehype plugin: Shiki is async and
 * react-markdown runs its pipeline synchronously, so CodeBlock highlights
 * after paint and only for blocks that are not the streaming tail.
 *
 * Exported memoized (see below). Scoped to what the two live call paths
 * actually do, because the saving is not uniform across them:
 *
 * - Desktop (App.tsx -> DesktopShellV3 -> ChatInterface -> MessageList ->
 *   MessageBubble -> ThinkingBlock:274). Nothing on that chain has a memo
 *   boundary, so every token of the *answer* re-rendered the reasoning body
 *   above it and re-parsed the whole already-finished reasoning text. This
 *   memo bails there, that is the large win.
 * - Web (/chat -> WebChatPage -> ChatMessageList -> apps/web MessageBubble
 *   :1166). That bubble is already memoized on content, so finished messages
 *   did not re-render before this either; what this memo saves there is the
 *   mid-turn renders where metadata changes while content does not.
 *
 * It does NOT make the message that is actively streaming cheaper: its content
 * genuinely changes on every token, so it re-parses either way.
 */
function MarkdownContentImpl({
  content,
  isStreaming,
  skipPreprocess,
  citations,
  trustedImageUrls,
  linkifyNumericCitations = true,
  literalHtml,
  onTaskToggle,
  onFollowUp,
  footnoteScope,
  onFenceEdit,
  fenceIndexOffset = 0,
  finishedAnswer,
  revealChunks,
}: MarkdownContentProps) {
  const generatedFiles = useGeneratedFileLinks();
  const remarkPlugins = useMemo<React.ComponentProps<typeof ReactMarkdown>['remarkPlugins']>(() => {
    const base = literalHtml ? LITERAL_HTML_REMARK_PLUGINS : REMARK_PLUGINS;
    return generatedFiles.length > 0
      ? [...base, [remarkGeneratedFileLinks, { files: generatedFiles }]]
      : base;
  }, [literalHtml, generatedFiles]);
  // The sanitizer prefixes every id itself, so footnote ids are generated
  // without that prefix; MarkdownLink adds it to in-page hrefs.
  const remarkRehypeOptions = useMemo(
    () => ({ clobberPrefix: footnoteScope ? `${footnoteScope.replace(/\W/g, '')}-` : '' }),
    [footnoteScope],
  );
  const trustedImages = useMemo(
    () => (trustedImageUrls?.length ? trustedImageKeys(trustedImageUrls) : NO_TRUSTED_IMAGES),
    [trustedImageUrls],
  );
  const settledContent = useMemo(
    () =>
      finishedAnswer && !isStreaming ? settleFinishedAnswer(content, finishedAnswer) : content,
    [content, finishedAnswer, isStreaming],
  );
  const mathContent = useMemo(
    () => (skipPreprocess ? settledContent : preprocessMath(settledContent)),
    [settledContent, skipPreprocess],
  );
  const labeledContent = useMemo(
    () => liftAnswerBadges(isStreaming ? mathContent : restoreHyphenatedLabels(mathContent)),
    [mathContent, isStreaming],
  );
  const svgSlides = useMemo(() => extractSvgSlides(labeledContent), [labeledContent]);
  const processedContent = useMemo(() => {
    if (!citations || citations.length === 0) return svgSlides.markdown;
    const linked = linkifyNumericCitations
      ? linkifyCitationMarkers(
          svgSlides.markdown,
          (marker) => citationForMarker(citations, marker) !== undefined,
        )
      : svgSlides.markdown;
    if (isStreaming) return linked;
    return collapseRepeatedSoleSource(linked, (href, text) => {
      const items = citationChipItems(href, text, citations);
      if (items.length === 0) return null;
      return items
        .map((item) => normalizeCitationUrl(item.citation.url) ?? item.citation.url)
        .sort()
        .join('|');
    });
  }, [svgSlides.markdown, isStreaming, citations, linkifyNumericCitations]);
  const shiftedRevealChunks = useMemo(() => {
    if (!revealChunks?.length || processedContent === svgSlides.markdown) return revealChunks;
    const source = svgSlides.markdown;
    const isDelivered = (marker: number) =>
      citations !== undefined && citationForMarker(citations, marker) !== undefined;
    return revealChunks.map((chunk) => ({
      ...chunk,
      offset: linkifyCitationMarkers(source.slice(0, chunk.offset), isDelivered).length,
    }));
  }, [revealChunks, processedContent, svgSlides.markdown, citations]);
  const rehypePlugins = useMemo<React.ComponentProps<typeof ReactMarkdown>['rehypePlugins']>(
    () =>
      shiftedRevealChunks?.length
        ? [...REHYPE_PLUGINS, [rehypeStreamReveal, { chunks: shiftedRevealChunks }]]
        : REHYPE_PLUGINS,
    [shiftedRevealChunks],
  );
  const taskToggle = useMemo<TaskToggle | null>(
    () =>
      onTaskToggle && !isStreaming ? { source: processedContent, onToggle: onTaskToggle } : null,
    [onTaskToggle, isStreaming, processedContent],
  );
  const editHandler = useMemo<AssistantFenceEditHandler | undefined>(
    () =>
      onFenceEdit
        ? (edit) => onFenceEdit({ ...edit, index: edit.index + fenceIndexOffset })
        : undefined,
    [onFenceEdit, fenceIndexOffset],
  );
  return (
    <FollowUpActionProvider onFollowUp={onFollowUp}>
      <TaskToggleContext.Provider value={taskToggle}>
        <StreamTailContext.Provider value={Boolean(isStreaming)}>
          <CitationsContext.Provider value={citations ?? EMPTY_CITATIONS}>
            <TrustedImagesContext.Provider value={trustedImages}>
              <Tooltip.Provider delayDuration={150} skipDelayDuration={300}>
                {svgSlides.slides.length > 0 ? (
                  <SvgConceptGallery slides={svgSlides.slides} />
                ) : null}
                <RichBlockEditContext.Provider value={editHandler}>
                  <EmailFenceOffsetContext.Provider value={fenceIndexOffset}>
                    <ReactMarkdown
                      remarkPlugins={remarkPlugins}
                      remarkRehypeOptions={remarkRehypeOptions}
                      rehypePlugins={rehypePlugins}
                      urlTransform={markdownUrlTransform}
                      components={markdownComponents}
                    >
                      {processedContent}
                    </ReactMarkdown>
                  </EmailFenceOffsetContext.Provider>
                </RichBlockEditContext.Provider>
              </Tooltip.Provider>
            </TrustedImagesContext.Provider>
          </CitationsContext.Provider>
        </StreamTailContext.Provider>
      </TaskToggleContext.Provider>
    </FollowUpActionProvider>
  );
}

export const MarkdownContent = React.memo(MarkdownContentImpl);
MarkdownContent.displayName = 'MarkdownContent';
