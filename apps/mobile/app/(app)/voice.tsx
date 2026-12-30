import { useState, useCallback, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  View,
  useWindowDimensions,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import { ArrowUp, X, MicOff, Mic, Hand, Flag } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/Text';
import { VoiceOrb } from '@/src/features/voice/components/VoiceOrb';
import { VoiceStateGlow } from '@/src/features/voice/components/VoiceStateGlow';
import { useChatExecutionStore, useChatStore } from '@/stores/chatStore';
import { planLimitMessage } from '@/services/userMessage';
import { useModelStore } from '@/src/features/model-picker/store';
import { useModelInstallStore } from '@/src/features/model-picker/installStore';
import { DEFAULT_LOCAL_MODEL_ID } from '@/src/features/model-picker/service';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useTierStore } from '@/src/features/billing/store';
import { resolveNewConversationModel } from '@/src/features/chat/utils/newConversationModel';
import { useSettingsStore } from '@/stores/settingsStore';
import { useVoiceOutputOwner } from '@/src/features/voice/hooks/useVoiceOutputOwner';
import {
  VoiceCaptureError,
  onDeviceRecognizerGuaranteed,
  transcribeAudioFile,
} from '@/src/features/voice/services/voiceInput';
import { showVoiceCaptureFailureAlert } from '@/src/features/voice/components/voicePermissionAlert';
import { activeSpeechLanguage, speechSettings } from '@/src/features/voice/services/speechSettings';
import { colors, motion, useThemeColors, zIndex } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { CapabilityUnavailable, useCapabilityDenialReason } from '@/src/lib/Capabilities';
import { getDisplayName } from '@/src/features/model-picker/service';
import {
  createMessageIdSet,
  findNewAssistantResponse,
} from '@/src/features/voice/utils/assistantResponse';
import {
  useVoiceConversation,
  voiceCaptureErrorMessage,
  type VoiceConversationPhase as Phase,
} from '@/src/features/voice/hooks/useVoiceConversation';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { FULL_SCREEN_TOUCH_TARGET } from '@/src/features/chat/chrome/fullScreenChrome';
import { ReportSheet } from '@/src/features/chat/components/ReportFlagButton';
import { contentColumn, contentColumnInset } from '@/src/shared/layout/contentColumn';
import { stagedIntentFileUri } from '@/src/features/share-preview/sharedAttachments';

const VOICE_GLOW_HEIGHT = 320;
const COMPOSER_SIDE_MARGIN = 20;

const REPORT_THIS_RESPONSE = 'Report this response';
const NEW_CHAT_ROUTE = '/(app)/(tabs)/chat';
const FILE_NOT_SENT = 'The recording was transcribed, but could not be sent.';

interface FileSendFailure {
  reason: string;
  /** False once the message stands in the chat: sending it again would put it there twice. */
  canResend: boolean;
}

function refusalOfChat(conversationId: string | null): string | null {
  const { error, paywallError, errorConversationId } = useChatExecutionStore.getState();
  if (!conversationId || errorConversationId !== conversationId) return null;
  return error ?? (paywallError?.reason.trim() || null);
}

const PHASE_LABEL: Record<Phase, string> = {
  idle: 'Tap to speak',
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking...',
};

const PHASE_SUBLABEL: Record<Phase, string> = {
  idle: 'Speech stays on this device',
  listening: 'Speak naturally',
  thinking: '',
  speaking: 'AI is responding',
};

const MUTED_LABEL = 'Microphone is muted';
const MUTED_SUBLABEL = 'Unmute to talk';

function phaseLabel(phase: Phase, pttMode: boolean, muted = false): string {
  if (muted && phase === 'idle') return MUTED_LABEL;
  if (pttMode && phase === 'idle') return 'Hold to talk';
  return PHASE_LABEL[phase];
}

