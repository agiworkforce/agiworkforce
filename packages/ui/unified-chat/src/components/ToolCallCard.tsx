import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  memo,
} from 'react';
import { AlertCircle, Check, Copy, X as XIcon } from 'lucide-react';
import {
  TOOL_APPROVAL_ACTION_LABELS,
  TOOL_APPROVAL_HIGH_RISK_NOTICE,
  detectFileDiff,
  detectResultDiff,
  toolApprovalStakes,
  type FileDiff,
} from '@agiworkforce/types';
import { ApprovalAnswers, Button } from '@agiworkforce/ui';
import {
  InlineToolCall,
  type InlineToolCallStatus,
  type InlineToolIconStyle,
  type InlineToolKind,
} from './InlineToolCall';
import { codeLanguageLabel } from './markdown/codeFileName';
import { HighlightedCode } from './markdown/HighlightedCode';
import { copyTextToClipboard } from '../lib/clipboard';
import { cn } from '../lib/utils';
import { humanizeToolErrorText } from '../lib/tool-failure';
import './markdown/codeBlock.css';

export {
  classifyToolFailure,
  humanizeToolErrorText,
  toolFailureReason,
  type ToolFailureKind,
} from '../lib/tool-failure';

export {
  detectFileDiff,
  detectResultDiff,
  looksLikeUnifiedDiff,
  parseUnifiedDiff,
  type DiffLine,
  type DiffLineType,
  type FileDiff,
} from '@agiworkforce/types';

export type ToolCallStatus =
  | 'pending'
  | 'running'
  | 'complete'
  | 'error'
  | 'awaiting_approval'
  | 'awaiting_device'
  | 'cancelled';

/** Why nothing waits for a device any more though its step never ended. */
export type DeviceWaitOver = 'expired' | 'superseded';

export function deviceWaitOverText(
  deviceName: string | undefined,
  reason: DeviceWaitOver = 'expired',
): string {
  const device = deviceName ?? 'your desktop';
  return reason === 'superseded'
    ? `A newer message came before ${device} finished this step. Ask again on that device.`
    : `This step waited too long for ${device}. Ask again on that device.`;
}

/** What a step says of itself once the request to run it can no longer be answered. */
export const LAPSED_STEP_LABEL = 'Did not run';

export interface ToolCallCardProps {
  id: string;
  name: string;
  nameObject?: string;
  nameStatesFailure?: boolean;
  status: ToolCallStatus;
  requiresApproval?: boolean;
  riskLevel?: 'low' | 'medium' | 'high';
  /**
   * Set while this step is running on one particular machine. Naming the device
   * is the whole point on every surface that is not it: the user has to know
   * where to go, and a bare spinner does not say.
   */
  deviceStep?: { deviceName: string; onThisDevice: boolean; waitOver?: DeviceWaitOver };
  args?: Record<string, unknown>;
  commandText?: string;
  showParameters?: boolean;
  result?: string;
  error?: string;
  errorDetail?: string;
  elapsedMs?: number;
  startedAt?: number;
  kind?: InlineToolKind;
  iconLetter?: string;
  mark?: ReactNode;
  failureReason?: string;
  onApprove?: (id: string) => void;
  onApproveForChat?: (id: string) => void;
  onReject?: (id: string) => void;
  onCancel?: (id: string) => void;
  expired?: boolean;
  /** The surface itself says that the request expired, so the card does not say it again. */
  expiryToldOutside?: boolean;
  onResend?: (id: string) => void;
  showCopyAction?: boolean;
  completionLabel?: string;
  iconStyle?: Exclude<InlineToolIconStyle, 'lucide'>;
  toolName?: string;
  footer?: ReactNode;
  className?: string;
}

const CODE_EXECUTION_TOOLS = new Set([
  'execute_code',
  'code_execute',
  'run_code',
  'execute',
  'computer',
  'jupyter_execute',
]);

export function detectCodeBlock(
  toolName: string,
  parameters?: Record<string, unknown>,
): { language: string; code: string } | null {
  if (!parameters) return null;
  const n = toolName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const isCodeTool =
    CODE_EXECUTION_TOOLS.has(n) ||
    n.includes('execute') ||
    n.includes('run_code') ||
    n.includes('computer');
  if (!isCodeTool) return null;

  const language = typeof parameters['language'] === 'string' ? parameters['language'] : 'python';
  const code =
    typeof parameters['code'] === 'string'
      ? parameters['code']
      : typeof parameters['command'] === 'string'
        ? parameters['command']
        : null;
  if (!code) return null;
  return { language, code };
}

const MAX_RENDERED_DIFF_LINES = 400;

