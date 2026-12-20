import type { ComponentProps } from 'react';
import type { SendPreviewInput, WorkUsageRecovery } from '@agiworkforce/types';
import {
  ChatInput,
  type ChatInputHandle,
  type ComposerSendOutcome,
} from '@/src/features/chat/components/ChatInput';
import type { Attachment } from '@/src/features/chat/components/AttachmentPreview';
import type { DraftProvenance } from '@/src/features/chat/draftStore';

interface ComposerProps {
  onSend: (
    text: string,
    attachments?: Attachment[],
  ) => ComposerSendOutcome | Promise<ComposerSendOutcome>;
  isStreaming?: boolean;
  onStop?: () => void;
  onOpenModelPicker?: () => void;
  onOpenVoiceMode?: () => void;
  onOpenCompare?: () => void;
  onOpenExport?: () => void;
  onOpenAddToChat?: () => void;
  isOnline?: boolean;
  queueSize?: number;
  attachRef?: React.RefObject<ChatInputHandle | null>;
  isThreadActive?: boolean;
  initialText?: string;
  draftKey?: string;
  conversationId?: string;
  draftProvenance?: DraftProvenance;
  sendPreview?: SendPreviewInput;
  attachmentPrivacyShortLabel?: string;
  selectedSkillName?: string;
  onClearSelectedSkill?: () => void;
  exhaustedUsageRecovery?: WorkUsageRecovery | null;
  onRefusedSendChange?: (refused: boolean) => void;
  onHasTextChange?: (hasText: boolean) => void;
  metaTrailing?: ComponentProps<typeof ChatInput>['metaTrailing'];
}

export function Composer({
  onSend,
  isStreaming,
  onStop,
  onOpenModelPicker,
  onOpenVoiceMode,
  onOpenCompare,
  onOpenExport,
  onOpenAddToChat,
  isOnline,
  queueSize,
  attachRef,
  isThreadActive,
  initialText,
  draftKey,
  conversationId,
  draftProvenance,
  sendPreview,
  attachmentPrivacyShortLabel,
  selectedSkillName,
  onClearSelectedSkill,
  exhaustedUsageRecovery,
  onRefusedSendChange,
  onHasTextChange,
  metaTrailing,
}: ComposerProps) {
  return (
    <ChatInput
      onSend={onSend}
      isStreaming={isStreaming}
      onStop={onStop}
      onOpenModelPicker={onOpenModelPicker}
      onOpenVoiceMode={onOpenVoiceMode}
      onOpenCompare={onOpenCompare}
      onOpenExport={onOpenExport}
      onOpenAddToChat={onOpenAddToChat}
      isOnline={isOnline}
      queueSize={queueSize}
      attachRef={attachRef}
      isThreadActive={isThreadActive}
      initialText={initialText}
      draftKey={draftKey}
      conversationId={conversationId}
      draftProvenance={draftProvenance}
      sendPreview={sendPreview}
      attachmentPrivacyShortLabel={attachmentPrivacyShortLabel}
      selectedSkillName={selectedSkillName}
      onClearSelectedSkill={onClearSelectedSkill}
      exhaustedUsageRecovery={exhaustedUsageRecovery}
      onRefusedSendChange={onRefusedSendChange}
      onHasTextChange={onHasTextChange}
      metaTrailing={metaTrailing}
    />
  );
}
