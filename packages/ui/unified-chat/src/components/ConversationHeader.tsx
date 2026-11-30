import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Check,
  MessageCircleDashed,
  Package,
  PanelRight,
  Pencil,
  Share2,
  X,
} from 'lucide-react';
import type { AgentPresence } from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { cn } from '../lib/utils';
import { useChatStore } from '../stores/chatStore';
import { AgentHeaderControls } from './agents/AgentHeaderControls';
import { AgentStatusPill } from './agents/AgentStatusPill';

/**
 * A chat that is never written to history. `canToggle` is false once the chat
 * has messages: a conversation cannot move in or out of history mid-thread.
 */
export interface TemporaryChatControl {
  active: boolean;
  canToggle: boolean;
  onToggle: () => void;
}

/**
 * The header of an agent's thread: the agent's name and status take the place
 * of the conversation title, and the thread is not renamed or made temporary.
 */
export interface ConversationHeaderAgent {
  name: string;
  avatar?: ReactNode;
  presence: AgentPresence;
  takeOverHref?: string;
  onDelete?: () => void | Promise<void>;
  onTogglePanel?: () => void;
  panelOpen?: boolean;
}

export interface ConversationHeaderProps {
  agent?: ConversationHeaderAgent;
  onRename?: (conversationId: string, title: string) => void | Promise<void>;
  temporaryChat?: TemporaryChatControl;
  onShare?: (conversationId: string) => void | Promise<void>;
  onToggleArtifacts?: () => void;
  artifactsOpen?: boolean;
  artifactCount?: number;
  onToggleStats?: () => void;
  statsOpen?: boolean;
}

export function ConversationHeader({
  agent,
  onRename,
  temporaryChat,
  onShare,
  onToggleArtifacts,
  artifactsOpen = false,
  artifactCount = 0,
  onToggleStats,
  statsOpen = false,
}: ConversationHeaderProps = {}) {
  const { t } = useUiTranslation('chat');
  const currentId = useChatStore((s) => s.activeConversationId);
  const conversation = useChatStore((s) => s.conversations.find((c) => c.id === currentId));
  const updateConversation = useChatStore((s) => s.updateConversation);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  useEffect(() => {
    setEditing(false);
  }, [currentId]);

  const beginRename = useCallback(() => {
    setDraft(conversation?.title ?? '');
    setEditing(true);
  }, [conversation?.title]);

  const commitRename = useCallback(() => {
    const next = draft.trim();
    setEditing(false);
    if (!conversation || !next || next === conversation.title) return;
    updateConversation(conversation.id, { title: next });
    void onRename?.(conversation.id, next);
  }, [conversation, draft, onRename, updateConversation]);

  if (!conversation) return null;

  const title = agent
    ? agent.name
    : temporaryChat?.active
      ? t('header.temporaryChat', 'Temporary chat')
      : conversation.title || t('header.newConversation', 'New Conversation');
  const canRename = Boolean(onRename) && !temporaryChat?.active && !agent;

  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--chat-border)] px-4 py-2">
      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (isImeComposingKey(e.nativeEvent)) return;
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') setEditing(false);
          }}
          aria-label={t('header.conversationTitle', 'Conversation title')}
          className="min-w-0 flex-1 rounded-compact border border-[var(--chat-border)] bg-[var(--chat-input-bg)] px-2 py-1 text-sm text-[var(--chat-fg)] focus:outline-none focus:ring-2 focus:ring-[var(--chat-focus-ring)]"
        />
      ) : (
        <ConversationTitle title={title} agent={agent} />
      )}

      <div className="flex flex-shrink-0 items-center gap-1">
        {editing ? (
          <>
            <HeaderAction
              label={t('header.saveTitle', 'Save title')}
              onClick={commitRename}
              icon={Check}
            />
            <HeaderAction
              label={t('header.cancelRename', 'Cancel rename')}
              onClick={() => setEditing(false)}
              icon={X}
            />
          </>
        ) : (
          <>
            {agent ? (
              <AgentHeaderControls
                agentName={agent.name}
                takeOverHref={agent.takeOverHref}
                onDelete={agent.onDelete}
              />
            ) : null}
            {agent?.onTogglePanel ? (
              <HeaderAction
                label={t('header.toggleAgentPanel', 'Agent panel')}
                onClick={agent.onTogglePanel}
                icon={PanelRight}
                pressed={agent.panelOpen ?? false}
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center"
              />
            ) : null}
            {!agent && temporaryChat && (temporaryChat.canToggle || temporaryChat.active) ? (
              <HeaderAction
                label={
                  temporaryChat.active
                    ? t(
                        'header.temporaryChatOn',
                        "Temporary chat: this chat won't be saved to history",
                      )
                    : t('header.temporaryChatOff', 'Start a temporary chat')
                }
                onClick={temporaryChat.onToggle}
                icon={MessageCircleDashed}
                pressed={temporaryChat.active}
                disabled={!temporaryChat.canToggle}
              />
            ) : null}
            {canRename ? (
              <HeaderAction
                label={t('header.renameConversation', 'Rename conversation')}
                onClick={beginRename}
                icon={Pencil}
              />
            ) : null}
            {onToggleArtifacts ? (
              <HeaderAction
                label={
                  artifactCount > 0
                    ? t('header.toggleArtifactsCount', 'Toggle artifacts panel ({{count}})', {
                        count: artifactCount,
                      })
                    : t('header.toggleArtifacts', 'Toggle artifacts panel')
                }
                onClick={onToggleArtifacts}
                icon={Package}
                pressed={artifactsOpen}
                badge={artifactCount > 0 ? artifactCount : undefined}
              />
            ) : null}
            {onToggleStats ? (
              <HeaderAction
                label={t('header.toggleStats', 'Stats')}
                onClick={onToggleStats}
                icon={BarChart3}
                pressed={statsOpen}
              />
            ) : null}
            {onShare ? (
              <HeaderAction
                label={t('header.shareConversation', 'Share chat')}
                onClick={() => void onShare(conversation.id)}
                icon={Share2}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

function ConversationTitle({ title, agent }: { title: string; agent?: ConversationHeaderAgent }) {
  if (!agent) {
    return (
      <h1 title={title} className="min-w-0 flex-1 truncate text-h5 text-[var(--chat-fg)]">
        {title}
      </h1>
    );
  }
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
      {agent.avatar}
      <h1 title={title} className="min-w-0 truncate text-h5 text-[var(--chat-fg)]">
        {title}
      </h1>
      <AgentStatusPill status={agent.presence} />
    </div>
  );
}

function HeaderAction({
  label,
  onClick,
  icon: Icon,
  pressed,
  badge,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  icon: typeof Pencil;
  pressed?: boolean;
  badge?: number;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      className={cn(
        'inline-flex items-center gap-1 rounded-compact p-1.5 text-[var(--chat-text-muted)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-fg)] focus:outline-none focus:ring-2 focus:ring-[var(--chat-focus-ring)] disabled:cursor-default disabled:hover:bg-transparent aria-pressed:text-[var(--chat-fg)]',
        className,
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {badge === undefined ? null : (
        <span className="text-caption font-medium leading-none" aria-hidden>
          {badge}
        </span>
      )}
    </button>
  );
}
