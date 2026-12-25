'use client';

import { useCallback, useMemo, useState } from 'react';
import { Check, ChevronRight, ShieldCheck, X } from 'lucide-react';
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Spinner,
  Textarea,
  translateUiPlural,
  useUiTranslation,
} from '@agiworkforce/ui';
import {
  TOOL_APPROVAL_DESTRUCTIVE_NOTICE,
  TOOL_APPROVAL_GUIDANCE_MAX_LENGTH,
  TOOL_APPROVAL_RISK_LABELS,
  effectiveToolApprovalReview,
  toolApprovalReasonText,
  type ToolApprovalRequestContext,
  type ToolApprovalReview,
} from '@agiworkforce/cloud-contracts';
import { TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import type { Message } from '@shared/stores/web-chat-store';
import {
  isApprovalTurnLive,
  isPausedAnswerUnsent,
  type ToolApprovalDecision,
} from '@/lib/hooks/useChatStream';
import { humanizeToolName } from '../messages/ToolTimeline';
import { isAwaitingToolApproval } from '../../lib/pending-approval';
import { cn } from '@shared/lib/utils';
import { RISK_TEXT } from './ToolApprovalCard';
import { ToolApprovalActionDetails } from './ToolApprovalActionDetails';

// Same tones as the in-chat ToolApprovalCard, which keeps its copy private.
export interface PendingApprovalItem {
  assistantMessageId: string;
  toolCallId: string;
  name: string;
  label: string;
  /** The call's arguments, shown in full the way the in-chat card shows them. */
  parameters?: Record<string, unknown>;
  /** Absent when the server sent none; the inbox then shows the fail-closed high-risk wording. */
  review?: ToolApprovalReview;
  /** The agent and reason the server sent with the request. */
  request?: ToolApprovalRequestContext;
}

type ResolveApproval = (
  assistantMessageId: string,
  toolCallId: string,
  decision: ToolApprovalDecision,
  guidance?: string,
) => Promise<void>;

interface ApprovalInboxProps {
  messages: Message[];
  onResolve: ResolveApproval;
  onShowMessage?: (assistantMessageId: string) => void;
  isApprovalLive?: (assistantMessageId: string) => boolean;
}

function approvalParameters(input: string | Record<string, unknown> | undefined): {
  parameters?: Record<string, unknown>;
} {
  if (input === undefined) return {};
  if (typeof input !== 'string') return Object.keys(input).length > 0 ? { parameters: input } : {};
  if (!input.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(input);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const parameters = parsed as Record<string, unknown>;
      return Object.keys(parameters).length > 0 ? { parameters } : {};
    }
    return { parameters: { input: parsed } };
  } catch {
    return { parameters: { input } };
  }
}

function reviewOf(review: ToolApprovalReview | undefined): { review?: ToolApprovalReview } {
  return review ? { review } : {};
}

