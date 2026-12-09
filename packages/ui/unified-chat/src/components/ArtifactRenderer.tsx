import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Mail,
  Network,
  Presentation,
  Table2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMenuKeyboard } from '@agiworkforce/ui';
import { toUserMessage } from '../lib/network-error';
import { sanitizeSvg } from '../lib/sanitize-svg';
import { cn } from '../lib/utils';
import { ARTIFACT_SANDBOX_ATTR, buildSandboxedHtml } from '../lib/artifact-sandbox';
import {
  parseTabular,
  spreadsheetExportDelimiter,
  spreadsheetSafeExport,
  toMarkdownTable,
} from '../lib/tabular';
import type { Artifact } from '../lib/types';
import { ChartArtifact } from './artifact-components/ChartArtifact';
import { EmailArtifact } from './artifact-components/EmailArtifact';
import { PresentationArtifact } from './artifact-components/PresentationArtifact';
import { ReactPreview } from './artifact-components/ReactPreview';
import { SpreadsheetArtifact } from './artifact-components/SpreadsheetArtifact';
import { MarkdownContent } from './markdown/MarkdownContent';
import { renderMermaidInOwnedHost } from './markdown/mermaid-render';

export interface ArtifactRendererProps {
  artifact: Artifact;
  className?: string;
  isDark?: boolean;
  onApplyCode?: (artifactId: string, content: string) => Promise<void>;
  onExportNative?: (
    format: NativeExportFormat,
    artifactId: string,
    content: string,
    title: string,
  ) => Promise<void>;
  /** Formats the host can actually produce. An option absent here is never
   *  offered, so a host that cannot build .xlsx does not advertise it. */
  nativeExportFormats?: readonly NativeExportFormat[];
}

export type NativeExportFormat = 'pdf' | 'word' | 'excel';

const ALL_NATIVE_EXPORT_FORMATS: readonly NativeExportFormat[] = ['pdf', 'word', 'excel'];

function getFileExtension(artifact: Artifact): string {
  if (artifact.type === 'code' && artifact.language) return artifact.language;
  if (artifact.type === 'spreadsheet' || artifact.type === 'table' || artifact.type === 'csv') {
    return 'csv';
  }
  if (artifact.type === 'presentation') return 'md';
  if (artifact.type === 'email') return 'txt';
  if (artifact.type === 'markdown') return 'md';
  if (artifact.type === 'svg') return 'svg';
  if (artifact.type === 'react' || artifact.type === 'component') return 'tsx';
  return artifact.type === 'chart' || artifact.type === 'diagram' ? 'json' : 'txt';
}

function getArtifactIcon(type: string): React.ReactNode {
  switch (type) {
    case 'code':
      return <Code2 className="h-4 w-4" />;
    case 'chart':
      return <BarChart3 className="h-4 w-4" />;
    case 'diagram':
    case 'mermaid':
      return <Network className="h-4 w-4" />;
    case 'spreadsheet':
    case 'csv':
      return <FileSpreadsheet className="h-4 w-4" />;
    case 'table':
      return <Table2 className="h-4 w-4" />;
    case 'presentation':
      return <Presentation className="h-4 w-4" />;
    case 'email':
      return <Mail className="h-4 w-4" />;
    case 'html':
      return <Globe className="h-4 w-4" />;
    case 'document':
    case 'markdown':
      return <FileText className="h-4 w-4" />;
    case 'svg':
      return <ImageIcon className="h-4 w-4" />;
    case 'react':
    case 'component':
      return <Layers className="h-4 w-4" />;
    default:
      return <Code2 className="h-4 w-4" />;
  }
}

function CodeArtifact({ artifact }: { artifact: Artifact }) {
  const lines = artifact.content.split('\n');
  return (
    <div
      className="overflow-x-auto bg-[var(--chat-code-bg)] text-[var(--chat-code-text)]"
      data-testid="code-artifact"
    >
      <pre className="p-4 text-sm font-mono leading-relaxed whitespace-pre">{artifact.content}</pre>
      <div className="px-4 pb-2 text-caption text-[var(--chat-code-lang-label)]">
        {lines.length} lines
      </div>
    </div>
  );
}

function MarkdownArtifact({ artifact }: { artifact: Artifact }) {
  return (
    <div
      className="p-4 overflow-auto max-h-[600px] bg-background text-foreground"
      data-testid="markdown-artifact"
    >
      <MarkdownContent content={artifact.content} />
    </div>
  );
}

