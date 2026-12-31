import { useCallback } from 'react';
import { Alert, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { ShieldAlert } from 'lucide-react-native';

import { Text } from '@/components/ui/Text';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { useThemeColors } from '@/src/ui/theme';

/**
 * There is no Dispatch-specific safety document under `apps/web/app` today.
 * verified 2026-08-01: the route list has no `dispatch/`, `pairing/` or
 * `safety/` directory. `/security` is the closest page that actually exists and
 * actually answers the question ("Sandboxed by default", "Approval flow",
 * "Audit trail"), so it is what this links to. Repoint this constant if a
 * dedicated pairing-safety page ships.
 */
export const DISPATCH_SAFETY_PATH = '/security';

export function PairingRiskDisclosure({ className }: { className?: string }) {
  const colors = useThemeColors();

  const handleOpenSafetyGuide = useCallback(async () => {
    const opened = await openWebContentPage(DISPATCH_SAFETY_PATH);
    if (!opened) {
      Alert.alert('Error', "Couldn't open the link. Try again.", undefined, {
        cancelable: true,
      });
    }
  }, []);

  return (
    <View className={`w-full${className ? ` ${className}` : ''}`}>
      <View className="flex-row items-start gap-2">
        <ShieldAlert size={14} color={colors.agentWarning} style={{ marginTop: 2 }} />
        <Text className="text-sm text-white/60 leading-5 flex-1">
          Tasks you send from this phone can read and change files on that computer. Only pair
          devices you trust.
        </Text>
      </View>
      <PressableBox
        onPress={() => void handleOpenSafetyGuide()}
        className="self-start mt-2 py-1"
        accessibilityRole="link"
        accessibilityLabel="Learn how to use Dispatch safely. Opens agiworkforce.com in your browser."
      >
        <Text className="text-sm font-medium" style={{ color: colors.teal }}>
          Learn how to use this safely
        </Text>
      </PressableBox>
    </View>
  );
}