function FileDiffBlock({ filePath, lines, additions, deletions }: FileDiff) {
  const visible = lines.slice(0, MAX_RENDERED_DIFF_LINES);
  const truncated = lines.length - visible.length;

  return (
    <div
      data-testid="tool-file-diff"
      className="rounded-compact border border-[var(--chat-border)] bg-[var(--chat-code-bg)] overflow-hidden"
    >
      <div className="flex items-center gap-2 px-2 py-1 border-b border-[var(--chat-border)]">
        <span className="flex-1 truncate font-mono text-caption text-muted-foreground">
          {filePath ?? 'diff'}
        </span>
        <span className="font-mono text-caption text-success-text">+{additions}</span>
        <span className="font-mono text-caption text-danger-text">-{deletions}</span>
      </div>
      <div className="max-h-48 overflow-auto font-mono text-caption leading-snug">
        {visible.map((line, index) => (
          <div
            key={index}
            data-diff-line={line.type}
            className={cn(
              'flex',
              line.type === 'add' && 'bg-[var(--diff-added-fill)] text-[var(--diff-added-text)]',
              line.type === 'remove' &&
                'bg-[var(--diff-removed-fill)] text-[var(--diff-removed-text)]',
              line.type === 'meta' && 'text-info-text',
              line.type === 'context' && 'text-muted-foreground',
            )}
          >
            <span aria-hidden="true" className="w-4 shrink-0 select-none text-center">
              {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
            </span>
            <span className="flex-1 whitespace-pre pe-2">{line.content || ' '}</span>
          </div>
        ))}
        {truncated > 0 && (
          <div className="px-2 py-1 text-muted-foreground">… {truncated} more lines</div>
        )}
      </div>
    </div>
  );
}

function HighlightedCodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!(await copyTextToClipboard(code))) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    },
    [code],
  );

  return (
    <div className="code-block-container group relative">
      <div className="code-block-header-bar">
        <span className="code-block-lang-label">{codeLanguageLabel(language)}</span>
        <button
          type="button"
          aria-label={copied ? 'Code copied' : 'Copy code'}
          onClick={handleCopy}
          className="h-6 gap-1 px-1.5 text-caption flex items-center rounded-compact text-[var(--chat-code-lang-label)] hover:bg-[var(--chat-code-copy-hover-bg)] hover:text-[var(--chat-code-copy-hover-fg)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
        >
          {copied ? (
            <Check className="h-2.5 w-2.5" aria-hidden="true" />
          ) : (
            <Copy className="h-2.5 w-2.5" aria-hidden="true" />
          )}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="code-block-body">
        <pre className="overflow-auto max-h-48">
          <HighlightedCode
            code={code}
            language={language}
            enabled
            className={`language-${language}`}
          />
        </pre>
      </div>
    </div>
  );
}