function SvgArtifact({ artifact }: { artifact: Artifact }) {
  const sanitized = useMemo(() => sanitizeSvg(artifact.content), [artifact.content]);

  if (!sanitized) {
    return <div className="p-4 text-sm text-muted-foreground">Unable to render SVG content.</div>;
  }

  return (
    <div
      className="p-4 bg-muted/50 rounded-lg overflow-auto flex justify-center items-center min-h-[200px]"
      data-testid="svg-artifact"
    >
      <div
        className="w-full flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
        // llm-guardrail-allow: sanitised above before it reaches this sink
        dangerouslySetInnerHTML={{
          __html: sanitized,
        }}
      />
    </div>
  );
}

/**
 * AUDIT-FIX ART-18: exported so `ArtifactPanel` renders mermaid artifacts with
 * this component instead of labelling them "Mermaid" and then refusing to
 * preview them.
 */
export function MermaidArtifact({ artifact, isDark }: { artifact: Artifact; isDark: boolean }) {
  const renderHostRef = React.useRef<HTMLDivElement>(null);
  const [svg, setSvg] = React.useState<string>('');
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let mounted = true;

    const renderDiagram = async () => {
      if (!artifact.content || !artifact.content.trim()) {
        if (mounted) setError('This diagram has no content.');
        return;
      }
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: isDark ? 'dark' : 'default',
          securityLevel: 'strict',
          suppressErrorRendering: true,
          fontFamily: 'inherit',
        });

        const id = `mermaid-${crypto.randomUUID().replace(/-/g, '')}`;
        if (!artifact.content.trim()) throw new Error('Empty diagram content');

        const renderHost = renderHostRef.current;
        if (!renderHost) throw new Error('Diagram render host unavailable');
        const { svg } = await renderMermaidInOwnedHost(mermaid, id, artifact.content, renderHost);
        // render() can succeed on markup the sanitiser then strips to nothing.
        // Committing that as success left a permanent "Rendering diagram..."
        // pulse - a loading state for work that had already finished.
        const cleaned = sanitizeSvg(svg);
        if (!mounted) return;
        if (cleaned) {
          setSvg(svg);
          setError(null);
        } else {
          setError('The diagram could not be displayed safely.');
        }
      } catch (err) {
        if (mounted) {
          setError(toUserMessage(err, "Couldn't show this artifact."));
        }
      }
    };

    renderDiagram();
    return () => {
      mounted = false;
    };
  }, [artifact.content, isDark]);

  if (error) {
    return (
      <div className="rounded-lg border border-[var(--chat-destructive)]/20 bg-[var(--chat-destructive)]/10 p-4">
        <p className="mb-2 text-sm font-medium text-[var(--chat-destructive-text)]">
          Failed to render diagram
        </p>
        <pre className="whitespace-pre-wrap text-xs text-[var(--chat-destructive-text)]">
          {error}
        </pre>
        {/* The transcript is lossless: a diagram that cannot be drawn still
            has to hand back the text it was drawn from. */}
        {artifact.content ? (
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-muted p-3 text-xs text-muted-foreground">
            {artifact.content}
          </pre>
        ) : null}
      </div>
    );
  }

  const sanitized = svg ? sanitizeSvg(svg) : null;

  return (
    <div
      className="p-4 bg-muted/50 rounded-lg overflow-x-auto flex justify-center min-h-[200px] items-center"
      data-testid="mermaid-artifact"
    >
      <div ref={renderHostRef} aria-hidden="true" className="sr-only" />
      {sanitized ? (
        <div
          // llm-guardrail-allow: sanitised above before it reaches this sink
          dangerouslySetInnerHTML={{
            __html: sanitized,
          }}
          className="w-full h-full flex justify-center [&_svg]:max-w-full [&_svg]:h-auto"
        />
      ) : (
        <div className="text-muted-foreground text-sm animate-pulse">Rendering diagram...</div>
      )}
    </div>
  );
}

