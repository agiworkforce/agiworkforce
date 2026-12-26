import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { FEEDBACK_PICTURE_MAX_BYTES } from '@agiworkforce/cloud-contracts';
import { ImagePlus, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { SAFE_IMAGE_PICKER_OPTIONS } from '@/src/features/media/image-normalization';
import { discardPickerCopy } from '@/src/features/media/pickerCache';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { attachedFacts } from './report';

export interface FeedbackScreenshot {
  uri: string;
  mimeType: string;
  dataUrl: string;
}

const PICTURE_LIMIT_MB = FEEDBACK_PICTURE_MAX_BYTES / (1024 * 1024);
const SCREENSHOT_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function screenshotFromAsset(
  asset: Pick<ImagePicker.ImagePickerAsset, 'uri' | 'base64' | 'mimeType'>,
): FeedbackScreenshot | 'too-large' | 'unsupported' {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  if (!asset.base64 || !SCREENSHOT_TYPES.has(mimeType)) return 'unsupported';
  if (Math.floor((asset.base64.length * 3) / 4) > FEEDBACK_PICTURE_MAX_BYTES) return 'too-large';
  return { uri: asset.uri, mimeType, dataUrl: `data:${mimeType};base64,${asset.base64}` };
}

interface ScreenshotFieldProps {
  screenshot: FeedbackScreenshot | null;
  onChange: (screenshot: FeedbackScreenshot | null) => void;
  disabled: boolean;
}

export function ScreenshotField({ screenshot, onChange, disabled }: ScreenshotFieldProps) {
  const { colors } = useTheme();
  const { t } = useTranslation(['settings']);
  const pickScreenshot = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      ...SAFE_IMAGE_PICKER_OPTIONS,
      mediaTypes: ['images'],
      base64: true,
      quality: 0.7,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    const picked = screenshotFromAsset(asset);
    if (picked === 'too-large') {
      Alert.alert(
        t('settings:feedbackReport.pictureTooLargeTitle'),
        t('settings:feedbackReport.pictureTooLargeBody', { limit: PICTURE_LIMIT_MB }),
      );
      return;
    }
    if (picked === 'unsupported') {
      Alert.alert('Picture not supported', 'Choose a PNG, JPEG or WebP picture.');
      return;
    }
    onChange(picked);
  }, [onChange, t]);

  if (!screenshot) {
    return (
      <Pressable
        onPress={() => void pickScreenshot()}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Add a screenshot or photo"
        style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <ImagePlus size={18} color={colors.textSecondary} />
        <Text style={{ color: colors.textPrimary, fontSize: typeScale.subhead }}>
          Add a screenshot or photo
        </Text>
      </Pressable>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Image
        source={{ uri: screenshot.uri }}
        style={{ width: 64, height: 64, borderRadius: 10 }}
        contentFit="cover"
        cachePolicy="memory"
        accessible
        accessibilityLabel="Attached picture"
      />
      <Pressable
        onPress={() => {
          void discardPickerCopy(screenshot.uri);
          onChange(null);
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Remove picture"
        style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}
      >
        <X size={16} color={colors.textSecondary} />
        <Text style={{ color: colors.textPrimary, fontSize: typeScale.footnote }}>
          Remove picture
        </Text>
      </Pressable>
    </View>
  );
}

interface ChoiceRowProps {
  label: string;
  accessibilityLabel: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}

export function ChoiceRow({
  label,
  accessibilityLabel,
  value,
  onChange,
  disabled,
}: ChoiceRowProps) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Text style={{ flex: 1, color: colors.textPrimary, fontSize: typeScale.subhead }}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}

/** What goes with every report whatever the person chose, named before it is sent. */
export function AttachedFacts({ forRefusal }: { forRefusal: boolean }) {
  const { colors } = useTheme();
  const { t } = useTranslation(['settings']);
  const [facts] = useState(attachedFacts);
  const style = { color: colors.textMuted, fontSize: typeScale.footnote, lineHeight: 18 } as const;
  return (
    <>
      <Text style={style}>{t('settings:feedbackReport.attached', { facts })}</Text>
      {forRefusal ? <Text style={style}>{t('settings:feedbackReport.refusalIds')}</Text> : null}
    </>
  );
}