function toInlineStatus(
  status: ToolCallStatus,
  requiresApproval?: boolean,
  expired?: boolean,
): InlineToolCallStatus {
  if (requiresApproval || status === 'awaiting_approval') {
    return expired ? 'partial' : 'awaiting-approval';
  }
  if (status === 'awaiting_device') return expired ? 'partial' : 'awaiting-approval';
  switch (status) {
    case 'complete':
      return 'success';
    case 'error':
      return 'error';
    case 'cancelled':
      return 'partial';
    case 'running':
      return 'running';
    case 'pending':
    default:
      return 'pending';
  }
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60_000).toFixed(1)}m`;
}

const ToolCallCardComponent = ({
  id,
  name,
  nameObject,
  nameStatesFailure,
  status,
  requiresApproval = false,
  riskLevel,
  deviceStep,
  args,
  commandText,
  showParameters = true,
  result,
  error,
  errorDetail,
  elapsedMs,
  startedAt,
  kind,
  iconLetter,
  mark,
  failureReason,
  onApprove,
  onApproveForChat,
  onReject,
  onCancel,
  expired = false,
  expiryToldOutside = false,
  onResend,
  showCopyAction = true,
  completionLabel,
  iconStyle = 'badge',
  toolName,
  footer,
  className,
}: ToolCallCardProps) => {
  const isPlain = iconStyle === 'plain';
  const [copied, setCopied] = useState(false);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const timerStartRef = useRef<number>(startedAt ?? Date.now());

  useEffect(() => {
    if (status !== 'running' || startedAt == null) return;
    timerStartRef.current = startedAt;
    const tick = () => setLiveElapsed(Date.now() - timerStartRef.current);
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [status, startedAt]);

  const isApprovalGated = requiresApproval || status === 'awaiting_approval';
  const showDeviceWait = status === 'awaiting_device' && !expired;
  const showExpiredDevice = status === 'awaiting_device' && expired;
  const showApprovalPrompt =
    isApprovalGated && !expired && (Boolean(onApprove) || Boolean(onReject));
  const highRiskApproval = showApprovalPrompt && riskLevel === 'high';
  const approvalLapsed = isApprovalGated && expired;
  const showExpiredApproval = approvalLapsed && (!expiryToldOutside || Boolean(onResend));
  const canCancel = status === 'running' && Boolean(onCancel);
  const hasArgs = args != null && Object.keys(args).length > 0;
  const inlineStatus = useMemo(
    () => toInlineStatus(status, requiresApproval, expired),
    [status, requiresApproval, expired],
  );
  const codeBlock = useMemo(() => detectCodeBlock(toolName ?? name, args), [toolName, name, args]);
  const requestDiff = useMemo(() => (codeBlock ? null : detectFileDiff(args)), [codeBlock, args]);
  const resultDiff = useMemo(() => detectResultDiff(result, args), [result, args]);
  const approvalStakes = useMemo(
    () => (showApprovalPrompt ? toolApprovalStakes(name, args) : []),
    [showApprovalPrompt, name, args],
  );
  const displayError = useMemo(() => {
    const raw = errorDetail ?? error;
    // The opened row scrolls, so it is where the whole message can be read.
    return raw ? humanizeToolErrorText(raw, Number.POSITIVE_INFINITY) : undefined;
  }, [errorDetail, error]);

  const durationLabel =
    status === 'running' && startedAt != null
      ? formatDuration(liveElapsed)
      : elapsedMs != null && status === 'complete'
        ? formatDuration(elapsedMs)
        : undefined;

  const handleCopy = useCallback(
    async (e: React.MouseEvent) => {
      e.stopPropagation();
      const text = JSON.stringify({ tool: name, args: args ?? commandText ?? {}, status }, null, 2);
      if (!(await copyTextToClipboard(text))) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    },
    [name, args, commandText, status],
  );

  const body =
    showDeviceWait ||
    showExpiredDevice ||
    showApprovalPrompt ||
    showExpiredApproval ||
    (showParameters && (hasArgs || commandText)) ||
    result ||
    errorDetail ||
    error ? (
      <div className={isPlain ? 'space-y-2' : 'space-y-2 -m-4 p-2'}>
        {showDeviceWait && (
          <div className="flex items-center gap-2 p-2 rounded-compact">
            <AlertCircle className="h-3.5 w-3.5 text-warning-text flex-shrink-0" />
            <p className="flex-1 text-xs text-muted-foreground">
              {deviceStep?.onThisDevice
                ? 'Running on this device. Approve it if your desktop asks.'
                : `Waiting for ${deviceStep?.deviceName ?? 'your desktop'}. Open the desktop app to continue.`}
            </p>
            {onCancel && (
              <button
                type="button"
                onClick={() => onCancel(id)}
                className="h-6 px-2 text-xs font-medium rounded-compact border border-border bg-background hover:bg-muted transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {showExpiredDevice && (
          <div className="flex items-center gap-2 p-2 rounded-compact">
            <AlertCircle className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
            <p className="flex-1 text-xs text-muted-foreground">
              {deviceWaitOverText(deviceStep?.deviceName, deviceStep?.waitOver)}
            </p>
          </div>
        )}

        {showExpiredApproval && (
          <div className="flex items-center gap-2 p-2 rounded-compact">
            {expiryToldOutside ? null : (
              <>
                <AlertCircle className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                <p className="flex-1 text-xs text-muted-foreground">
                  This request expired.{' '}
                  {onResend
                    ? ' Send a new message to try again.'
                    : ' Send a new message to continue.'}
                </p>
              </>
            )}
            {onResend && (
              <button
                type="button"
                onClick={() => onResend(id)}
                className="h-6 px-2 text-xs font-medium rounded-compact border border-border bg-background hover:bg-muted transition-colors"
              >
                Resend
              </button>
            )}
          </div>
        )}

        {approvalStakes.length > 0 && (
          <dl
            data-testid="tool-approval-stakes"
            className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-compact border border-border p-2 text-xs"
          >
            {approvalStakes.map((stake) => (
              <Fragment key={`${stake.kind}:${stake.label}`}>
                <dt className="text-muted-foreground">{stake.label}</dt>
                <dd className="min-w-0 break-words font-medium">{stake.value}</dd>
              </Fragment>
            ))}
          </dl>
        )}

        {showParameters && (hasArgs || commandText) && (
          <div>
            {isPlain && codeBlock ? null : (
              <p className="text-caption text-muted-foreground mb-1 ms-0.5">Request</p>
            )}
            {codeBlock ? (
              <HighlightedCodeBlock language={codeBlock.language} code={codeBlock.code} />
            ) : requestDiff ? (
              <FileDiffBlock {...requestDiff} />
            ) : commandText ? (
              <pre className="font-mono text-caption leading-snug p-2 rounded-compact bg-[var(--chat-code-bg)] border border-[var(--chat-border)] overflow-x-auto max-h-48 overflow-y-auto select-text">
                {commandText}
              </pre>
            ) : (
              <pre className="overflow-auto max-h-40 rounded-compact bg-[var(--chat-code-bg)] p-2.5 text-xs font-mono leading-relaxed scrollbar-thin">
                {JSON.stringify(args, null, 2)}
              </pre>
            )}
          </div>
        )}

        {showApprovalPrompt && (
          <div className="space-y-3 p-2 text-sm">
            <p className="text-foreground">
              {highRiskApproval
                ? TOOL_APPROVAL_HIGH_RISK_NOTICE
                : 'This tool requires approval before execution.'}
            </p>
            <ApprovalAnswers
              allow={{
                label: TOOL_APPROVAL_ACTION_LABELS.allow,
                disabled: !onApprove,
                onChoose: () => onApprove?.(id),
              }}
              deny={{
                label: TOOL_APPROVAL_ACTION_LABELS.deny,
                disabled: !onReject,
                onChoose: () => onReject?.(id),
              }}
              more={
                onApproveForChat && !highRiskApproval
                  ? [
                      {
                        id: 'chat',
                        label: TOOL_APPROVAL_ACTION_LABELS.allowForChat,
                        onChoose: () => onApproveForChat(id),
                      },
                    ]
                  : []
              }
            />
          </div>
        )}

        {result && (
          <div>
            <p className="text-caption text-muted-foreground mb-1 ms-0.5">Response</p>
            {resultDiff ? (
              <FileDiffBlock {...resultDiff} />
            ) : (
              <pre className="overflow-auto max-h-48 rounded-compact bg-[var(--chat-code-bg)] p-2.5 text-xs font-mono leading-relaxed scrollbar-thin">
                {result}
              </pre>
            )}
          </div>
        )}

        {displayError && (
          <div>
            <p className="text-caption text-muted-foreground mb-1 ms-0.5">Error</p>
            <pre className="overflow-auto max-h-48 rounded-compact bg-[var(--chat-code-bg)] p-2.5 text-xs font-mono leading-relaxed text-danger-text scrollbar-thin">
              {displayError}
            </pre>
          </div>
        )}

        {showParameters && !hasArgs && !commandText && !result && !error && !errorDetail && (
          <p className="text-xs text-muted-foreground px-1">No parameters</p>
        )}
      </div>
    ) : undefined;

  return (
    <div className={cn('w-full', className)}>
      <div className={cn('group relative', !isPlain && 'my-0.5')}>
        <InlineToolCall
          id={id}
          label={name}
          labelObject={nameObject}
          labelStatesFailure={nameStatesFailure}
          status={inlineStatus}
          statusLabel={approvalLapsed ? LAPSED_STEP_LABEL : undefined}
          kind={kind}
          iconStyle={isPlain ? 'plain' : 'badge'}
          iconLetter={iconLetter}
          mark={mark}
          errorReason={failureReason}
          argSummary={isPlain ? undefined : durationLabel}
          errorMessage={status === 'error' ? error : undefined}
          body={body}
          defaultOpen={showApprovalPrompt || approvalLapsed}
          completionLabel={completionLabel}
          trailingAction={
            canCancel || showCopyAction ? (
              <div
                className={cn(
                  'pointer-events-none flex items-center gap-1.5 opacity-0 transition-opacity duration-quick',
                  'group-hover:pointer-events-auto group-hover:opacity-100',
                  'group-focus-within:pointer-events-auto group-focus-within:opacity-100',
                  '[@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100',
                  canCancel && 'pointer-events-auto opacity-100',
                )}
              >
                {canCancel && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Cancel"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCancel!(id);
                    }}
                    className="h-6 w-6 text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    <XIcon className="h-3 w-3" />
                  </Button>
                )}
                {showCopyAction && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={copied ? 'Copied' : 'Copy'}
                    onClick={handleCopy}
                    className="h-6 w-6 text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    {copied ? (
                      <Check className="h-3 w-3 text-success-text" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </Button>
                )}
              </div>
            ) : undefined
          }
        />
      </div>

      {footer}
    </div>
  );
};

ToolCallCardComponent.displayName = 'ToolCallCard';

export const ToolCallCard = memo(ToolCallCardComponent);
