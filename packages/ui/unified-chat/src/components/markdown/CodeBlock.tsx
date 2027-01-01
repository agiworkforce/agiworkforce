import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CodeXml, Copy, Download, Maximize2, SquarePen, X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  useUiTranslation,
} from '@agiworkforce/ui';
import { reportClientFailure } from '../../lib/client-failures';
import { copyTextToClipboard } from '../../lib/clipboard';
import { spreadsheetSafeExport } from '../../lib/tabular';
import { cn } from '../../lib/utils';
import { useCodeBlockEditor } from './codeBlockEditor';
import { codeFileFor, codeLanguageLabel } from './codeFileName';
import { DelimitedTable, delimitedTableFrom } from './DelimitedTable';
import { downloadTextFile } from './downloadTextFile';
import { ChartArtifact } from '../artifact-components/ChartArtifact';
import { InlineChart } from './AnswerSurface';
import { parseChartSurface } from './answerSurfaces';
import { chartSpecFromFence } from './assistantFence';
import { HighlightedCode } from './HighlightedCode';
import { InlineCode } from './InlineCode';
import { MermaidDiagram } from './MermaidDiagram';
import { reactNodeText } from './reactNodeText';
import { useIsStreamTail } from './streamTailContext';
import { HtmlCodePreview } from './HtmlCodePreview';
import { ScrollEdgeCues, useScrollEdges } from '../ScrollEdgeCue';
import './codeBlock.css';

type CopyState = 'idle' | 'copied' | 'failed';

