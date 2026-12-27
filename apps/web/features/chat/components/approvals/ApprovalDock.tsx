'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { describeMcpTool } from '@agiworkforce/cloud-contracts';
import { TOOL_APPROVAL_ACTION_LABELS, TOOL_APPROVAL_HIGH_RISK_NOTICE } from '@agiworkforce/types';
import { useUiTranslation, type ApprovalFurtherAnswer } from '@agiworkforce/ui';
import type { Message } from '@shared/stores/web-chat-store';
import { toolApprovalLabel } from '@/lib/tool-copy';
import {
  isApprovalTurnLive,
  isPausedAnswerUnsent,
  notifyPausedTurnListeners,
  useToolApprovalResolver,
  type ToolApprovalDecision,
} from '@/lib/hooks/useChatStream';
import { approvalPosition, isHighRiskApproval } from '../../lib/approval-queue';
import { useChatToolAllowanceStore } from '../../stores/chat-tool-allowance-store';
import { approvalKey, collectPendingApprovals, type PendingApprovalItem } from './ApprovalInbox';
import { DockedApproval } from './DockedApproval';

/** The requests that are asked at the message box, so the transcript only says that it waits. */
export interface ApprovalDock {
  holds: (assistantMessageId: string, toolCallId: string) => boolean;
  holdsTurn: (assistantMessageId: string) => boolean;
  /** The request on show, or null while the message box is back. */
  shownKey: string | null;
  /** Brings back a question the person set aside to write a message. */
  resume: (() => void) | null;
}

const ApprovalDockContext = createContext<ApprovalDock | null>(null);
export const ApprovalDockProvider = ApprovalDockContext.Provider;

export function useApprovalDock(): ApprovalDock | null {
  return useContext(ApprovalDockContext);
}

export interface ApprovalDockOptions {
  messages: Message[];
  conversationId: string | null | undefined;
  onResolve: (
    assistantMessageId: string,
    toolCallId: string,
    decision: ToolApprovalDecision,
  ) => Promise<void>;
}

function questionLabel(item: PendingApprovalItem) {
  const described = describeMcpTool(item.name);
  return described
    ? {
        label: `${described.toolLabel} in ${described.serverLabel}`,
        connectorName: described.serverLabel,
        toolLabel: described.toolLabel,
      }
    : { label: toolApprovalLabel(item.name) ?? item.name };
}

function useSteady<T>(value: T): T {
  const held = useRef({ value, text: '' });
  const text = JSON.stringify(value);
  if (held.current.text !== text) held.current = { value, text };
  return held.current.value;
}

const LONGEST_TIMER_MS = 2 ** 31 - 1;

/** Takes a request off the message box at the moment its time runs out. */
function useExpiryNotice(waiting: readonly PendingApprovalItem[]) {
  const nextExpiry = Math.min(
    ...waiting.map((item) => Date.parse(item.request?.expiresAt ?? '') || Infinity),
  );
  useEffect(() => {
    const wait = nextExpiry - Date.now();
    if (wait > LONGEST_TIMER_MS) return undefined;
    const timer = setTimeout(notifyPausedTurnListeners, Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [nextExpiry]);
}

export function useApprovalDockState({
  messages,
  conversationId,
  onResolve,
}: ApprovalDockOptions): {
  dock: ApprovalDock;
  question: ReactNode;
  /** A request can still be answered, whether it is on show or set aside. */
  waiting: boolean;
  /** The question on show already says that the last answer was not sent. */
  saysUnsent: boolean;
} {
  useToolApprovalResolver();
  const { t } = useUiTranslation('chat');
  const [setAsideMessageId, setSetAsideMessageId] = useState<string | null>(null);
  const allowForChat = useChatToolAllowanceStore((state) => state.allowForChat);

  const collected = useMemo(() => collectPendingApprovals(messages), [messages]);
  const waiting = useSteady(
    collected.filter((item) => isApprovalTurnLive(item.assistantMessageId)),
  );
  useExpiryNotice(waiting);
  const current = waiting[0] ?? null;
  const setAside = current !== null && current.assistantMessageId === setAsideMessageId;
  const shown = setAside ? null : current;
  const message = shown
    ? messages.find((candidate) => candidate.id === shown.assistantMessageId)
    : undefined;
  const place = shown
    ? approvalPosition(
        message,
        waiting.filter((item) => item.assistantMessageId === shown.assistantMessageId).length,
      )
    : null;
  const highRisk = shown !== null && isHighRiskApproval(message, shown.toolCallId);
  const unsent = shown !== null && isPausedAnswerUnsent(shown.assistantMessageId);

  const resume = useCallback(() => setSetAsideMessageId(null), []);
  const shownKey = shown ? approvalKey(shown) : null;
  const dock = useMemo<ApprovalDock>(() => {
    const held = new Set(waiting.map(approvalKey));
    return {
      holds: (assistantMessageId, toolCallId) =>
        held.has(approvalKey({ assistantMessageId, toolCallId })),
      holdsTurn: (assistantMessageId) =>
        waiting.some((item) => item.assistantMessageId === assistantMessageId),
      shownKey,
      resume: setAside ? resume : null,
    };
  }, [resume, setAside, shownKey, waiting]);

  const count = place?.count ?? 0;
  const position = place?.position ?? 0;
  const question = useMemo(() => {
    if (!shown) return null;
    const unreviewed = shown.review === undefined;
    const extraAnswers: ApprovalFurtherAnswer[] = [
      ...(unreviewed && !highRisk && conversationId
        ? [
            {
              id: 'chat',
              label: TOOL_APPROVAL_ACTION_LABELS.allowForChat,
              onChoose: () => {
                allowForChat(conversationId, shown.name);
                void onResolve(shown.assistantMessageId, shown.toolCallId, 'approved');
              },
            },
          ]
        : []),
      {
        id: 'write',
        label: t('question.writeInstead', 'Write a message instead'),
        hint: t('question.writeInsteadHint', 'Sending it closes this question.'),
        onChoose: () => setSetAsideMessageId(shown.assistantMessageId),
      },
    ];
    return (
      <DockedApproval
        key={approvalKey(shown)}
        toolCallId={shown.toolCallId}
        {...questionLabel(shown)}
        {...(shown.parameters ? { parameters: shown.parameters } : {})}
        {...(shown.review ? { review: shown.review } : {})}
        {...(shown.request ? { request: shown.request } : {})}
        {...(count > 1
          ? {
              position: t('question.position', 'Question {{position}} of {{count}}', {
                position,
                count,
              }),
            }
          : {})}
        {...(unreviewed && highRisk ? { notice: TOOL_APPROVAL_HIGH_RISK_NOTICE } : {})}
        {...(unsent
          ? { problem: t('question.sendFailed', 'Your answer was not sent. Try again.') }
          : {})}
        extraAnswers={extraAnswers}
        decided={false}
        onDecide={(toolCallId, decision) =>
          void onResolve(shown.assistantMessageId, toolCallId, decision)
        }
      />
    );
  }, [allowForChat, conversationId, count, highRisk, onResolve, position, shown, t, unsent]);

  return { dock, question, waiting: current !== null, saysUnsent: unsent };
}
