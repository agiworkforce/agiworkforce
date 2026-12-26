import { useState, useCallback, useMemo } from 'react';
import {
  View,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
} from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Bug, ImagePlus, Lightbulb, MessageCircle, X } from 'lucide-react-native';
import { Switch } from '@/components/ui/Switch';
import { discardPickerCopy } from '@/src/features/media/pickerCache';
import { Text } from '@/components/ui/Text';
import { api } from '@/services/api';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { ScreenHeader } from '@/src/shared/components/cloud-screen';
import { useGoBack } from '@/src/shared/hooks/useGoBack';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { SUPPORT_EMAIL } from '@/src/features/support/contact';
import { useNoMailAppAlert } from '@/src/features/support/useNoMailAppAlert';
import { feedbackClientContext } from './clientContext';
import { FEEDBACK_SCREEN_TITLE } from './presentation';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import { SAFE_IMAGE_PICKER_OPTIONS } from '@/src/features/media/image-normalization';

type FeedbackType = 'bug' | 'feature' | 'general';

interface FeedbackScreenshot {
  uri: string;
  dataUrl: string;
}

// The server keeps screenshots up to 4 MiB of PNG, JPEG or WebP.
const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
const SCREENSHOT_TYPES: ReadonlySet<string> = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function screenshotFromAsset(
  asset: Pick<ImagePicker.ImagePickerAsset, 'uri' | 'base64' | 'mimeType'>,
): FeedbackScreenshot | 'too-large' | 'unsupported' {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  if (!asset.base64 || !SCREENSHOT_TYPES.has(mimeType)) return 'unsupported';
  if (Math.floor((asset.base64.length * 3) / 4) > MAX_SCREENSHOT_BYTES) return 'too-large';
  return { uri: asset.uri, dataUrl: `data:${mimeType};base64,${asset.base64}` };
}

const FEEDBACK_TYPES: Array<{
  type: FeedbackType;
  label: string;
  mailSubject: string;
  icon: typeof Bug;
}> = [
  { type: 'bug', label: 'Bug', mailSubject: 'Bug Report', icon: Bug },
  { type: 'feature', label: 'Feature request', mailSubject: 'Feature Request', icon: Lightbulb },
  {
    type: 'general',
    label: 'General feedback',
    mailSubject: 'General Feedback',
    icon: MessageCircle,
  },
];

const SETTINGS_RETURN_PATH = '/(app)/settings' as const;
const ABOUT_RETURN_PATH = '/(app)/about' as const;

