import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Modal, StyleSheet, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import BottomSheet, {
  BottomSheetBackdrop,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { Square, Volume2, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Stop, Circle } from 'react-native-svg';
import { Text } from '@/components/ui/Text';
import { useThemeColors, sheetRadius } from '@/src/ui/theme';
import { dialogPadding, typeScale } from '@/src/ui/theme/tokens';
import { contentColumnInset, contentColumnWidth } from '@/src/shared/layout/contentColumn';
import { useResponsiveLayout } from '@/src/shared/hooks/useResponsiveLayout';
import {
  FORM_SHEET_ORIENTATIONS,
  useFormSheet,
  useSheetPresentation,
} from '@/src/shared/layout/sheetPresentation';
import { LIVE_VOICES } from '@agiworkforce/types/live-voices';
import { useSettingsStore } from '@/stores/settingsStore';
import { useAuthStore } from '@/src/features/auth/store';
import {
  useHardwareBackDismiss,
  useSystemScreenSheet,
} from '@/src/shared/hooks/useHardwareBackDismiss';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { liveVoiceModeUnavailableReason } from '../services/liveVoiceAvailability';
import { VOICE_PRESETS } from '../voicePresets';
import { applyVoicePreset } from '@/src/features/voice/services/voicePresetSelection';
import {
  activeSpeechLanguage,
  deviceSpeechLocale,
} from '@/src/features/voice/services/speechSettings';
import { getVoicesForLanguage, type VoiceInfo } from '@/src/features/voice/services/tts';
import {
  loadVoiceSamples,
  playVoiceSample,
  stopVoiceSample,
} from '@/src/features/voice/services/voiceSamples';

const ORB_SIZE = 140;

interface VoiceChoice {
  id: string;
  name: string;
  description: string;
}

const LIVE_CHOICES: readonly VoiceChoice[] = LIVE_VOICES.map((voice) => ({
  id: voice.voiceURI,
  name: voice.name,
  description: voice.lang,
}));

export function voicePositionLabel(index: number, count: number): string {
  return `Voice ${index + 1} of ${count}`;
}

function VoiceSampleButton({ voiceId, voiceName }: { voiceId: string; voiceName: string }) {
  const colors = useThemeColors();
  const [file, setFile] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let active = true;
    setFile(null);
    void loadVoiceSamples().then((samples) => {
      if (active) setFile(samples[voiceId] ?? null);
    });
    return () => {
      active = false;
      stopVoiceSample();
      setPlaying(false);
    };
  }, [voiceId]);

  if (!file) return null;
  const Icon = playing ? Square : Volume2;
  return (
    <PressableBox
      onPress={() => {
        if (playing) {
          stopVoiceSample();
          setPlaying(false);
          return;
        }
        setPlaying(true);
        playVoiceSample(file, () => setPlaying(false));
      }}
      accessibilityRole="button"
      accessibilityLabel={
        playing ? `Stop the ${voiceName} sample` : `Play a sample of ${voiceName}`
      }
      style={{
        marginTop: 16,
        minHeight: 44,
        paddingHorizontal: 16,
        borderRadius: 999,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Icon size={16} color={colors.textPrimary} />
      <Text style={{ color: colors.textPrimary, fontSize: typeScale.body, fontWeight: '600' }}>
        {playing ? 'Stop sample' : 'Play sample'}
      </Text>
    </PressableBox>
  );
}

function Orb({ size = ORB_SIZE }: { size?: number }) {
  const colors = useThemeColors();
  const r = size / 2;
  return (
    <Svg width={size} height={size} accessibilityRole="image" accessibilityLabel="">
      <Defs>
        <LinearGradient id="voicePickerOrb" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0%" stopColor={colors.voiceOrbStart} stopOpacity="1" />
          <Stop offset="55%" stopColor={colors.voiceOrbMid} stopOpacity="1" />
          <Stop offset="100%" stopColor={colors.voiceOrbEnd} stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Circle cx={r} cy={r} r={r} fill="url(#voicePickerOrb)" />
    </Svg>
  );
}

export interface VoicePickerSheetProps {
  visible: boolean;
  onStart: () => void;
  onDismiss: () => void;
}

const ignoreUnmount = (): void => undefined;

export function VoicePickerSheet({ visible, onStart, onDismiss }: VoicePickerSheetProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { contentWidth } = useResponsiveLayout();
  const presentation = useSheetPresentation();
  const [pageWidth, setPageWidth] = useState(() =>
    presentation.kind === 'form' ? presentation.width : contentColumnWidth('reading', contentWidth),
  );
  const sheetRef = useRef<BottomSheet>(null);
  const sheetHandleRef = useRef<BottomSheet>(null);
  const closeSheet = useCallback(() => sheetHandleRef.current?.close(), []);
  useHardwareBackDismiss(visible, closeSheet);
  const sheet = useSystemScreenSheet({
    forwardedRef: presentation.kind === 'form' ? null : sheetHandleRef,
    sheetRef,
    closeSheet,
    onUnmount: ignoreUnmount,
  });
  const formSheet = useFormSheet({
    enabled: presentation.kind === 'form',
    ref: sheetRef,
    forwardedRef: sheetHandleRef,
    onClose: onDismiss,
  });
  const launchSystemScreen = presentation.kind === 'form' ? formSheet.closeThen : sheet.launch;
  const [opened, setOpened] = useState(visible);
  if (visible && !opened) setOpened(true);
  // The sheet mounts lazily on its first open. A snapToIndex sent in that same
  // commit can arrive before the sheet has measured itself and is dropped (seen
  // on iOS after the voice introduction closes), so the first mount opens
  // through its initial index instead.
  const [mountIndex, setMountIndex] = useState<number | null>(visible ? 0 : null);
  if (opened && mountIndex === null) setMountIndex(visible ? 0 : -1);
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const selectedPresetId = useSettingsStore((s) => s.selectedPresetId);
  const liveVoice = useSettingsStore((s) => s.liveVoice);
  const setLiveVoice = useSettingsStore((s) => s.setLiveVoice);
  const appMode = useChatAppModeStore((s) => s.appMode);
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const live =
    liveVoiceModeUnavailableReason({
      executionMode: appMode === 'cloud' ? 'cloud' : 'local',
      signedIn: isClerkSignedIn,
    }) === null;
  const choices: readonly VoiceChoice[] = live ? LIVE_CHOICES : VOICE_PRESETS;
  const selectedId = live ? liveVoice : selectedPresetId;

  const [installedVoices, setInstalledVoices] = useState<VoiceInfo[] | null>(null);
  useEffect(() => {
    if (!visible || live) return undefined;
    let cancelled = false;
    const language = activeSpeechLanguage() ?? deviceSpeechLocale().split('-')[0] ?? '';
    getVoicesForLanguage(language)
      .then((voices) => {
        if (!cancelled) setInstalledVoices(voices);
      })
      .catch(() => {
        if (!cancelled) setInstalledVoices(null);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, live]);

  const initialIndex = Math.max(
    0,
    choices.findIndex((choice) => choice.id === selectedId),
  );
  const [index, setIndex] = useState(initialIndex);
  const listRef = useRef<FlatList<VoiceChoice>>(null);

  useEffect(() => {
    if (!visible) {
      sheetHandleRef.current?.close();
      return;
    }
    setIndex(initialIndex);
    listRef.current?.scrollToOffset({ offset: initialIndex * pageWidth, animated: false });
    sheetHandleRef.current?.snapToIndex(0);
  }, [visible, initialIndex, pageWidth]);

  // A closed sheet stays mounted on the chat screen; its full-screen backdrop
  // must leave the tree with it or TalkBack and touches land on nothing.
  const [sheetShown, setSheetShown] = useState(false);
  const handleSheetChange = useCallback((nextIndex: number) => setSheetShown(nextIndex >= 0), []);
  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) =>
      visible || sheetShown ? (
        <BottomSheetBackdrop
          {...props}
          disappearsOnIndex={-1}
          appearsOnIndex={0}
          opacity={0.5}
          pressBehavior="close"
        />
      ) : null,
    [visible, sheetShown],
  );

  const handlePagerLayout = useCallback((event: LayoutChangeEvent) => {
    setPageWidth(event.nativeEvent.layout.width);
  }, []);

  const handleMomentumEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (pageWidth <= 0) return;
      const next = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
      if (next !== index) {
        setIndex(next);
        if (hapticsEnabled) {
          void Haptics.selectionAsync();
        }
      }
    },
    [pageWidth, index, hapticsEnabled],
  );

  const handleStart = useCallback(() => {
    launchSystemScreen(() => {
      const choice = choices[index];
      if (choice) {
        if (live) setLiveVoice(choice.id);
        else applyVoicePreset(choice.id, installedVoices);
      }
      if (hapticsEnabled) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
      onStart();
    });
  }, [
    launchSystemScreen,
    choices,
    index,
    live,
    setLiveVoice,
    installedVoices,
    hapticsEnabled,
    onStart,
  ]);

  const active = choices[index];

  const content = (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: dialogPadding,
          paddingTop: 8,
        }}
      >
        <View style={{ width: 36 }} />
        <Text
          style={{ color: colors.textPrimary, fontSize: typeScale.headline, fontWeight: '600' }}
          accessibilityRole="header"
        >
          Choose your voice
        </Text>
        <PressableBox
          onPress={closeSheet}
          accessibilityRole="button"
          accessibilityLabel="Close voice picker"
          hitSlop={12}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceHover,
          }}
        >
          <X size={20} color={colors.textSecondary} />
        </PressableBox>
      </View>

      <View testID="voice-picker-pager" style={{ paddingTop: 24 }} onLayout={handlePagerLayout}>
        {pageWidth > 0 ? (
          <FlatList
            ref={listRef}
            data={choices}
            keyExtractor={(choice) => choice.id}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={initialIndex}
            getItemLayout={(_, i) => ({ length: pageWidth, offset: pageWidth * i, index: i })}
            onMomentumScrollEnd={handleMomentumEnd}
            accessibilityLabel="Voices"
            accessibilityValue={{ text: voicePositionLabel(index, choices.length) }}
            renderItem={({ item }) => (
              <View style={{ width: pageWidth, alignItems: 'center', justifyContent: 'center' }}>
                <Orb />
                <Text
                  style={{
                    color: colors.textPrimary,
                    fontSize: typeScale.title1,
                    fontWeight: '700',
                    marginTop: 28,
                  }}
                >
                  {item.name}
                </Text>
                <Text
                  style={{ color: colors.textMuted, fontSize: typeScale.headline, marginTop: 6 }}
                >
                  {item.description}
                </Text>
                {live ? <VoiceSampleButton voiceId={item.id} voiceName={item.name} /> : null}
              </View>
            )}
          />
        ) : null}
      </View>

      <View
        style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginVertical: 24 }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {choices.map((choice, i) => (
          <View
            key={choice.id}
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: i === index ? colors.textPrimary : colors.border,
            }}
          />
        ))}
      </View>

      <View style={{ paddingHorizontal: 28 }}>
        <PressableBox
          onPress={handleStart}
          accessibilityRole="button"
          accessibilityLabel={active ? `Start voice with ${active.name}` : 'Start voice'}
          style={{ flexShrink: 0 }}
        >
          <View
            style={{
              backgroundColor: colors.textPrimary,
              borderRadius: 999,
              paddingVertical: 17,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                color: colors.surfaceBase,
                fontSize: typeScale.headline,
                fontWeight: '600',
                textAlign: 'center',
              }}
            >
              Start Voice
            </Text>
          </View>
        </PressableBox>
      </View>
    </>
  );

  if (presentation.kind === 'form') {
    return (
      <Modal
        visible={formSheet.visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        supportedOrientations={FORM_SHEET_ORIENTATIONS}
        onRequestClose={closeSheet}
        onDismiss={formSheet.onDismiss}
      >
        <View style={[styles.formOverlay, { padding: presentation.margin }]}>
          <PressableBox
            testID="voice-picker-scrim"
            style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
            onPress={closeSheet}
            accessibilityLabel="Close voice picker"
            accessibilityRole="button"
            accessible={false}
          />
          <View
            testID="voice-picker-sheet"
            accessibilityViewIsModal
            style={{
              width: presentation.width,
              maxHeight: presentation.maxHeight,
              borderRadius: presentation.borderRadius,
              overflow: 'hidden',
              paddingTop: 16,
              paddingBottom: 24,
              backgroundColor: colors.surfaceElevated,
            }}
          >
            {content}
          </View>
        </View>
      </Modal>
    );
  }

  if (!opened || !sheet.mounted) return null;

  return (
    <BottomSheet
      key={sheet.generation}
      ref={sheetRef}
      index={sheet.generation === 0 && sheet.index < 0 ? (mountIndex ?? -1) : sheet.index}
      accessible={false}
      style={{ marginHorizontal: contentColumnInset('reading', contentWidth) }}
      enablePanDownToClose
      enableDynamicSizing
      topInset={insets.top}
      onClose={onDismiss}
      onChange={handleSheetChange}
      backdropComponent={renderBackdrop}
      backgroundStyle={{
        backgroundColor: colors.surfaceElevated,
        borderTopLeftRadius: sheetRadius,
        borderTopRightRadius: sheetRadius,
      }}
      handleIndicatorStyle={{ backgroundColor: colors.textMuted, width: 36, height: 5 }}
    >
      <BottomSheetView testID="voice-picker-sheet" style={{ paddingBottom: insets.bottom + 20 }}>
        {content}
      </BottomSheetView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  formOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
