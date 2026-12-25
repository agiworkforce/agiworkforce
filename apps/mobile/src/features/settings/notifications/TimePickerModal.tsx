import { useCallback, useState } from 'react';
import {
  View,
  Modal,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Clock, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useEscapeKey } from '@/src/features/keyboard-commands';

const TYPED_TIME = /^(\d{1,2}):(\d{1,2})$/;

function normalizedTime(typed: string): string | null {
  const match = TYPED_TIME.exec(typed.trim());
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
  return `${(match[1] ?? '').padStart(2, '0')}:${(match[2] ?? '').padStart(2, '0')}`;
}

export interface TimePickerModalProps {
  visible: boolean;
  title: string;
  inputLabel: string;
  quickTimes: readonly string[];
  currentValue: string;
  onClose: () => void;
  onConfirm: (time: string) => void;
}

export function TimePickerModal({
  visible,
  title,
  inputLabel,
  quickTimes,
  currentValue,
  onClose,
  onConfirm,
}: TimePickerModalProps) {
  const colors = useThemeColors();
  const { t } = useTranslation(['settings']);
  const { width } = useWindowDimensions();
  const [value, setValue] = useState(currentValue);
  const [refused, setRefused] = useState(false);
  const modalWidth = Math.min(width - 48, 320);

  const changeValue = useCallback((next: string) => {
    setValue(next);
    setRefused(false);
  }, []);

  const handleConfirm = useCallback(() => {
    const time = normalizedTime(value);
    if (time === null) {
      setRefused(true);
      return;
    }
    onConfirm(time);
    onClose();
  }, [value, onConfirm, onClose]);

  useEscapeKey(visible, onClose, 'close');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        accessible={false}
        className="flex-1 justify-center items-center"
        style={{ backgroundColor: colors.scrim }}
        onPress={onClose}
      >
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable accessible={false} onPress={(e) => e.stopPropagation()}>
            <View
              accessibilityViewIsModal
              className="rounded-2xl p-5"
              style={{
                backgroundColor: colors.surfaceOverlay,
                paddingBottom: 20,
                width: modalWidth,
              }}
            >
              <View className="flex-row items-center justify-between mb-4">
                <Text className="text-[15px] font-semibold" style={{ color: colors.textPrimary }}>
                  {title}
                </Text>
                <Pressable
                  hitSlop={8}
                  onPress={onClose}
                  className="w-7 h-7 rounded-full items-center justify-center"
                  style={({ pressed }) => ({
                    backgroundColor: pressed ? colors.surfaceHover : colors.transparent,
                  })}
                  accessibilityLabel="Close time picker"
                  accessibilityRole="button"
                >
                  <X size={16} color={colors.textMuted} />
                </Pressable>
              </View>

              <View
                className="rounded-xl px-4 py-3 mb-4 flex-row items-center"
                style={{
                  backgroundColor: colors.surfaceElevated,
                  borderWidth: 1,
                  borderColor: refused ? colors.agentError : colors.transparent,
                }}
              >
                <Clock size={16} color={colors.textMuted} style={{ marginRight: 10 }} />
                <TextInput
                  accessibilityLabel={inputLabel}
                  value={value}
                  onChangeText={changeValue}
                  placeholder="HH:MM"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numbers-and-punctuation"
                  maxLength={5}
                  returnKeyType="done"
                  onSubmitEditing={handleConfirm}
                  style={{
                    flex: 1,
                    color: colors.textPrimary,
                    fontSize: typeScale.headline,
                    fontVariant: ['tabular-nums'],
                  }}
                  selectTextOnFocus
                />
              </View>

              {refused ? (
                <Text
                  accessibilityRole="alert"
                  className="text-sm mb-4"
                  style={{ color: colors.agentError }}
                >
                  {t('settings:timeNotValid')}
                </Text>
              ) : null}

              <View className="flex-row flex-wrap gap-2 mb-4">
                {quickTimes.map((time) => (
                  <Pressable
                    accessibilityLabel={`Set time to ${time}`}
                    accessibilityRole="button"
                    key={time}
                    onPress={() => changeValue(time)}
                    className="px-3 py-1.5 rounded-lg active:opacity-70"
                    style={{
                      backgroundColor:
                        value === time ? colors.accentSurface : colors.surfaceElevated,
                      borderWidth: value === time ? 1 : 0,
                      borderColor: colors.accentBorder,
                    }}
                  >
                    <Text
                      className="text-sm"
                      style={{ color: value === time ? colors.teal : colors.textSecondary }}
                    >
                      {time}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={{ marginTop: 8 }}>
                <Pressable
                  accessibilityLabel="Set Time"
                  accessibilityRole="button"
                  onPress={handleConfirm}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.textPrimary,
                    borderColor: colors.textPrimary,
                    borderRadius: 10,
                    borderWidth: 1,
                    justifyContent: 'center',
                    minHeight: 44,
                    width: '100%',
                  }}
                >
                  <Text
                    style={{
                      color: colors.surfaceElevated,
                      fontSize: typeScale.subhead,
                      fontWeight: '600',
                    }}
                  >
                    Set Time
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Cancel"
                  accessibilityRole="button"
                  onPress={onClose}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surfaceElevated,
                    borderColor: colors.border,
                    borderRadius: 10,
                    borderWidth: 1,
                    justifyContent: 'center',
                    marginTop: 8,
                    minHeight: 44,
                    width: '100%',
                  }}
                >
                  <Text
                    style={{
                      color: colors.textPrimary,
                      fontSize: typeScale.subhead,
                      fontWeight: '600',
                    }}
                  >
                    Cancel
                  </Text>
                </Pressable>
              </View>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}
