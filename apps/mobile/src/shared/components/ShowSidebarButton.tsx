import { useTranslation } from 'react-i18next';
import { PanelLeft } from 'lucide-react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { useThemeColors } from '@/src/ui/theme';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import { useSettingsStore } from '@/stores/settingsStore';

const BUTTON_SIZE = 44;

/**
 * Pins the sidebar again from a page whose header has no drawer button, such
 * as a settings sub-page. Renders nothing unless the window has room for the
 * sidebar and the person hid it.
 */
export function ShowSidebarButton() {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const { fitsPersistentDrawer, usesPersistentDrawer } = useResponsiveLayout();
  const setSidebarCollapsed = useSettingsStore((s) => s.setSidebarCollapsed);
  if (!fitsPersistentDrawer || usesPersistentDrawer) return null;
  return (
    <Pressable
      testID="screen-header-show-sidebar"
      onPress={() => setSidebarCollapsed(false)}
      accessibilityRole="button"
      accessibilityLabel={t('drawer.showSidebar')}
      style={({ pressed }) => ({
        width: BUTTON_SIZE,
        height: BUTTON_SIZE,
        borderRadius: BUTTON_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
      })}
    >
      <PanelLeft size={20} color={colors.textSecondary} />
    </Pressable>
  );
}
