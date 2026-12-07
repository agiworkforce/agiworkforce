import { useState } from 'react';
import { View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { ChevronDown, ChevronUp, Cloud, HardDrive } from 'lucide-react-native';
import { isAutoModeModelId, type SendPreviewPresentation } from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { HEADER_TEXT_SCALE_LIMIT } from './WorkModeSwitch';

export interface SendPreviewProps {
  presentation: SendPreviewPresentation;
  defaultExpanded?: boolean;
}

const SIGN_IN_FOR_CLOUD = 'Sign in for AGI Cloud';
const SIGN_IN_FOR_CLOUD_DETAIL =
  'Sign in to use AGI Cloud chat. Local Mode stays available on this device.';

function destinationLabel(presentation: SendPreviewPresentation): string {
  if (presentation.staysLocal) return 'Stays on device';
  if (presentation.providerMode === 'DirectByok') return SIGN_IN_FOR_CLOUD;
  return 'Sent to AGI Cloud';
}

/**
 * The one sentence behind the destination label, in the words a person would
 * say it. A model is named only when the person chose one: Auto has no name to
 * give before the answer, and a destination with no model label names none.
 * Attachments are named because they leave the device; payload sizes, prompt
 * lengths and retention wording stay out of the app (mobile/VQ-4).
 */
export function sendDetailsSentence(presentation: SendPreviewPresentation): string {
  if (presentation.providerMode === 'DirectByok') return SIGN_IN_FOR_CLOUD_DETAIL;
  const where = presentation.staysLocal ? 'Stays on this device' : 'Sent to AGI Cloud';
  const named = presentation.modelId && !isAutoModeModelId(presentation.modelId);
  const sentence =
    named && presentation.modelLabel
      ? `${where} and answered by ${presentation.modelLabel}.`
      : `${where}.`;
  // Files leave the device with the message, so the count stays.
  return presentation.attachmentLabel
    ? `${sentence} ${presentation.attachmentLabel} included.`
    : sentence;
}

export function SendPreview({ presentation, defaultExpanded = false }: SendPreviewProps) {
  const colors = useThemeColors();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const label = destinationLabel(presentation);
  const Icon = presentation.staysLocal ? HardDrive : Cloud;

  return (
    <View testID="send-preview" style={{ gap: 2 }}>
      <PressableBox
        testID="send-preview-toggle"
        onPress={() => setExpanded((prev) => !prev)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${label}. ${expanded ? 'Hide' : 'Show'} send details`}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
        style={{
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          minHeight: 24,
          paddingVertical: 4,
          paddingHorizontal: 4,
        }}
      >
        <Icon size={14} color={colors.textMuted} />
        <Text
          maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
          style={{
            flexShrink: 1,
            fontSize: typeScale.caption,
            fontWeight: '600',
            color: colors.textMuted,
          }}
        >
          {label}
        </Text>
        {expanded ? (
          <ChevronUp size={10} color={colors.textMuted} />
        ) : (
          <ChevronDown size={10} color={colors.textMuted} />
        )}
      </PressableBox>
      {expanded ? (
        <Text
          testID="send-preview-panel"
          style={{
            paddingHorizontal: 4,
            fontSize: typeScale.caption,
            color: colors.textSecondary,
          }}
        >
          {sendDetailsSentence(presentation)}
        </Text>
      ) : null}
    </View>
  );
}