const LANGUAGE_CLASS_PATTERN = /language-([\w+#.-]+)/;
const TRAILING_NEWLINE_PATTERN = /\n$/;
const COPIED_RESET_MS = 2000;
const COPY_FAILED_RESET_MS = 4000;

export function rendersCodeBlock(className: string | undefined): boolean {
  return LANGUAGE_CLASS_PATTERN.test(className ?? '');
}

function DiffLines({ code }: { code: string }) {
  return (
    <div data-diff-view="">
      {code.split('\n').map((line, index) => {
        const kind = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : 'context';
        return (
          <div
            key={`${index}-${line}`}
            data-diff-kind={kind}
            className={
              kind === 'add'
                ? 'bg-[color-mix(in_srgb,var(--chat-success)_18%,transparent)]'
                : kind === 'remove'
                  ? 'bg-[color-mix(in_srgb,var(--chat-destructive)_18%,transparent)]'
                  : undefined
            }
          >
            {line || ' '}
          </div>
        );
      })}
    </div>
  );
}

const HEADER_BUTTON_CLASS =
  'text-[var(--chat-code-lang-label)] hover:bg-[var(--chat-code-copy-hover-bg)] hover:text-[var(--chat-code-copy-hover-fg)]';
const ICON_BUTTON_CLASS = cn(
  HEADER_BUTTON_CLASS,
  'h-8 w-8 p-0 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11',
);
const COPY_BUTTON_CLASS = cn(
  HEADER_BUTTON_CLASS,
  'h-8 min-w-8 gap-1.5 px-2 text-xs [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-11',
);
const SECONDARY_ACTIONS_CLASS =
  'flex items-center gap-0.5 opacity-0 transition-opacity duration-quick group-hover/code:opacity-100 group-focus-within/code:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100';

interface FencedCodeBlockProps {
  className?: string;
  language: string;
  code: string;
  isStreamTail: boolean;
}

function FencedCodeBlock({ className, language, code, isStreamTail }: FencedCodeBlockProps) {
  const { t } = useUiTranslation('chat');
  const openInEditor = useCodeBlockEditor();
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { ref: scrollRef, edges } = useScrollEdges<HTMLPreElement>();

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  const handleCopy = useCallback(async () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    // The button shows its own failed state, so the helper stays quiet: one notice per failure.
    if (await copyTextToClipboard(code, { notify: false })) {
      setCopyState('copied');
      resetTimer.current = setTimeout(() => setCopyState('idle'), COPIED_RESET_MS);
      return;
    }
    reportClientFailure({ failure: 'code_copy', detail: 'permission_denied' });
    setCopyState('failed');
    resetTimer.current = setTimeout(() => setCopyState('idle'), COPY_FAILED_RESET_MS);
  }, [code]);

  const codeFile = codeFileFor(language);

  const handleDownload = useCallback(() => {
    const file = codeFileFor(language);
    const { body, mimeType } = spreadsheetSafeExport(code, file.extension);
    downloadTextFile(body, file.fileName, mimeType);
  }, [code, language]);

  const copyText =
    copyState === 'failed'
      ? t('markdown.copyFailed', 'Copy failed')
      : copyState === 'copied'
        ? t('markdown.copied', 'Copied')
        : null;
  const copyLabel =
    copyState === 'failed'
      ? t('markdown.copyFailedLabel', 'Copying code failed')
      : copyState === 'copied'
        ? t('markdown.copiedLabel', 'Code copied')
        : t('markdown.copyLabel', 'Copy code');
  const downloadLabel = t('markdown.download', 'Download {{fileName}}', {
    fileName: codeFile.fileName,
  });
  const expandLabel = t('markdown.expand', 'Expand code');
  const editLabel = t('markdown.editLabel', 'Edit this code beside the chat');
  const closeLabel = t('markdown.close', 'Close expanded code');
  const languageLabel = codeLanguageLabel(language);
  const blockLabel = t('markdown.codeBlockLabel', '{{language}} code block', {
    language: languageLabel,
  });

  const copyButton = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={handleCopy}
      className={COPY_BUTTON_CLASS}
      aria-label={copyLabel}
      title={copyText ? undefined : copyLabel}
    >
      {copyState === 'copied' ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {copyText}
    </Button>
  );

  const downloadButton = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={handleDownload}
      className={ICON_BUTTON_CLASS}
      aria-label={downloadLabel}
      title={downloadLabel}
    >
      <Download className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  );

  const highlighted = (
    <HighlightedCode
      code={code}
      language={language}
      enabled={!isStreamTail}
      className={className}
    />
  );

  return (
    <div className="code-block-container group/code relative my-4">
      <div className="code-block-header-bar">
        <span className="code-block-lang">
          <CodeXml className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="code-block-lang-label">{languageLabel}</span>
        </span>
        <div className="flex items-center gap-0.5">
          <div className={SECONDARY_ACTIONS_CLASS}>
            {openInEditor && !isStreamTail ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openInEditor(code)}
                className={ICON_BUTTON_CLASS}
                aria-label={editLabel}
                title={editLabel}
              >
                <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            ) : null}
            {downloadButton}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setExpanded(true)}
              className={ICON_BUTTON_CLASS}
              aria-label={expandLabel}
              title={expandLabel}
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
          {copyButton}
        </div>
      </div>
      {language === 'html' ? (
        isStreamTail ? (
          <p
            role="status"
            className="border-b border-[var(--chat-code-border)] px-4 py-3 text-sm text-[var(--chat-text-secondary)]"
          >
            {t(
              'markdown.preparingHtmlPreview',
              'The HTML preview will appear when this block is complete.',
            )}
          </p>
        ) : (
          <HtmlCodePreview code={code} />
        )
      ) : null}
      <div className="code-block-body code-block-body-scroll">
        <div className="relative">
          <pre ref={scrollRef} tabIndex={0} aria-label={blockLabel}>
            {language === 'diff' ? <DiffLines code={code} /> : null}
            {language === 'diff' ? <span className="sr-only">{highlighted}</span> : highlighted}
          </pre>
          <ScrollEdgeCues edges={edges} />
        </div>
      </div>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent
          hideCloseButton
          disableAnimation
          aria-describedby={undefined}
          className="inset-4 flex w-auto max-h-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border border-[var(--chat-code-border)] bg-muted p-0 backdrop-blur-none"
        >
          <div className="code-block-header-bar">
            <DialogTitle className="font-mono text-xs font-normal text-[var(--chat-code-lang-label)]">
              {t('markdown.codeTitle', '{{language}} code', { language: languageLabel })}
            </DialogTitle>
            <div className="flex items-center gap-0.5">
              {copyButton}
              {downloadButton}
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={ICON_BUTTON_CLASS}
                  aria-label={closeLabel}
                  title={closeLabel}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </DialogClose>
            </div>
          </div>
          <div
            className="code-block-body code-block-body-fill min-h-0 flex-1 overflow-auto overscroll-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]"
            role="region"
            aria-label={blockLabel}
            tabIndex={0}
          >
            <pre>{highlighted}</pre>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const CodeBlock = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => {
  const isStreamTail = useIsStreamTail();
  const match = LANGUAGE_CLASS_PATTERN.exec(className || '');
  const language = match?.[1]?.toLowerCase() ?? '';
  const code = reactNodeText(children).replace(TRAILING_NEWLINE_PATTERN, '');

  const chart = chartSpecFromFence(language, code);
  if (chart) {
    return (
      <ChartArtifact
        artifact={{
          id: `inline-chart-${code.length}`,
          type: 'chart',
          title: chart.title ?? '',
          content: code,
        }}
      />
    );
  }

  if (language === 'chart' && parseChartSurface(code)) {
    return <InlineChart source={code} />;
  }

  if (language === 'mermaid') {
    return (
      <MermaidDiagram source={code} isStreaming={isStreamTail} className="mermaid-block my-4" />
    );
  }

  if (!match) {
    return <InlineCode>{children}</InlineCode>;
  }

  const table = isStreamTail ? null : delimitedTableFrom(language, code);
  if (table) return <DelimitedTable data={table} code={code} language={language} />;

  return (
    <FencedCodeBlock
      className={className}
      language={language}
      code={code}
      isStreamTail={isStreamTail}
    />
  );
};