// Speech in and out is on-device; the reply comes from whichever model is
// selected, so the label follows that model rather than claiming either one.
function phaseSublabel(phase: Phase, pttMode: boolean, cloudModel: boolean, muted = false): string {
  if (muted && phase === 'idle') return MUTED_SUBLABEL;
  if (pttMode && phase === 'listening') return 'Release to send';
  if (phase === 'thinking') return cloudModel ? 'Sending to AGI Cloud' : 'Answering on this device';
  return PHASE_SUBLABEL[phase];
}

const PHASE_LABEL_COLOR = colors.terraCotta;

function DarkGradientBg() {
  const { width, height } = useWindowDimensions();
  return (
    <Svg
      width={width}
      height={height}
      style={{ position: 'absolute', top: 0, left: 0 }}
      pointerEvents="none"
    >
      <Defs>
        <RadialGradient id="voiceBg" cx="50%" cy="42%" r="55%" fx="50%" fy="42%">
          <Stop offset="0%" stopColor={colors.voiceCompanionBgStart} stopOpacity="1" />
          <Stop offset="45%" stopColor={colors.voiceCompanionBgMid} stopOpacity="1" />
          <Stop offset="100%" stopColor={colors.voiceCompanionBgEnd} stopOpacity="1" />
        </RadialGradient>
      </Defs>
      <Rect width={width} height={height} fill="url(#voiceBg)" />
    </Svg>
  );
}

function CompanionOrb({
  phase,
  audioLevel,
  label,
  hint,
  onPress,
  onPressIn,
  onPressOut,
}: {
  phase: Phase;
  audioLevel: number;
  label: string;
  hint: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
}) {
  return (
    <PressableBox
      testID="voice-companion-orb"
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityHint={hint}
    >
      <View style={styles.orbWrapper}>
        <VoiceOrb phase={phase} audioLevel={audioLevel} size={120} glow />
      </View>
    </PressableBox>
  );
}

export default function VoiceScreen() {
  return onDeviceRecognizerGuaranteed() ? (
    <VoiceCompanion />
  ) : (
    <LeaveVoiceWithoutOnDeviceRecognizer />
  );
}

function LeaveVoiceWithoutOnDeviceRecognizer() {
  const router = useRouter();
  const sentToChatRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!sentToChatRef.current) {
        sentToChatRef.current = true;
        router.replace(NEW_CHAT_ROUTE as Parameters<typeof router.replace>[0]);
        return;
      }
      // The drawer keeps this route in its Back history, so a later focus is a Back press that must pass through.
      if (router.canGoBack()) router.back();
      else BackHandler.exitApp();
    }, [router]),
  );
  return null;
}