export function feedbackMailtoUrl(type: FeedbackType, message: string): string {
  const subject = encodeURIComponent(
    FEEDBACK_TYPES.find((entry) => entry.type === type)?.mailSubject ?? 'Feedback',
  );
  const body = encodeURIComponent(message);
  return `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
}

const CHAT_RETURN_PATH = /^\/\(app\)\/chat\/[A-Za-z0-9-]+$/;

function resolveReturnTo(value: unknown): string {
  if (value === ABOUT_RETURN_PATH) return ABOUT_RETURN_PATH;
  if (typeof value === 'string' && CHAT_RETURN_PATH.test(value)) return value;
  return SETTINGS_RETURN_PATH;
}

export default function FeedbackScreen() {
  const { colors, statusBarStyle } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{
    returnTo?: string | string[];
    appeal?: string;
    conversationId?: string;
    messageId?: string;
    finishReason?: string;
  }>();
  const returnTo = resolveReturnTo(
    Array.isArray(params.returnTo) ? params.returnTo[0] : params.returnTo,
  );
  const appeal = useMemo(
    () =>
      params.appeal === 'safety_refusal' && typeof params.messageId === 'string'
        ? {
            kind: 'safety_refusal' as const,
            messageId: params.messageId,
            ...(typeof params.conversationId === 'string'
              ? { conversationId: params.conversationId }
              : {}),
            ...(typeof params.finishReason === 'string'
              ? { finishReason: params.finishReason }
              : {}),
          }
        : null,
    [params.appeal, params.conversationId, params.finishReason, params.messageId],
  );
  const [type, setType] = useState<FeedbackType>('general');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [screenshot, setScreenshot] = useState<FeedbackScreenshot | null>(null);
  const [includeConversation, setIncludeConversation] = useState(false);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const alertNoMailApp = useNoMailAppAlert();
  const sendsByEmail = appMode !== 'cloud';
  const conversationId =
    !appeal && !sendsByEmail && typeof params.conversationId === 'string'
      ? params.conversationId
      : null;
  useFocusEffect(
    useCallback(
      () => () => {
        setType('general');
        setMessage('');
        setScreenshot((current) => {
          void discardPickerCopy(current?.uri);
          return null;
        });
        setIncludeConversation(false);
      },
      [],
    ),
  );
  const canSubmit = !sending && Boolean(message.trim());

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
      Alert.alert('Picture too large', 'Choose a picture under 4 MB.');
      return;
    }
    if (picked === 'unsupported') {
      Alert.alert('Picture not supported', 'Choose a PNG, JPEG or WebP picture.');
      return;
    }
    setScreenshot((current) => {
      if (current) void discardPickerCopy(current.uri);
      return picked;
    });
  }, []);

  const handleSubmit = useCallback(async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      Alert.alert('Empty feedback', 'Please describe your feedback before submitting.');
      return;
    }

    if (sendsByEmail) {
      try {
        await Linking.openURL(feedbackMailtoUrl(type, trimmed));
      } catch {
        alertNoMailApp();
      }
      return;
    }

    setSending(true);
    try {
      await api.post('/api/mobile/feedback', {
        type,
        message: trimmed,
        client: feedbackClientContext(appMode),
        ...(appeal ? { context: appeal } : {}),
        ...(screenshot ? { screenshot: { data_url: screenshot.dataUrl } } : {}),
        ...(conversationId && includeConversation
          ? { conversation: { id: conversationId, include: true } }
          : {}),
      });
      setType('general');
      setMessage('');
      void discardPickerCopy(screenshot?.uri);
      setScreenshot(null);
      setIncludeConversation(false);
      Alert.alert('Thank you', 'Your feedback has been submitted.', [
        {
          text: 'OK',
          onPress: () =>
            (appeal || CHAT_RETURN_PATH.test(returnTo)) && router.canGoBack()
              ? router.back()
              : router.replace(returnTo as Parameters<typeof router.replace>[0]),
        },
      ]);
    } catch {
      Alert.alert('Feedback not sent', 'Check your connection and try again.');
    } finally {
      setSending(false);
    }
  }, [
    alertNoMailApp,
    appeal,
    appMode,
    conversationId,
    includeConversation,
    message,
    returnTo,
    router,
    screenshot,
    sendsByEmail,
    type,
  ]);

  const handleBack = useGoBack(returnTo);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surfaceBase }}>
      <StatusBar style={statusBarStyle} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScreenHeader
          title={appeal ? 'Report an incorrect refusal' : FEEDBACK_SCREEN_TITLE}
          onBack={handleBack}
        />

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            ...contentColumn('reading'),
            flexGrow: 1,
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 24,
            gap: 18,
          }}
        >
          {appeal ? null : (
            <View style={{ gap: 8 }}>
              <Text
                style={{
                  color: colors.textMuted,
                  fontSize: typeScale.caption,
                  fontWeight: '700',
                  letterSpacing: 0,
                }}
              >
                Type
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {FEEDBACK_TYPES.map((ft) => {
                  const Icon = ft.icon;
                  const selected = type === ft.type;
                  return (
                    <Pressable
                      key={ft.type}
                      onPress={() => setType(ft.type)}
                      style={{
                        flex: 1,
                        minHeight: 70,
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        paddingHorizontal: 6,
                        paddingVertical: 10,
                        borderRadius: 14,
                        backgroundColor: selected ? `${colors.teal}20` : colors.surfaceElevated,
                        borderWidth: 1,
                        borderColor: selected ? `${colors.teal}40` : colors.border,
                      }}
                      accessibilityLabel={ft.label}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Icon size={18} color={selected ? colors.teal : colors.textMuted} />
                      <Text
                        numberOfLines={2}
                        style={{
                          color: selected ? colors.teal : colors.textSecondary,
                          fontSize: typeScale.caption,
                          lineHeight: 15,
                          fontWeight: '600',
                          textAlign: 'center',
                        }}
                      >
                        {ft.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <View style={{ gap: 8 }}>
            <Text
              style={{
                color: colors.textMuted,
                fontSize: typeScale.caption,
                fontWeight: '700',
                letterSpacing: 0,
              }}
            >
              {appeal
                ? 'What should the answer have been?'
                : type === 'bug'
                  ? 'Describe the issue'
                  : 'Your feedback'}
            </Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder={
                type === 'bug'
                  ? 'What happened? What did you expect to happen?'
                  : type === 'feature'
                    ? 'Describe the feature you would like...'
                    : 'Tell us what you think...'
              }
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              maxLength={2000}
              style={{
                minHeight: 260,
                backgroundColor: colors.surfaceElevated,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                color: colors.textPrimary,
                fontSize: typeScale.body,
                lineHeight: 22,
              }}
              accessibilityLabel={type === 'bug' ? 'Bug description' : 'Feedback message'}
            />
            <Text
              style={{ color: colors.textMuted, fontSize: typeScale.caption, textAlign: 'right' }}
            >
              {message.length}/2000
            </Text>
          </View>

          {sendsByEmail || appeal ? null : (
            <View style={{ gap: 10 }}>
              {screenshot ? (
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
                      setScreenshot(null);
                    }}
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
              ) : (
                <Pressable
                  onPress={() => void pickScreenshot()}
                  disabled={sending}
                  accessibilityRole="button"
                  accessibilityLabel="Add a screenshot or photo"
                  style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                >
                  <ImagePlus size={18} color={colors.textSecondary} />
                  <Text style={{ color: colors.textPrimary, fontSize: typeScale.subhead }}>
                    Add a screenshot or photo
                  </Text>
                </Pressable>
              )}
              {conversationId ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text style={{ flex: 1, color: colors.textPrimary, fontSize: typeScale.subhead }}>
                    Send this conversation’s ID, not its messages
                  </Text>
                  <Switch
                    value={includeConversation}
                    onValueChange={setIncludeConversation}
                    disabled={sending}
                    accessibilityLabel="Send this conversation’s ID, not its messages"
                  />
                </View>
              ) : null}
            </View>
          )}

          <Pressable
            onPress={handleSubmit}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel={
              sending ? 'Sending feedback' : sendsByEmail ? 'Email feedback' : 'Send feedback'
            }
            accessibilityHint={sendsByEmail ? 'Opens your email app' : undefined}
            accessibilityState={{ disabled: !canSubmit }}
            style={{ width: '100%' }}
          >
            {({ pressed }) => (
              <View
                style={{
                  width: '100%',
                  minHeight: 52,
                  paddingHorizontal: 16,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: canSubmit
                    ? pressed
                      ? colors.textPrimary
                      : colors.teal
                    : colors.neutralSurface,
                  borderWidth: canSubmit ? 0 : 1,
                  borderColor: colors.border,
                }}
              >
                <Text
                  style={{
                    color: canSubmit ? colors.accentText : colors.textMuted,
                    fontSize: typeScale.subhead,
                    fontWeight: '600',
                  }}
                >
                  {sending ? 'Sending...' : sendsByEmail ? 'Email feedback' : 'Send feedback'}
                </Text>
              </View>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
