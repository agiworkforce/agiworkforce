import { useCallback } from 'react';
import { useSettingsStore } from '@shared/stores/web-settings-store';

const NO_PINNED_IDS: string[] = [];

export function useNavOverflow() {
  const pinnedNavIds = useSettingsStore((state) => state.pinnedNavIds) ?? NO_PINNED_IDS;
  const navMoreOpen = useSettingsStore((state) => state.navMoreOpen) ?? false;
  const setNavItemPinned = useSettingsStore((state) => state.setNavItemPinned);
  const setNavMoreOpen = useSettingsStore((state) => state.setNavMoreOpen);
  const onToggleNavPin = useCallback(
    (id: string, pinned: boolean) => setNavItemPinned(id, pinned),
    [setNavItemPinned],
  );
  return {
    pinnedNavIds,
    navMoreOpen,
    onNavMoreOpenChange: setNavMoreOpen,
    onToggleNavPin,
  };
}
