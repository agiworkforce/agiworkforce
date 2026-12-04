import { View, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Menu, PanelLeft } from 'lucide-react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useNotificationCenter } from '@/services/notifications';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import { useSettingsStore } from '@/stores/settingsStore';
import { useHeaderWindowInsets } from '@/src/platform/windowControls';

const BUTTON_SIZE = 44;
const PIP_ON_BUTTON_CORNER: ViewStyle = { position: 'absolute', top: -1, right: -3 };
const NOTIFICATIONS_ROUTE = '/(app)/notifications';

function UnreadPip({ count, placement }: { count: number; placement?: ViewStyle }) {
  const colors = useThemeColors();
  return (
    <View
      testID="drawer-unread-badge"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        ...placement,
        minWidth: 17,
        height: 17,
        borderRadius: 9,
        paddingHorizontal: 4,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.agentError,
        borderWidth: 1,
        borderColor: colors.surfaceBase,
      }}
    >
      {/* No "99+" truncation: the notification centre keeps at most 50
          items (services/notifications.ts), so the count is always two
          digits and the pip's width is already bounded. */}
      <Text style={{ color: colors.accentText, fontSize: typeScale.caption, fontWeight: '700' }}>
        {String(count)}
      </Text>
    </View>
  );
}

export interface DrawerButtonProps {
  onPress: () => void;
  testID?: string;
  /**
   * False when the header row already clears the window controls itself, so
   * the button is not moved twice.
   */
  clearsWindowControls?: boolean;
}

export function DrawerButton({ onPress, testID, clearsWindowControls = true }: DrawerButtonProps) {
  const colors = useThemeColors();
  const { t } = useTranslation();
  const router = useRouter();
  const { unreadCount } = useNotificationCenter();
  const { usesPersistentDrawer, fitsPersistentDrawer } = useResponsiveLayout();
  const setSidebarCollapsed = useSettingsStore((s) => s.setSidebarCollapsed);
  const windowInsets = useHeaderWindowInsets();
  const leadingInset = clearsWindowControls ? windowInsets.leading : 0;
  const slotStyle: ViewStyle = {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    ...(leadingInset > 0 ? { marginStart: leadingInset } : null),
  };

  // Beside the permanent sidebar there is no drawer to open, so the slot keeps
  // its width for the header and carries only the unread count.
  if (usesPersistentDrawer) {
    return (
      <View style={slotStyle}>
        {unreadCount > 0 ? (
          <Pressable
            testID="drawer-notifications-link"
            onPress={() =>
              router.push(NOTIFICATIONS_ROUTE as unknown as Parameters<typeof router.push>[0])
            }
            accessibilityLabel={`Open notifications, ${unreadCount} unread`}
            accessibilityRole="button"
            style={({ pressed }) => ({
              width: BUTTON_SIZE,
              height: BUTTON_SIZE,
              borderRadius: BUTTON_SIZE / 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
            })}
          >
            <UnreadPip count={unreadCount} />
          </Pressable>
        ) : null}
      </View>
    );
  }

  // The user hid a sidebar the window has room for: this button pins it again
  // rather than sliding it over the page.
  const restoresSidebar = fitsPersistentDrawer;
  const label = restoresSidebar ? t('drawer.showSidebar') : 'Open navigation drawer';
  const Icon = restoresSidebar ? PanelLeft : Menu;

  return (
    <View style={slotStyle}>
      <Pressable
        testID={testID}
        onPress={restoresSidebar ? () => setSidebarCollapsed(false) : onPress}
        accessibilityLabel={unreadCount > 0 ? `${label}, ${unreadCount} unread` : label}
        accessibilityRole="button"
        style={({ pressed }) => ({
          width: BUTTON_SIZE,
          height: BUTTON_SIZE,
          borderRadius: BUTTON_SIZE / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
        })}
      >
        <Icon size={20} color={colors.textSecondary} />
      </Pressable>

      {/* An indicator, not a control. A 17pt target glued to the corner of this
          button could never reach 44pt without swallowing the button's own
          taps, so the count is announced as part of this button's label. */}
      {unreadCount > 0 ? <UnreadPip count={unreadCount} placement={PIP_ON_BUTTON_CORNER} /> : null}
    </View>
  );
}