export function collectPendingApprovals(messages: Message[]): PendingApprovalItem[] {
  const approvals: PendingApprovalItem[] = [];
  const seen = new Set<string>();

  for (const message of messages) {
    if (message.role !== 'assistant') continue;

    const projection = message.metadata?.cloudApproval;
    if (projection) {
      for (const call of projection.calls) {
        if (call.approvalDecision) continue;
        const key = `${message.id}:${call.toolCallId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const entry = message.metadata?.tools?.find((tool) => tool.toolCallId === call.toolCallId);
        approvals.push({
          assistantMessageId: message.id,
          toolCallId: call.toolCallId,
          name: call.name,
          label: humanizeToolName(call.name, call.input),
          ...approvalParameters(call.input),
          ...reviewOf(entry?.approvalReview),
          ...(entry?.approvalRequest ? { request: entry.approvalRequest } : {}),
        });
      }
      continue;
    }

    for (const tool of message.metadata?.tools ?? []) {
      if (!isAwaitingToolApproval(tool) || !tool.toolCallId) continue;
      const key = `${message.id}:${tool.toolCallId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      approvals.push({
        assistantMessageId: message.id,
        toolCallId: tool.toolCallId,
        name: tool.name,
        label: humanizeToolName(tool.name, tool.args, tool.parameters ?? tool.rawArgs),
        ...approvalParameters(tool.parameters ?? tool.rawArgs ?? tool.args),
        ...reviewOf(tool.approvalReview),
        ...(tool.approvalRequest ? { request: tool.approvalRequest } : {}),
      });
    }
  }

  return approvals;
}

function approvalKey(item: PendingApprovalItem) {
  return `${item.assistantMessageId}:${item.toolCallId}`;
}

export function ApprovalInbox({
  messages,
  onResolve,
  onShowMessage,
  isApprovalLive = isApprovalTurnLive,
}: ApprovalInboxProps) {
  const approvals = useMemo(() => collectPendingApprovals(messages), [messages]);
  const [resolvingKeys, setResolvingKeys] = useState<Set<string>>(() => new Set());
  const [guidanceByKey, setGuidanceByKey] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const { t } = useUiTranslation('chat');

  const resolve = useCallback(
    async (item: PendingApprovalItem, decision: ToolApprovalDecision) => {
      const key = approvalKey(item);
      const guidance = guidanceByKey[key]?.trim();
      setResolvingKeys((current) => new Set(current).add(key));
      try {
        await onResolve(item.assistantMessageId, item.toolCallId, decision, guidance || undefined);
        if (isPausedAnswerUnsent(item.assistantMessageId)) return;
        setGuidanceByKey((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
      } finally {
        setResolvingKeys((current) => {
          const next = new Set(current);
          next.delete(key);
          return next;
        });
      }
    },
    [guidanceByKey, onResolve],
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="relative h-8 gap-1.5 px-2"
          aria-label={`Approvals (${approvals.length} pending)`}
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span className="hidden text-sm @min-[52rem]:inline">Approvals</span>
          {approvals.length > 0 && (
            <span
              className="flex h-4 min-w-4 items-center justify-center rounded-full bg-warning-fill px-1 text-caption font-semibold leading-none text-warning-on-fill"
              aria-hidden="true"
            >
              {approvals.length > 99 ? '99+' : approvals.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Approvals</h2>
            <p className="text-sm text-muted-foreground">
              {approvals.length === 0
                ? 'No tools are waiting for a decision.'
                : translateUiPlural('chat', 'counts.toolRequestsNeedReview', approvals.length, {
                    one: '{{count}} tool request needs your review.',
                    other: '{{count}} tool requests need your review.',
                  })}
            </p>
          </div>
          <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </div>

        {approvals.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">
            New requests will appear here and inline in the conversation.
          </div>
        ) : (
          <div className="max-h-[min(30rem,70vh)] overflow-y-auto p-2">
            {approvals.map((item) => {
              const key = approvalKey(item);
              const resolving = resolvingKeys.has(key);
              const expired = !isApprovalLive(item.assistantMessageId);
              const effective = effectiveToolApprovalReview(item.review);

              return (
                <article
                  key={key}
                  className="rounded-lg border border-border/60 bg-muted/15 p-3 [&+&]:mt-2"
                >
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      className="mt-0.5 h-4 w-4 shrink-0 text-warning-text"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-medium">{item.label}</h3>
                      <p className="truncate font-mono text-caption text-muted-foreground">
                        {item.name}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full border border-border px-2 py-0.5 text-xs font-medium',
                        RISK_TEXT[effective.riskTier],
                      )}
                    >
                      {TOOL_APPROVAL_RISK_LABELS[effective.riskTier]}
                    </span>
                  </div>
                  {item.request?.agent ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Agent{' '}
                      <span className="font-medium text-foreground">{item.request.agent.name}</span>
                    </p>
                  ) : null}
                  {item.request?.reason ? (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {toolApprovalReasonText(item.request.reason, item.request.agent?.name)}
                    </p>
                  ) : null}
                  {effective.destructive ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {TOOL_APPROVAL_DESTRUCTIVE_NOTICE}
                    </p>
                  ) : null}

                  <ToolApprovalActionDetails parameters={item.parameters} />

                  {expired ? (
                    <div className="mt-3 rounded-md bg-warning-fill/10 px-2.5 py-2 text-sm text-warning-text">
                      This request expired. Open the conversation to rerun the turn.
                    </div>
                  ) : (
                    <>
                      <Textarea
                        id={`approval-guidance-${key}`}
                        value={guidanceByKey[key] ?? ''}
                        onChange={(event) =>
                          setGuidanceByKey((current) => ({ ...current, [key]: event.target.value }))
                        }
                        disabled={resolving}
                        rows={2}
                        maxLength={TOOL_APPROVAL_GUIDANCE_MAX_LENGTH}
                        placeholder="Add guidance to steer the run (optional)"
                        aria-label={`Guidance for ${item.label}`}
                        className="mt-3 min-h-16 resize-none text-sm"
                      />
                      {isPausedAnswerUnsent(item.assistantMessageId) && !resolving ? (
                        <p role="alert" className="mt-2 text-sm text-warning-text">
                          {t('question.sendFailed', 'Your answer was not sent. Try again.')}
                        </p>
                      ) : null}
                      <div className="mt-2 flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5"
                          disabled={resolving}
                          onClick={() => void resolve(item, 'rejected')}
                          aria-label={`${TOOL_APPROVAL_ACTION_LABELS.deny} ${item.label}`}
                        >
                          {resolving ? (
                            <Spinner className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {TOOL_APPROVAL_ACTION_LABELS.deny}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 gap-1.5"
                          disabled={resolving}
                          onClick={() => void resolve(item, 'approved')}
                          aria-label={`${TOOL_APPROVAL_ACTION_LABELS.approve} ${item.label}`}
                        >
                          {resolving ? (
                            <Spinner className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {TOOL_APPROVAL_ACTION_LABELS.approve}
                        </Button>
                      </div>
                    </>
                  )}

                  {onShowMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onShowMessage(item.assistantMessageId);
                      }}
                      className="mt-2 flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Show in conversation
                      <ChevronRight className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
