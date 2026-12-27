import { useState, useCallback, useEffect, useRef } from 'react';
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
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { FEEDBACK_REPORT_MESSAGE_MAX } from '@agiworkforce/cloud-contracts';
import { createDraftIdentity } from '@agiworkforce/utils/draft-identity';
import { uuidv7 } from '@agiworkforce/utils/uuidv7';
import { discardPickerCopy } from '@/src/features/media/pickerCache';
import { Text } from '@/components/ui/Text';
import { ACCOUNT_UNCONFIRMED_MESSAGE } from '@/services/apiErrors';
import { resumeFeedbackQueue, submitFeedbackReport } from '@/services/feedbackQueue';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { ScreenHeader } from '@/src/shared/components/cloud-screen';
import { useGoBack } from '@/src/shared/hooks/useGoBack';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useNoMailAppAlert } from '@/src/features/support/useNoMailAppAlert';
import { FEEDBACK_SCREEN_TITLE } from './presentation';
import { isChatPath } from './returnPath';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import {
  AttachedFacts,
  ChoiceRow,
  ScreenshotField,
  type FeedbackScreenshot,
} from './FeedbackAttachments';
import { FeedbackTypePicker } from './FeedbackTypePicker';
import { KeptFeedback } from './KeptFeedback';
import { deliveryNotice } from './deliveryNotice';
import { useFeedbackDraft } from './draft';
import { feedbackMailtoUrl, queuedFeedback } from './report';

export interface RefusedAnswer {
  messageId: string;
  conversationId?: string;
  finishReason?: string;
}

interface FeedbackFormProps {
  ownerId: string | null;
  returnTo: string;
  /** The refused answer the person objects to; absent for an ordinary report. */
  appeal: RefusedAnswer | null;
  /** The chat the screen was opened from. */
  openedFromConversationId: string | null;
}

/** Outlives the form: a person can go back while a report is sending, open the form and send it again. */
const identity = createDraftIdentity(() => uuidv7());

export function FeedbackForm({
  ownerId,
  returnTo,
  appeal,
  openedFromConversationId,
}: FeedbackFormProps) {
  const { colors, statusBarStyle } = useTheme();
  const { t } = useTranslation(['settings']);
  const router = useRouter();
  const [{ type, message }, changeDraft, clearDraft] = useFeedbackDraft(ownerId, appeal === null);
  const [sending, setSending] = useState(false);
  const [screenshot, setScreenshot] = useState<FeedbackScreenshot | null>(null);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [sharedConversationId, setSharedConversationId] = useState<string | null>(null);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const alertNoMailApp = useNoMailAppAlert();
  const sendsByEmail = appMode !== 'cloud';
  const conversationId = appeal || sendsByEmail ? null : openedFromConversationId;
  // The choice was made about one conversation, so it never carries over to another.
  const includeConversation = conversationId !== null && sharedConversationId === conversationId;

  useEffect(resumeFeedbackQueue, []);

  const pictureUri = useRef<string | undefined>(undefined);
  useEffect(() => {
    pictureUri.current = screenshot?.uri;
  }, [screenshot]);
  const formIsOpen = useRef(true);
  const pictureIsQueued = useRef(false);
  useEffect(() => {
    formIsOpen.current = true;
    return () => {
      formIsOpen.current = false;
      if (!pictureIsQueued.current) void discardPickerCopy(pictureUri.current);
    };
  }, []);

  const canSubmit = !sending && Boolean(message.trim());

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

    if (!ownerId) {
      Alert.alert('Feedback not sent', ACCOUNT_UNCONFIRMED_MESSAGE);
      return;
    }

    setSending(true);
    pictureIsQueued.current = Boolean(screenshot);
    try {
      const report = queuedFeedback({
        identity: identity.identify(
          ownerId,
          type,
          trimmed,
          includeDiagnostics,
          includeConversation ? conversationId : null,
          screenshot?.uri,
        ),
        ownerId,
        type,
        message: trimmed,
        includeDiagnostics,
        ...(appeal || conversationId ? { component: 'chat' } : {}),
        ...(includeConversation && conversationId ? { conversationId } : {}),
        ...(appeal ? { refusal: appeal } : {}),
        ...(screenshot ? { picture: { uri: screenshot.uri, mimeType: screenshot.mimeType } } : {}),
      });
      // The words of an ordinary report are also in the draft; an objection lives in the form alone.
      const wordsAreHere = () => formIsOpen.current || !appeal;
      const delivery = await submitFeedbackReport(report, screenshot?.dataUrl, wordsAreHere);
      const notice = deliveryNotice(delivery, t);
      if (!notice.settled) {
        pictureIsQueued.current = false;
        if (!formIsOpen.current) void discardPickerCopy(screenshot?.uri);
        Alert.alert(notice.title, notice.body);
        return;
      }
      identity.settle();
      clearDraft();
      setScreenshot(null);
      setSharedConversationId(null);
      Alert.alert(notice.title, notice.body, [
        {
          text: 'OK',
          onPress: () => {
            if (!formIsOpen.current) return;
            if ((appeal || isChatPath(returnTo)) && router.canGoBack()) router.back();
            else router.replace(returnTo as Parameters<typeof router.replace>[0]);
          },
        },
      ]);
    } finally {
      setSending(false);
    }
  }, [
    alertNoMailApp,
    appeal,
    clearDraft,
    conversationId,
    includeConversation,
    includeDiagnostics,
    message,
    ownerId,
    returnTo,
    router,
    screenshot,
    sendsByEmail,
    t,
    type,
  ]);

  const handleBack = useGoBack(returnTo);
  const submitLabel = sendsByEmail ? 'Email feedback' : 'Send feedback';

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
            <FeedbackTypePicker value={type} onChange={(next) => changeDraft({ type: next })} />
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
              onChangeText={(next) => changeDraft({ message: next })}
              editable={!sending}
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
              maxLength={FEEDBACK_REPORT_MESSAGE_MAX}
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
              {message.length}/{FEEDBACK_REPORT_MESSAGE_MAX}
            </Text>
          </View>

          {sendsByEmail ? null : (
            <View style={{ gap: 10 }}>
              {appeal ? null : (
                <ScreenshotField
                  screenshot={screenshot}
                  onChange={setScreenshot}
                  disabled={sending}
                />
              )}
              {conversationId ? (
                <ChoiceRow
                  label="Send this conversation’s ID, not its messages"
                  accessibilityLabel="Send this conversation’s ID, not its messages"
                  value={includeConversation}
                  onChange={(share) => setSharedConversationId(share ? conversationId : null)}
                  disabled={sending}
                />
              ) : null}
              <ChoiceRow
                label={t('settings:feedbackReport.diagnostics')}
                accessibilityLabel={t('settings:feedbackReport.diagnosticsLabel')}
                value={includeDiagnostics}
                onChange={setIncludeDiagnostics}
                disabled={sending}
              />
              <AttachedFacts forRefusal={appeal !== null} />
              {sending ? null : <KeptFeedback />}
            </View>
          )}

          <Pressable
            onPress={handleSubmit}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel={sending ? 'Sending feedback' : submitLabel}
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
                  {sending ? 'Sending...' : submitLabel}
                </Text>
              </View>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