function HtmlArtifact({ artifact }: { artifact: Artifact }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [isRunning, setIsRunning] = useState(true);

  const build = useMemo<{ srcDoc: string; error: string | null }>(() => {
    if (!isRunning) return { srcDoc: '', error: null };
    try {
      return { srcDoc: buildSandboxedHtml(artifact.content), error: null };
    } catch (err) {
      return {
        srcDoc: '',
        error: toUserMessage(err, 'Could not prepare this HTML for preview.'),
      };
    }
  }, [artifact.content, isRunning]);

  return (
    <div className="flex flex-col h-[400px]" data-testid="html-artifact">
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50 bg-muted/50">
        <Globe className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground">HTML Preview</span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setIsRunning((r) => !r)}
          className="text-xs px-2 py-1 rounded-compact hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
        >
          {isRunning ? 'Stop' : 'Run'}
        </button>
      </div>
      {build.error ? (
        <div
          className="flex-1 flex flex-col items-center justify-center gap-2 px-6 text-center"
          data-testid="html-artifact-error"
        >
          <AlertTriangle className="h-5 w-5 text-warning-text" aria-hidden="true" />
          <p className="text-sm text-foreground">
            This HTML couldn&apos;t be prepared for preview.
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">{build.error}</p>
          {/* No retry affordance here on purpose: buildSandboxedHtml is a pure
              function of the artifact content, so re-running it with the same
              bytes cannot produce a different result. Offering a Retry button
              would be the same lie the "Run preview" button told. */}
        </div>
      ) : isRunning ? (
        <iframe
          ref={iframeRef}
          srcDoc={build.srcDoc}
          title={artifact.title || 'HTML Preview'}
          className="flex-1 border-0 w-full"
          sandbox={ARTIFACT_SANDBOX_ATTR}
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="flex-1 flex items-center justify-center text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() => setIsRunning(true)}
            className="px-3 py-1.5 text-xs bg-accent hover:bg-accent/80 rounded-compact text-foreground"
          >
            Run again
          </button>
        </div>
      )}
    </div>
  );
}

const TABULAR_TYPES = ['spreadsheet', 'table', 'csv'] as const;

export function isTabularType(type: string): boolean {
  return (TABULAR_TYPES as readonly string[]).includes(type);
}