function VoiceCompanion() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ returnTo?: string; audioUri?: string }>();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const composerSideMargin = Math.max(
    COMPOSER_SIDE_MARGIN,
    contentColumnInset('reading', windowWidth),
  );
  const themeColors = useThemeColors();
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const voiceDenial = useCapabilityDenialReason('canUseVoice');
  const voiceAllowed = voiceDenial === null;
  const voiceInputEnabled = useSettingsStore((s) => s.voiceEnabled) && voiceAllowed;
  const pttMode = useSettingsStore((s) => s.voicePushToTalk);
  const setVoicePushToTalk = useSettingsStore((s) => s.setVoicePushToTalk);
  const selectedModel = useModelStore((s) => s.selectedModel);
  useEffect(() => {
    useModelStore.getState().endConversationModel();
  }, []);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const speechOwner = useVoiceOutputOwner(appMode, 'voice');
  const subscriptionTier = useTierStore((s) => s.tier);
  const installedModelIds = useModelInstallStore((s) => s.installedModelIds);
  const readySystemModelIds = useModelInstallStore((s) => s.readySystemModelIds);
  const defaultLocalModelDownloading = useModelInstallStore(
    (s) => s.jobs[DEFAULT_LOCAL_MODEL_ID]?.status === 'downloading',
  );
  const modelForSend = resolveNewConversationModel({
    selectedModel,
    mode: appMode,
    subscriptionTier,
    installedModelIds,
    readySystemModelIds,
    defaultLocalModelDownloading,
  });
  const createConversation = useChatStore((s) => s.createConversation);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const sessionMessages = useChatStore((s) => (conversationId ? s.messages[conversationId] : null));
  const visibleSessionMessages = sessionMessages?.filter(
    (message) =>
      (message.role === 'user' || message.role === 'assistant') && message.content.trim(),
  );
  const [reportingMessageId, setReportingMessageId] = useState<string | null>(null);
  const reportedMessage = reportingMessageId
    ? visibleSessionMessages?.find((message) => message.id === reportingMessageId)
    : undefined;

  const [lastResponseMs, setLastResponseMs] = useState<number | undefined>(undefined);
  const [fileTranscription, setFileTranscription] = useState<string | null>(null);
  const [fileSendError, setFileSendError] = useState<FileSendFailure | null>(null);
  const [retryingFileSend, setRetryingFileSend] = useState(false);
  const [typedDraft, setTypedDraft] = useState('');
  const [sendingTyped, setSendingTyped] = useState(false);
  const [typedError, setTypedError] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

  const conversationPromiseRef = useRef<Promise<string> | null>(null);
  const transcribedUriRef = useRef<string | null>(null);
  const importAbortRef = useRef<AbortController | null>(null);
  const importClosedRef = useRef(false);

  const abortImport = useCallback(() => {
    importAbortRef.current?.abort();
    importAbortRef.current = null;
  }, []);

  const getConversationId = useCallback(() => {
    if (!conversationPromiseRef.current) {
      conversationPromiseRef.current = createConversation('Voice session')
        .then((id) => {
          setConversationId(id);
          return id;
        })
        .catch((error: unknown) => {
          conversationPromiseRef.current = null;
          const planLimit = planLimitMessage(error);
          throw planLimit ? new Error(planLimit, { cause: error }) : error;
        });
    }
    return conversationPromiseRef.current;
  }, [createConversation]);

  const sendVoiceMessage = useCallback(
    async (text: string, signal?: AbortSignal) => {
      if (!modelForSend) throw new Error('No model is available for this voice session.');
      if (signal?.aborted) throw new VoiceCaptureError('aborted', 'Voice session closed');
      const convId = await getConversationId();
      if (signal?.aborted) throw new VoiceCaptureError('aborted', 'Voice session closed');
      const previousMessageIds = createMessageIdSet(useChatStore.getState().messages[convId] ?? []);
      const accepted = await sendMessage(convId, text, modelForSend);
      if (!accepted) {
        throw new Error(useChatStore.getState().error ?? 'Message was not sent. Please try again.');
      }
      return findNewAssistantResponse(
        useChatStore.getState().messages[convId] ?? [],
        previousMessageIds,
      );
    },
    [getConversationId, modelForSend, sendMessage],
  );
  const refusalOfSession = useCallback(
    async () => refusalOfChat((await conversationPromiseRef.current?.catch(() => null)) ?? null),
    [],
  );
  const sendRecording = useCallback(
    async (text: string, signal?: AbortSignal): Promise<FileSendFailure | null> => {
      try {
        if (await sendVoiceMessage(text, signal)) return null;
        const reason = await refusalOfSession();
        return reason ? { reason, canResend: false } : null;
      } catch (error) {
        return {
          reason: planLimitMessage(error) ?? (await refusalOfSession()) ?? FILE_NOT_SENT,
          canResend: true,
        };
      }
    },
    [refusalOfSession, sendVoiceMessage],
  );
  const latestSendRecording = useRef(sendRecording);
  useEffect(() => {
    latestSendRecording.current = sendRecording;
  }, [sendRecording]);

  const showCaptureNotice = useCallback((message: string) => {
    setCaptureNotice(message);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  }, []);

  const {
    phase,
    muted,
    audioLevel,
    transcriptPreview,
    submitText,
    handleOrbPress,
    handleOrbPressIn,
    handleOrbPressOut,
    toggleMute,
    endConversation,
  } = useVoiceConversation({
    enabled: voiceAllowed,
    pttMode,
    hapticsEnabled,
    sendMessage: sendVoiceMessage,
    whyUnanswered: refusalOfSession,
    speechOwner,
    speechOptions: speechSettings(),
    onCaptureError: (err) => showVoiceCaptureFailureAlert(err, showCaptureNotice),
    onSttComplete: (ms) => setLastResponseMs(ms),
  });
  useEffect(() => {
    if (phase !== 'idle' || transcriptPreview || muted) setCaptureNotice(null);
  }, [phase, transcriptPreview, muted]);
  const currentPreview = transcriptPreview || fileTranscription;
  const showCurrentPreview =
    currentPreview &&
    !visibleSessionMessages?.some(
      (message) => message.role === 'user' && message.content.trim() === currentPreview.trim(),
    );

  // "Transcribe with AGI" hands over a recording; transcribe that file and send
  // it as the first turn instead of opening a microphone the user did not ask for.
  useEffect(() => {
    const audioUri = stagedIntentFileUri(params.audioUri);
    if (
      !voiceAllowed ||
      !audioUri ||
      importClosedRef.current ||
      transcribedUriRef.current === audioUri
    ) {
      return;
    }
    transcribedUriRef.current = audioUri;
    const controller = new AbortController();
    importAbortRef.current = controller;
    const { signal } = controller;
    setFileSendError(null);
    setFileTranscription('Transcribing the recording…');
    transcribeAudioFile(audioUri, { lang: activeSpeechLanguage(), signal })
      .then(async ({ text }) => {
        if (signal.aborted) return;
        const trimmed = text.trim();
        if (!trimmed) {
          setFileTranscription('No speech was found in that recording.');
          return;
        }
        setFileTranscription(trimmed);
        const failure = await latestSendRecording.current(trimmed, signal);
        if (!signal.aborted) setFileSendError(failure);
      })
      .catch((err: unknown) => {
        if (!signal.aborted) setFileTranscription(voiceCaptureErrorMessage(err));
      });
  }, [params.audioUri, voiceAllowed]);

  useEffect(() => {
    if (!voiceAllowed) abortImport();
  }, [voiceAllowed, abortImport]);

  useEffect(
    () => () => {
      abortImport();
      transcribedUriRef.current = null;
    },
    [abortImport],
  );

  const handleRetryFileSend = useCallback(async () => {
    if (!fileTranscription || retryingFileSend) return;
    if (importClosedRef.current) return;
    setRetryingFileSend(true);
    setFileSendError(await sendRecording(fileTranscription, importAbortRef.current?.signal));
    setRetryingFileSend(false);
  }, [fileTranscription, retryingFileSend, sendRecording]);

  const handlePttToggle = useCallback(() => {
    if (hapticsEnabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setVoicePushToTalk(!pttMode);
  }, [hapticsEnabled, pttMode, setVoicePushToTalk]);

  const handleSendTyped = useCallback(async () => {
    const text = typedDraft.trim();
    if (!text || sendingTyped) return;
    setSendingTyped(true);
    setTypedError(null);
    setTypedDraft('');
    try {
      if (!(await submitText(text))) {
        setTypedDraft(text);
        setTypedError('Message was not sent. Try again.');
      }
    } catch {
      setTypedDraft(text);
      setTypedError('Message was not sent. Try again.');
    } finally {
      setSendingTyped(false);
    }
  }, [sendingTyped, submitText, typedDraft]);

  const handleClose = useCallback(() => {
    if (hapticsEnabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    importClosedRef.current = true;
    if (importAbortRef.current) {
      abortImport();
      setFileTranscription(null);
      setFileSendError(null);
    }
    void endConversation();
    if (params.returnTo === '/(app)/settings/voice') {
      router.replace('/(app)/settings/voice' as Parameters<typeof router.replace>[0]);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace(NEW_CHAT_ROUTE as Parameters<typeof router.replace>[0]);
  }, [hapticsEnabled, abortImport, endConversation, params.returnTo, router]);

  const handleCloseRef = useRef(handleClose);
  useEffect(() => {
    handleCloseRef.current = handleClose;
  });
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        handleCloseRef.current();
        return true;
      });
      return () => subscription.remove();
    }, []),
  );

  const isCloudModel = appMode === 'cloud';
  const localModelReady =
    modelForSend !== undefined &&
    (installedModelIds.includes(modelForSend) || readySystemModelIds.includes(modelForSend));
  const modelLabel = modelForSend ? getDisplayName(modelForSend) : 'Unavailable';
  const processingBadge = isCloudModel
    ? 'Replies from AGI Cloud'
    : localModelReady
      ? 'On this device'
      : 'No model installed';

  if (!voiceAllowed) {
    return (
      <SafeAreaView
        style={[styles.root, { backgroundColor: themeColors.background }]}
        edges={['top', 'bottom']}
      >
        <CapabilityUnavailable label="Voice mode" reason={voiceDenial} onDismiss={handleClose} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      {isFocused ? <StatusBar style="light" /> : null}
      <DarkGradientBg />
      <VoiceStateGlow phase={muted ? 'idle' : phase} height={VOICE_GLOW_HEIGHT} />

      <PressableBox
        onPress={handleClose}
        style={[styles.closeBtn, { top: insets.top + 10 }]}
        accessibilityLabel="Close voice companion"
        accessibilityRole="button"
      >
        <X size={20} color={colors.textSecondary} />
      </PressableBox>

      <KeyboardAvoidingView
        style={styles.keyboardContent}
        behavior={keyboardAvoidingBehavior('screen')}
      >
        <View style={styles.content}>
          <Text
            accessibilityLiveRegion={captureNotice ? 'polite' : undefined}
            style={styles.sublabel}
          >
            {captureNotice ?? phaseSublabel(phase, pttMode, isCloudModel, muted)}
          </Text>

          {!isTyping ? (
            <CompanionOrb
              phase={phase}
              audioLevel={audioLevel}
              label={voiceInputEnabled ? phaseLabel(phase, pttMode, muted) : 'Voice Input is off'}
              hint={
                voiceInputEnabled
                  ? muted
                    ? 'Unmute the microphone to talk'
                    : pttMode
                      ? 'Hold to talk, release to send'
                      : 'Tap to start or stop listening'
                  : 'Turn Voice Input on in Settings, Voice'
              }
              onPress={!voiceInputEnabled || pttMode ? undefined : handleOrbPress}
              onPressIn={voiceInputEnabled && pttMode ? handleOrbPressIn : undefined}
              onPressOut={voiceInputEnabled && pttMode ? handleOrbPressOut : undefined}
            />
          ) : null}

          <Text
            accessibilityLiveRegion="polite"
            style={[styles.phaseLabel, { color: PHASE_LABEL_COLOR }]}
          >
            {voiceInputEnabled ? phaseLabel(phase, pttMode, muted) : 'Voice Input is off'}
          </Text>

          {!voiceInputEnabled ? (
            <Text testID="voice-input-disabled-notice" style={styles.sublabel}>
              Turn Voice Input on in Settings, Voice to speak to AGI.
            </Text>
          ) : null}

          <Animated.View entering={FadeIn.duration(motion.moved)} style={styles.modelBadge}>
            <Text style={styles.modelLabel}>
              {isCloudModel || localModelReady ? `${modelLabel} · ` : null}
              <Text testID="voice-processing-badge" style={styles.modelLabel}>
                {processingBadge}
              </Text>
            </Text>
          </Animated.View>

          {lastResponseMs !== undefined && (
            <Animated.View entering={FadeIn.duration(motion.moved)}>
              <Text testID="voice-stt-latency" style={styles.latencyLabel}>
                {`Transcribed in ${lastResponseMs} ms`}
              </Text>
            </Animated.View>
          )}

          {visibleSessionMessages?.length || showCurrentPreview ? (
            <Animated.View
              testID="voice-transcript-column"
              entering={FadeIn.duration(motion.quick)}
              style={styles.transcriptBox}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                testID="voice-session-transcript"
                style={styles.transcriptScroll}
                contentContainerStyle={styles.transcriptContent}
                showsVerticalScrollIndicator
              >
                {visibleSessionMessages?.map((message) => (
                  <View key={message.id} style={styles.transcriptTurn}>
                    <View style={styles.transcriptSpeakerRow}>
                      <Text style={styles.transcriptSpeaker}>
                        {message.role === 'user' ? 'You' : 'AGI'}
                      </Text>
                      {message.role === 'assistant' ? (
                        <PressableBox
                          testID={`voice-report-${message.id}`}
                          onPress={() => setReportingMessageId(message.id)}
                          accessibilityRole="button"
                          accessibilityLabel={REPORT_THIS_RESPONSE}
                          style={styles.reportBtn}
                        >
                          <Flag size={14} color={colors.textMuted} />
                        </PressableBox>
                      ) : null}
                    </View>
                    <Text selectable style={styles.transcriptText}>
                      {message.content}
                    </Text>
                  </View>
                ))}
                {showCurrentPreview ? (
                  <Text selectable testID="voice-transcript-preview" style={styles.transcriptText}>
                    {currentPreview}
                  </Text>
                ) : null}
              </ScrollView>
              {fileSendError ? (
                <>
                  <Text style={styles.fileSendError}>{fileSendError.reason}</Text>
                  {fileSendError.canResend ? (
                    <PressableBox
                      onPress={() => void handleRetryFileSend()}
                      disabled={retryingFileSend}
                      accessibilityRole="button"
                      accessibilityLabel="Retry sending transcription"
                      style={styles.retryFileSend}
                    >
                      <Text style={styles.retryFileSendText}>
                        {retryingFileSend ? 'Sending…' : 'Retry sending'}
                      </Text>
                    </PressableBox>
                  ) : null}
                </>
              ) : null}
            </Animated.View>
          ) : null}
        </View>

        <View
          testID="voice-composer"
          style={[styles.composer, { marginHorizontal: composerSideMargin }]}
        >
          <TextInput
            value={typedDraft}
            onChangeText={(text) => {
              setTypedDraft(text);
              setTypedError(null);
            }}
            onFocus={() => setIsTyping(true)}
            onBlur={() => setIsTyping(false)}
            onSubmitEditing={() => void handleSendTyped()}
            placeholder="Type a message"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Type a message"
            autoCorrect
            multiline={false}
            returnKeyType="send"
            editable={!sendingTyped}
            style={styles.composerInput}
          />
          <PressableBox
            onPress={() => void handleSendTyped()}
            disabled={!typedDraft.trim() || sendingTyped}
            accessibilityRole="button"
            accessibilityLabel="Send typed message"
            accessibilityState={{ disabled: !typedDraft.trim() || sendingTyped }}
            style={[styles.sendButton, (!typedDraft.trim() || sendingTyped) && styles.sendDisabled]}
          >
            <ArrowUp size={20} color={colors.voiceCompanionBgEnd} />
          </PressableBox>
        </View>
        {typedError ? (
          <Text accessibilityLiveRegion="polite" style={styles.typedError}>
            {typedError}
          </Text>
        ) : null}

        {!isTyping ? (
          <View
            testID="voice-controls"
            style={[styles.controls, { paddingBottom: insets.bottom + 20 }]}
          >
            <PressableBox
              onPress={toggleMute}
              style={[
                styles.controlBtn,
                { backgroundColor: muted ? colors.dangerSurface : colors.voiceControlSurface },
              ]}
              accessibilityLabel={muted ? 'Unmute' : 'Mute microphone'}
              accessibilityRole="button"
            >
              {muted ? (
                <MicOff size={22} color={colors.agentError} />
              ) : (
                <Mic size={22} color={colors.textSecondary} />
              )}
            </PressableBox>

            <PressableBox
              testID="voice-companion-ptt-toggle"
              onPress={handlePttToggle}
              style={[
                styles.controlBtn,
                { backgroundColor: pttMode ? colors.purpleSurface : colors.voiceControlSurface },
              ]}
              accessibilityLabel={
                pttMode ? 'Switch to hands-free mode' : 'Switch to push-to-talk mode'
              }
              accessibilityRole="button"
              accessibilityState={{ selected: pttMode }}
            >
              <Hand size={22} color={pttMode ? colors.agentThinking : colors.textSecondary} />
            </PressableBox>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {reportedMessage ? (
        <ReportSheet
          visible
          onClose={() => setReportingMessageId(null)}
          title={REPORT_THIS_RESPONSE}
          target={{
            messageId: reportedMessage.id,
            conversationId: conversationId ?? reportedMessage.id,
            contentExcerpt: reportedMessage.content,
            subject: { kind: 'voice-turn', id: reportedMessage.id },
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.voiceCompanionBgEnd,
  },
  keyboardContent: {
    flex: 1,
  },
  closeBtn: {
    position: 'absolute',
    right: 16,
    zIndex: zIndex.control,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.voiceControlSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 24,
  },
  sublabel: {
    color: colors.textMuted,
    fontSize: typeScale.footnote,
  },
  orbWrapper: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phaseLabel: {
    fontSize: typeScale.title3,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  modelBadge: {
    alignItems: 'center',
    gap: 2,
  },
  modelLabel: {
    color: colors.textMuted,
    fontSize: typeScale.footnote,
    textAlign: 'center',
  },
  latencyLabel: {
    color: colors.textMuted,
    fontSize: typeScale.caption,
  },
  transcriptBox: {
    marginTop: 4,
    borderRadius: 14,
    backgroundColor: colors.voiceTranscriptSurface,
    borderWidth: 1,
    borderColor: colors.voiceAccentBorder,
    ...contentColumn('reading'),
  },
  transcriptScroll: {
    flexGrow: 0,
    maxHeight: 220,
  },
  transcriptContent: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 12,
  },
  transcriptTurn: {
    gap: 3,
  },
  transcriptSpeakerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reportBtn: {
    width: FULL_SCREEN_TOUCH_TARGET,
    height: FULL_SCREEN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcriptSpeaker: {
    color: colors.terraCotta,
    fontSize: typeScale.caption,
    fontWeight: '700',
  },
  transcriptText: {
    color: colors.textSecondary,
    fontSize: typeScale.footnote,
    lineHeight: 20,
  },
  fileSendError: {
    color: colors.agentError,
    fontSize: typeScale.caption,
    textAlign: 'center',
    marginTop: 8,
  },
  retryFileSend: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 4,
  },
  retryFileSendText: {
    color: colors.textPrimary,
    fontSize: typeScale.footnote,
    fontWeight: '600',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingTop: 8,
  },
  composer: {
    minHeight: 52,
    marginHorizontal: COMPOSER_SIDE_MARGIN,
    marginBottom: 12,
    paddingLeft: 16,
    paddingRight: 6,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.voiceAccentBorder,
    backgroundColor: colors.voiceControlSurface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    color: colors.textPrimary,
    fontSize: typeScale.callout,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.textPrimary,
  },
  sendDisabled: {
    opacity: 0.4,
  },
  typedError: {
    color: colors.agentError,
    fontSize: typeScale.footnote,
    marginHorizontal: 28,
    marginBottom: 8,
  },
  controlBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.voiceControlSurface,
  },
});
