import { useCallback } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import { openHelpArticle } from '@/src/features/support/HelpArticleLink';
import { EntryButton, IntroSheet } from '@/src/ui/entry';
import { usePromptTurn } from '@/src/features/onboarding/promptCoordinator';

const PROMO_STORE_NAME = 'library-feature-promo';

export const LIBRARY_PROMO_TITLE = 'Reuse files from any chat';
export const LIBRARY_PROMO_BODY =
  'Everything you upload or generate is saved here, ready to attach again.';

interface LibraryPromoState {
  hydrated: boolean;
  seen: boolean;
  markSeen: () => void;
}

export const useLibraryPromoStore = create<LibraryPromoState>()(
  persist(
    (set) => ({
      hydrated: false,
      seen: false,
      markSeen: () => set({ seen: true }),
    }),
    {
      name: PROMO_STORE_NAME,
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      partialize: (state) => ({ seen: state.seen }),
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('[library-feature-promo] Hydration failed:', error);
        useLibraryPromoStore.setState({ hydrated: true });
      },
    },
  ),
);

rehydrateWhenMmkvReady(useLibraryPromoStore, PROMO_STORE_NAME);

export function LibraryFeaturePromoSheet() {
  const wantsTurn = useLibraryPromoStore((state) => state.hydrated && !state.seen);
  const visible = usePromptTurn('library-tip', wantsTurn);
  const markSeen = useLibraryPromoStore((state) => state.markSeen);

  const handleLearnMore = useCallback(() => {
    markSeen();
    void openHelpArticle('library');
  }, [markSeen]);

  return (
    <IntroSheet
      visible={visible}
      onClose={markSeen}
      testID="library-promo"
      title={LIBRARY_PROMO_TITLE}
      body={LIBRARY_PROMO_BODY}
      footer={<EntryButton label="Learn more" onPress={handleLearnMore} />}
    />
  );
}