export function ArtifactRenderer({
  artifact,
  className,
  isDark,
  onApplyCode,
  onExportNative,
  nativeExportFormats = ALL_NATIVE_EXPORT_FORMATS,
}: ArtifactRendererProps) {
  const darkMode = isDark ?? false;
  const [copied, setCopied] = useState(false);
  const isMountedRef = useRef(true);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const artifactStatus = (artifact as Artifact & { status?: string }).status;
  const hasContent = typeof artifact.content === 'string' && artifact.content.trim().length > 0;
  const awaitingOutput = artifactStatus === 'running' && !hasContent;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!hasContent) return;
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) setCopied(false);
        copyTimeoutRef.current = null;
      }, 2000);
    } catch {
      // clipboard write failed silently
    }
  };

  // neutralization keys off the extension we are about to write, not the artifact
  // type: a `code` artifact with language `csv` also lands as a .csv file
  const downloadExtension = getFileExtension(artifact);
  const downloadsAsSpreadsheet = spreadsheetExportDelimiter(downloadExtension) !== null;

  const handleDownload = () => {
    if (!hasContent) return;
    const { body, mimeType } = spreadsheetSafeExport(artifact.content, downloadExtension);
    const blob = new Blob([body], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifact.title || 'artifact'}.${downloadExtension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const supportsDocumentExport =
    ['code', 'presentation', 'mermaid', 'markdown', 'document'].includes(artifact.type) &&
    (nativeExportFormats.includes('pdf') || nativeExportFormats.includes('word'));
  const supportsExcelExport = isTabularType(artifact.type) && nativeExportFormats.includes('excel');
  const supportsMarkdownExport = isTabularType(artifact.type);

  const handleCopyMarkdown = async () => {
    try {
      const data = parseTabular(artifact.content);
      if (!data) return;
      await navigator.clipboard.writeText(toMarkdownTable(data));
    } catch {
      // clipboard write failed silently
    }
  };

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportTriggerRef = useRef<HTMLButtonElement | null>(null);
  const exportPanelRef = useRef<HTMLDivElement | null>(null);
  const closeExportMenu = useCallback(() => setExportMenuOpen(false), []);
  useMenuKeyboard({
    open: exportMenuOpen,
    onClose: closeExportMenu,
    panelRef: exportPanelRef,
    triggerRef: exportTriggerRef,
  });

  return (
    <div
      className={cn('rounded-lg border border-border overflow-hidden bg-card shadow-e1', className)}
      data-artifact-id={artifact.id}
      data-testid="artifact-renderer"
    >
      {/* Header */}
      <div className="flex flex-row items-center justify-between space-y-0 px-3 py-2 bg-muted/50 border-b border-border">
        <div className="flex items-center gap-2">
          {getArtifactIcon(artifact.type)}
          <span className="text-sm font-semibold">
            {artifact.title ||
              `${artifact.type.charAt(0).toUpperCase() + artifact.type.slice(1)} Artifact`}
          </span>
          {artifact.language && (
            <span className="text-xs px-1.5 py-0.5 rounded-compact border border-border text-muted-foreground">
              {artifact.language}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {/* Apply to file, delegate to host */}
          {artifact.type === 'code' && onApplyCode && (
            <button
              type="button"
              onClick={() => onApplyCode(artifact.id, artifact.content)}
              aria-label="Apply code to file"
              className="h-8 w-8 flex items-center justify-center rounded-compact hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Copy */}
          <button
            type="button"
            onClick={handleCopy}
            disabled={awaitingOutput}
            aria-label={copied ? 'Copied!' : 'Copy to clipboard'}
            className="h-8 w-8 flex items-center justify-center rounded-compact hover:bg-accent text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-success-text" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Export dropdown */}
          <div className="relative">
            <button
              ref={exportTriggerRef}
              type="button"
              disabled={awaitingOutput}
              aria-label="Download or export artifact"
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={() => setExportMenuOpen((o) => !o)}
              className="h-8 flex items-center justify-center gap-0.5 px-2 rounded-compact hover:bg-accent text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <ChevronDown className="h-2.5 w-2.5 ms-0.5" />
            </button>
            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-[var(--z-control)]"
                  onClick={() => setExportMenuOpen(false)}
                  aria-hidden
                />
                <div
                  ref={exportPanelRef}
                  role="menu"
                  aria-label="Export options"
                  className="absolute end-0 top-full mt-1 z-[var(--z-dropdown)] min-w-[180px] rounded-md border border-border bg-card shadow-e3 py-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleDownload();
                      setExportMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-foreground hover:bg-accent transition-colors"
                  >
                    <Download className="h-4 w-4" />
                    {downloadsAsSpreadsheet
                      ? `Download as ${downloadExtension.toUpperCase()}`
                      : 'Download as text'}
                  </button>

                  {(supportsDocumentExport || supportsExcelExport) && (
                    <div className="my-1 border-t border-border" />
                  )}

                  {supportsDocumentExport && onExportNative && (
                    <>
                      {nativeExportFormats.includes('pdf') && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onExportNative(
                              'pdf',
                              artifact.id,
                              artifact.content,
                              artifact.title || 'document',
                            );
                            setExportMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-foreground hover:bg-accent transition-colors"
                        >
                          <FileText className="h-4 w-4 text-muted-foreground" />
                          Export as PDF
                        </button>
                      )}
                      {nativeExportFormats.includes('word') && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onExportNative(
                              'word',
                              artifact.id,
                              artifact.content,
                              artifact.title || 'document',
                            );
                            setExportMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-foreground hover:bg-accent transition-colors"
                        >
                          <FileText className="h-4 w-4" />
                          Export as Word
                        </button>
                      )}
                    </>
                  )}

                  {supportsExcelExport && onExportNative && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onExportNative(
                          'excel',
                          artifact.id,
                          artifact.content,
                          artifact.title || 'spreadsheet',
                        );
                        setExportMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-foreground hover:bg-accent transition-colors"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                      Export as Excel
                    </button>
                  )}

                  {supportsMarkdownExport && (
                    <>
                      <div className="my-1 border-t border-border" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          handleCopyMarkdown();
                          setExportMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-foreground hover:bg-accent transition-colors"
                      >
                        <Table2 className="h-4 w-4" />
                        Copy as Markdown
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="overflow-hidden">
        {awaitingOutput ? (
          <div className="p-4 text-sm text-muted-foreground">Waiting for tool output...</div>
        ) : artifact.type === 'code' && artifact.language === 'mermaid' ? (
          <MermaidArtifact artifact={artifact} isDark={darkMode} />
        ) : artifact.type === 'code' ? (
          <CodeArtifact artifact={artifact} />
        ) : isTabularType(artifact.type) ? (
          <SpreadsheetArtifact artifact={artifact} />
        ) : artifact.type === 'chart' ? (
          <ChartArtifact artifact={artifact} isDark={isDark} className="border-0 rounded-none" />
        ) : artifact.type === 'mermaid' ? (
          <MermaidArtifact artifact={artifact} isDark={darkMode} />
        ) : artifact.type === 'svg' ||
          (typeof artifact.content === 'string' &&
            artifact.content.trimStart().startsWith('<svg')) ? (
          <SvgArtifact artifact={artifact} />
        ) : artifact.type === 'markdown' ? (
          <MarkdownArtifact artifact={artifact} />
        ) : artifact.type === 'react' || artifact.type === 'component' ? (
          <ReactPreview code={artifact.content} />
        ) : artifact.type === 'presentation' ? (
          <PresentationArtifact artifact={artifact} />
        ) : artifact.type === 'email' ? (
          <EmailArtifact artifact={artifact} />
        ) : artifact.type === 'html' ? (
          <HtmlArtifact artifact={artifact} />
        ) : artifact.type === 'document' ? (
          <MarkdownArtifact artifact={artifact} />
        ) : (
          <div className="p-4 text-sm text-muted-foreground">Unsupported artifact type</div>
        )}
      </div>
    </div>
  );
}
