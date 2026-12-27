import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/src/features/auth/store';
import { useTierStore } from '@/src/features/billing/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useSettingsStore } from '@/stores/settingsStore';

export interface CouncilOffer {
  /** Whether this composer shows Council: a Cloud chat of an account whose plan includes it. */
  offered: boolean;
  /** Why it cannot be used in this chat, for a chat that is otherwise offered it. */
  blockedReason: string | null;
}

/** Like the other plan features of the composer, Council is left out where the plan leaves it out. */
export function useCouncilOffer(draftKey: string): CouncilOffer {
  const { t } = useTranslation('chat');
  const cloud = useChatAppModeStore((state) => state.appMode === 'cloud');
  const signedIn = useAuthStore((state) => state.isClerkSignedIn);
  const granted = useTierStore((state) => state.grantedCapabilities.includes('canUseCouncil'));
  const temporaryChat = useChatCloudMessageStore(
    (state) => state.conversations.find((chat) => chat.id === draftKey)?.temporary,
  );
  const temporaryNext = useSettingsStore((state) => state.isTemporaryChat);
  const offered = cloud && signedIn && granted;
  return {
    offered,
    blockedReason: offered && (temporaryChat ?? temporaryNext) ? t('council.menu.temporary') : null,
  };
}
