import { useEffect } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { radii, useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useSettingsStore } from '@/stores/settingsStore';
import { usePromptTurn } from '@/src/features/onboarding/promptCoordinator';

// Above the 44 point voice button and still inside the message box, in the empty end of its text row.
const HINT_BOTTOM_OFFSET = 46;
const HINT_HEIGHT = 30;
/**
 * The hint is drawn from inside the narrow send-button slot. An absolutely
 * positioned box with no width is measured against that slot's width, which
 * clipped the chip to "T.." (mobile/VQ-1). The wrapper therefore carries a
 * width of its own and the chip sizes to its text inside it.
 */
export const VOICE_INTRO_HINT_MAX_WIDTH = 240;
export const VOICE_INTRO_HINT_VISIBLE_MS = 8000;

export function useVoiceIntroHintVisible(): boolean {
  const hintSeen = useSettingsStore((s) => s.voiceHintSeen);
  const voiceSeen = useSettingsStore((s) => s.voiceOnboardingSeen);
  return !hintSeen && !voiceSeen;
}

export function dismissVoiceIntroHint(): void {
  const { voiceHintSeen, setVoiceHintSeen } = useSettingsStore.getState();
  if (!voiceHintSeen) setVoiceHintSeen(true);
}

export function VoiceIntroHint() {
  const colors = useThemeColors();
  const visible = usePromptTurn('voice-hint', useVoiceIntroHintVisible());

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(dismissVoiceIntroHint, VOICE_INTRO_HINT_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityRole="text"
      accessibilityLabel="Tip: tap the voice button to talk instead of typing"
      testID="chat.composer.voice-hint"
      style={{
        position: 'absolute',
        right: 0,
        bottom: HINT_BOTTOM_OFFSET,
        width: VOICE_INTRO_HINT_MAX_WIDTH,
        alignItems: 'flex-end',
      }}
    >
      <View
        testID="chat.composer.voice-hint.chip"
        style={{
          flexShrink: 0,
          height: HINT_HEIGHT,
          justifyContent: 'center',
          paddingHorizontal: 12,
          borderRadius: radii.full,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceElevated,
        }}
      >
        <Text
          style={{ color: colors.textPrimary, fontSize: typeScale.footnote, fontWeight: '500' }}
        >
          Try voice
        </Text>
      </View>
    </View>
  );
}
