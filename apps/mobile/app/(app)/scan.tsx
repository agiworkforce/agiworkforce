import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Linking,
  TextInput,
  KeyboardAvoidingView,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { CameraView, useCameraPermissions, type CameraType, type FlashMode } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { X, Zap, ZapOff, Send, RotateCcw, ScanText, Copy, SwitchCamera } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/ui/Text';
import { useThemeColors, type ColorScheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useChatMessageStore } from '@/stores/chatStore';
import { planLimitMessage } from '@/services/userMessage';
import { useUploadLifecycleStore } from '@/src/features/chat/upload/uploadLifecycle';
import { useModelStore } from '@/src/features/model-picker/store';
import { recognizeText, type OcrRegion } from '@/src/features/image/services/ocr';
import { useChatExecutionStore } from '@/stores/chatStore';
import { CapabilityUnavailable, useCapabilityDenialReason } from '@/src/lib/Capabilities';
import type { Attachment } from '@/src/features/chat/components/AttachmentPreview';
import { useFullScreenChrome } from '@/src/features/chat/chrome/fullScreenChrome';
import { useKeyboardSafeComposer } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { useGoBack } from '@/src/shared/hooks/useGoBack';
import { preferredImpactHaptic, preferredNotificationHaptic } from '@/src/shared/utils/haptics';
import { translatePlural } from '@/src/i18n/plural';
import { stagedIntentFileUri } from '@/src/features/share-preview/sharedAttachments';

type ScanPhase = 'camera' | 'processing' | 'preview';

export default function ScanScreen() {
  const router = useRouter();
  const c = useThemeColors();
  const styles = useMemo(() => createStyles(c), [c]);
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraDenial = useCapabilityDenialReason('canUseCamera');
  const cameraAllowed = cameraDenial === null;

  const params = useLocalSearchParams<{ imageUri?: string }>();

  const [phase, setPhase] = useState<ScanPhase>('camera');
  const [flashMode, setFlashMode] = useState<FlashMode>('off');
  const [facing, setFacing] = useState<CameraType>('back');
  const [capturedUri, setCapturedUri] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraSlow, setCameraSlow] = useState(false);

  const [extractedText, setExtractedText] = useState('');
  const [regions, setRegions] = useState<OcrRegion[]>([]);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [imgNaturalSize, setImgNaturalSize] = useState<{ w: number; h: number } | null>(null);

  const [promptText, setPromptText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copied, setCopied] = useState(false);

  const cameraRef = useRef<CameraView>(null);
  const scannedUriRef = useRef<string | null>(null);
  const scanGenerationRef = useRef(0);
  const createConversation = useChatMessageStore((s) => s.createConversation);
  const sendMessage = useChatExecutionStore((s) => s.sendMessage);

  useEffect(() => {
    if (!permission?.granted || phase !== 'camera' || cameraReady) {
      setCameraSlow(false);
      return;
    }

    const timeout = setTimeout(() => setCameraSlow(true), 3500);
    return () => clearTimeout(timeout);
  }, [permission?.granted, phase, cameraReady]);

  const handleClose = useGoBack('/(app)/(tabs)/chat');

  const scanImage = useCallback(async (uri: string) => {
    scanGenerationRef.current += 1;
    const generation = scanGenerationRef.current;
    setCapturedUri(uri);
    setPhase('processing');
    setOcrError(null);
    setIsSending(false);

    let recognized = false;
    try {
      const result = await recognizeText(uri);
      if (scanGenerationRef.current !== generation) return;
      setExtractedText(result.text);
      setRegions(result.regions);

      const prefill = result.text.trim()
        ? `Summarize this:\n\n${result.text.trim()}`
        : 'What does this image say?';
      setPromptText(prefill);
      recognized = true;
    } catch {
      if (scanGenerationRef.current !== generation) return;
      setOcrError('Text could not be read from this image. Retake the scan or type your question.');
      setPromptText('');
    }

    setPhase('preview');
    if (recognized) {
      preferredNotificationHaptic(Haptics.NotificationFeedbackType.Success);
    }
  }, []);

  // "Scan with AGI" can hand over an image instead of opening the camera.
  useEffect(() => {
    const imageUri = stagedIntentFileUri(params.imageUri);
    if (!imageUri || scannedUriRef.current === imageUri) return;
    scannedUriRef.current = imageUri;
    void scanImage(imageUri);
  }, [params.imageUri, scanImage]);

  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || isCapturing || !cameraReady) return;

    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9, exif: false });
      if (!photo?.uri) return;
      await scanImage(photo.uri);
    } catch {
      Alert.alert('Capture failed', 'The camera could not capture the image. Please try again.');
    } finally {
      setIsCapturing(false);
    }
  }, [isCapturing, cameraReady, scanImage]);

  const handleRetake = useCallback(() => {
    scanGenerationRef.current += 1;
    setIsSending(false);
    setCapturedUri(null);
    setExtractedText('');
    setRegions([]);
    setOcrError(null);
    setPromptText('');
    setImgNaturalSize(null);
    setCopied(false);
    setPhase('camera');
    setCameraReady(false);
    setCameraSlow(false);
  }, []);

  const keyboard = useKeyboardSafeComposer('screen');
  const chrome = useFullScreenChrome({
    surface: 'scan',
    back: { onPress: handleClose, label: 'Close' },
    close: { onPress: handleClose, label: 'Close' },
    ...(capturedUri
      ? {
          cancel: {
            onPress: handleRetake,
            label: 'Retake',
            hint: 'Discards this scan and returns to the viewfinder',
          },
        }
      : {}),
    interceptHardwareBack: true,
  });

  const handleCopy = useCallback(async () => {
    if (!extractedText.trim()) return;
    await Clipboard.setStringAsync(extractedText);
    setCopied(true);
    preferredImpactHaptic(Haptics.ImpactFeedbackStyle.Light);
    setTimeout(() => setCopied(false), 1800);
  }, [extractedText]);

  const handleSend = useCallback(async () => {
    if (!capturedUri || isSending) return;

    const content = promptText.trim();
    if (!content) {
      Alert.alert(
        'No text to send',
        'AGI could not extract text from this image. Retake the scan or type the text you want to use.',
      );
      return;
    }

    const generation = scanGenerationRef.current;
    const isCurrentScan = () => scanGenerationRef.current === generation;

    setIsSending(true);
    try {
      useModelStore.getState().endConversationModel();
      const conversationId = await createConversation('Scan');
      if (!isCurrentScan()) return;

      const now = Date.now();
      const attachment: Attachment = {
        id: `scan_${now}`,
        uri: capturedUri,
        mimeType: 'image/jpeg',
        fileName: `scan_${now}.jpg`,
      };

      const accepted = await sendMessage(
        conversationId,
        content,
        useModelStore.getState().selectedModel,
        [attachment],
      );
      if (!isCurrentScan()) return;
      if (!accepted) {
        Alert.alert(
          'Send failed',
          useUploadLifecycleStore.getState().uploads[attachment.id]?.error ??
            'The scan could not be sent. Check your model and try again.',
        );
        setIsSending(false);
        return;
      }
      router.replace(`/(app)/chat/${conversationId}` as Parameters<typeof router.replace>[0]);
    } catch (error) {
      if (!isCurrentScan()) return;
      Alert.alert(
        'Send failed',
        planLimitMessage(error) ??
          'The scan could not be sent. Check your connection and try again.',
      );
      setIsSending(false);
    }
  }, [capturedUri, isSending, createConversation, sendMessage, promptText, router]);

  const toggleFacing = useCallback(() => {
    setCameraReady(false);
    setFacing((prev) => (prev === 'back' ? 'front' : 'back'));
  }, []);

  const toggleFlash = useCallback(() => {
    setFlashMode((prev) => (prev === 'off' ? 'on' : 'off'));
  }, []);

  const handleCameraReady = useCallback(() => {
    setCameraReady(true);
    setCameraSlow(false);
  }, []);

  if (!cameraAllowed) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <CapabilityUnavailable label="Scanning" reason={cameraDenial} onDismiss={handleClose} />
      </SafeAreaView>
    );
  }

  const showingImage = capturedUri !== null && phase !== 'camera';

  if (!showingImage && !permission) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator />
      </View>
    );
  }

  if (!showingImage && !permission?.granted) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <View style={styles.permissionContent}>
          <View style={styles.permissionIconWrap}>
            <ScanText size={36} color={c.textMuted} />
          </View>
          <Text className="text-center text-base font-medium mt-4" style={{ color: c.textPrimary }}>
            Camera access required
          </Text>
          <Text
            className="text-center text-sm mt-2 leading-5"
            style={{ color: c.cameraOverlayTextMuted }}
          >
            Allow camera access to scan and extract text.
          </Text>
          <View style={styles.permissionButtons}>
            <PressableBox
              onPress={requestPermission}
              style={styles.primaryButton}
              accessibilityRole="button"
              accessibilityLabel="Allow camera access"
            >
              <Text className="font-semibold text-sm" style={{ color: c.accentText }}>
                Allow Access
              </Text>
            </PressableBox>
            <PressableBox
              onPress={() => Linking.openSettings()}
              style={styles.outlineButton}
              accessibilityRole="button"
              accessibilityLabel="Open device settings"
            >
              <Text className="text-sm" style={{ color: c.cameraOverlayTextMuted }}>
                Open Settings
              </Text>
            </PressableBox>
            <PressableBox
              {...chrome.close}
              className="items-center py-3"
              style={chrome.close.style}
            >
              <Text className="text-sm" style={{ color: c.cameraOverlayTextMuted }}>
                Cancel
              </Text>
            </PressableBox>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (phase === 'processing' && capturedUri) {
    return (
      <View style={styles.flex}>
        <Image source={{ uri: capturedUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={styles.processingOverlay}>
          <LoadingIndicator size="large" />
          <Text style={styles.processingLabel}>Extracting text…</Text>
        </View>
      </View>
    );
  }

  if (phase === 'preview' && capturedUri) {
    return (
      <View ref={keyboard.screenRef} onLayout={keyboard.onScreenLayout} style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={keyboard.behavior}
          keyboardVerticalOffset={keyboard.keyboardVerticalOffset}
        >
          <View style={styles.flex}>
            <Image
              source={{ uri: capturedUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              onLoad={(e) => {
                const { width, height } = e.source;
                if (width && height) setImgNaturalSize({ w: width, h: height });
              }}
            />

            {imgNaturalSize && regions.length > 0 && (
              <OcrOverlay
                regions={regions}
                imgNaturalW={imgNaturalSize.w}
                imgNaturalH={imgNaturalSize.h}
                screenW={screenW}
                screenH={screenH}
                colors={c}
                styles={styles}
              />
            )}

            <SafeAreaView style={styles.topBarSafeArea} edges={['top']}>
              <View style={styles.topBar}>
                <PressableBox {...chrome.close} style={[styles.iconButton, chrome.close.style]}>
                  <X size={22} color={c.cameraOverlayText} />
                </PressableBox>

                <View style={styles.topBadge}>
                  <ScanText size={14} color={c.teal} />
                  <Text style={styles.topBadgeText}>
                    {regions.length > 0
                      ? translatePlural('common', 'counts.textBlocks', regions.length, {
                          one: '{{count}} text block',
                          other: '{{count}} text blocks',
                        })
                      : ocrError
                        ? 'No text found'
                        : 'No text detected'}
                  </Text>
                </View>

                {chrome.cancel ? (
                  <PressableBox {...chrome.cancel} style={[styles.iconButton, chrome.cancel.style]}>
                    <RotateCcw size={20} color={c.cameraOverlayText} />
                  </PressableBox>
                ) : null}
              </View>
            </SafeAreaView>

            <SafeAreaView style={styles.promptSafeArea} edges={['bottom']}>
              <View style={styles.bottomStack}>
                {extractedText.trim().length > 0 && (
                  <PressableBox
                    onPress={handleCopy}
                    style={styles.copyPill}
                    accessibilityRole="button"
                    accessibilityLabel="Copy extracted text"
                  >
                    <Copy size={13} color={copied ? c.teal : c.cameraOverlayText} />
                    <Text style={[styles.copyPillText, copied && { color: c.teal }]}>
                      {copied ? 'Copied' : 'Copy text'}
                    </Text>
                  </PressableBox>
                )}

                <View style={styles.promptContainer}>
                  <TextInput
                    value={promptText}
                    onChangeText={setPromptText}
                    placeholder="Ask about this text…"
                    placeholderTextColor={c.cameraOverlayTextMuted}
                    multiline
                    maxLength={2000}
                    style={styles.promptInput}
                    accessibilityLabel="Prompt for AI"
                  />
                  <PressableBox
                    onPress={handleSend}
                    disabled={isSending}
                    style={[styles.sendButton, isSending && styles.sendButtonDisabled]}
                    accessibilityRole="button"
                    accessibilityLabel="Send to AI"
                  >
                    {isSending ? (
                      <LoadingIndicator size="small" />
                    ) : (
                      <Send size={20} color={c.accentText} />
                    )}
                  </PressableBox>
                </View>
              </View>
            </SafeAreaView>
          </View>
        </KeyboardAvoidingView>
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        flash={flashMode}
        mode="picture"
        onCameraReady={handleCameraReady}
      />

      <View style={styles.scanGuide} pointerEvents="none">
        <View style={styles.scanCornerTL} />
        <View style={styles.scanCornerTR} />
        <View style={styles.scanCornerBL} />
        <View style={styles.scanCornerBR} />
      </View>

      <SafeAreaView style={styles.topBarSafeArea} edges={['top']}>
        <View style={styles.topBar}>
          <PressableBox {...chrome.close} style={[styles.iconButton, chrome.close.style]}>
            <X size={22} color={c.cameraOverlayText} />
          </PressableBox>

          <Text style={styles.screenTitle}>Scan Text</Text>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <PressableBox
              testID="scan-facing-toggle"
              onPress={toggleFacing}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={
                facing === 'back' ? 'Switch to front camera' : 'Switch to rear camera'
              }
            >
              <SwitchCamera size={20} color={c.cameraOverlayText} />
            </PressableBox>

            <PressableBox
              onPress={toggleFlash}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={flashMode === 'on' ? 'Turn flash off' : 'Turn flash on'}
            >
              {flashMode === 'on' ? (
                <Zap size={20} color={c.agentWarning} />
              ) : (
                <ZapOff size={20} color={c.cameraOverlayText} />
              )}
            </PressableBox>
          </View>
        </View>
      </SafeAreaView>

      <View style={styles.hintBadge} pointerEvents="none">
        <Text style={styles.hintText}>
          {cameraReady
            ? 'Point at text to scan'
            : cameraSlow
              ? 'Camera is still starting'
              : 'Starting camera...'}
        </Text>
      </View>

      <SafeAreaView style={styles.bottomBarSafeArea} edges={['bottom']}>
        <View style={styles.bottomBar}>
          <PressableBox
            onPress={handleCapture}
            disabled={isCapturing || !cameraReady}
            style={[
              styles.captureButton,
              (isCapturing || !cameraReady) && styles.captureButtonDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Capture and scan"
          >
            {isCapturing ? (
              <LoadingIndicator />
            ) : !cameraReady ? (
              <LoadingIndicator />
            ) : (
              <ScanText size={26} color={c.accentText} />
            )}
          </PressableBox>
        </View>
      </SafeAreaView>
    </View>
  );
}

interface OcrOverlayProps {
  regions: OcrRegion[];
  imgNaturalW: number;
  imgNaturalH: number;
  screenW: number;
  screenH: number;
  colors: ColorScheme;
  styles: ReturnType<typeof createStyles>;
}

function OcrOverlay({
  regions,
  imgNaturalW,
  imgNaturalH,
  screenW,
  screenH,
  colors,
  styles,
}: OcrOverlayProps) {
  const screenAspect = screenW / screenH;
  const imgAspect = imgNaturalW / imgNaturalH;

  let displayW: number;
  let displayH: number;
  let offsetX = 0;
  let offsetY = 0;

  if (imgAspect > screenAspect) {
    displayH = screenH;
    displayW = screenH * imgAspect;
    offsetX = (screenW - displayW) / 2;
  } else {
    displayW = screenW;
    displayH = screenW / imgAspect;
    offsetY = (screenH - displayH) / 2;
  }

  const scaleX = displayW / imgNaturalW;
  const scaleY = displayH / imgNaturalH;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {regions.map((r, i) => {
        const left = offsetX + r.x * scaleX;
        const top = offsetY + r.y * scaleY;
        const width = r.width * scaleX;
        const height = r.height * scaleY;

        if (left + width < 0 || left > screenW || top + height < 0 || top > screenH) {
          return null;
        }

        return (
          <View
            key={i}
            style={[
              styles.ocrRect,
              {
                left,
                top,
                width,
                height,
                borderColor: colors.cameraScanRegionBorder,
                backgroundColor: colors.cameraScanRegionSurface,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const CORNER_SIZE = 20;
const CORNER_THICKNESS = 2.5;

function createStyles(colors: ColorScheme) {
  return StyleSheet.create({
    flex: {
      flex: 1,
      backgroundColor: colors.black,
    },
    centered: {
      flex: 1,
      backgroundColor: colors.black,
      alignItems: 'center',
      justifyContent: 'center',
    },

    permissionContainer: {
      flex: 1,
      backgroundColor: colors.background,
    },
    permissionContent: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    permissionIconWrap: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.neutralSurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permissionButtons: {
      width: '100%',
      gap: 12,
      marginTop: 24,
    },
    primaryButton: {
      backgroundColor: colors.teal,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    outlineButton: {
      borderWidth: 1,
      borderColor: colors.neutralBorder,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },

    processingOverlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.scrim,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 14,
    },
    processingLabel: {
      color: colors.cameraOverlayText,
      fontSize: typeScale.body,
      fontWeight: '500',
    },

    topBarSafeArea: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 8,
    },
    screenTitle: {
      color: colors.cameraOverlayText,
      fontSize: typeScale.callout,
      fontWeight: '600',
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.cameraOverlaySurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    topBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.cameraOverlaySurface,
      borderRadius: 20,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: colors.successBorder,
    },
    topBadgeText: {
      color: colors.cameraOverlayText,
      fontSize: typeScale.caption,
      fontWeight: '500',
    },

    scanGuide: {
      position: 'absolute',
      top: '25%',
      left: '10%',
      right: '10%',
      bottom: '30%',
    },
    scanCornerTL: {
      position: 'absolute',
      top: 0,
      left: 0,
      width: CORNER_SIZE,
      height: CORNER_SIZE,
      borderTopWidth: CORNER_THICKNESS,
      borderLeftWidth: CORNER_THICKNESS,
      borderColor: colors.teal,
      borderTopLeftRadius: 3,
    },
    scanCornerTR: {
      position: 'absolute',
      top: 0,
      right: 0,
      width: CORNER_SIZE,
      height: CORNER_SIZE,
      borderTopWidth: CORNER_THICKNESS,
      borderRightWidth: CORNER_THICKNESS,
      borderColor: colors.teal,
      borderTopRightRadius: 3,
    },
    scanCornerBL: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      width: CORNER_SIZE,
      height: CORNER_SIZE,
      borderBottomWidth: CORNER_THICKNESS,
      borderLeftWidth: CORNER_THICKNESS,
      borderColor: colors.teal,
      borderBottomLeftRadius: 3,
    },
    scanCornerBR: {
      position: 'absolute',
      bottom: 0,
      right: 0,
      width: CORNER_SIZE,
      height: CORNER_SIZE,
      borderBottomWidth: CORNER_THICKNESS,
      borderRightWidth: CORNER_THICKNESS,
      borderColor: colors.teal,
      borderBottomRightRadius: 3,
    },

    hintBadge: {
      position: 'absolute',
      bottom: '32%',
      alignSelf: 'center',
      backgroundColor: colors.cameraOverlaySurface,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 6,
    },
    hintText: {
      color: colors.cameraOverlayTextMuted,
      fontSize: typeScale.footnote,
      fontWeight: '400',
    },

    bottomBarSafeArea: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
    },
    bottomBar: {
      alignItems: 'center',
      paddingBottom: 24,
      paddingTop: 16,
    },
    captureButton: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.cameraOverlayText,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 4,
      borderColor: colors.cameraShutterBorder,
    },
    captureButtonDisabled: {
      opacity: 0.5,
    },

    ocrRect: {
      position: 'absolute',
      borderWidth: 1.5,
      borderRadius: 3,
    },

    promptSafeArea: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
    },
    bottomStack: {
      gap: 8,
      marginHorizontal: 16,
      marginBottom: 16,
    },
    copyPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      alignSelf: 'flex-start',
      backgroundColor: colors.cameraOverlaySurfaceStrong,
      borderRadius: 20,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: colors.cameraOverlayBorder,
    },
    copyPillText: {
      color: colors.cameraOverlayText,
      fontSize: typeScale.caption,
      fontWeight: '500',
    },
    promptContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      backgroundColor: colors.cameraOverlaySurfaceStrong,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.cameraOverlayBorder,
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 10,
    },
    promptInput: {
      flex: 1,
      color: colors.cameraOverlayText,
      fontSize: typeScale.body,
      lineHeight: 22,
      maxHeight: 140,
      paddingVertical: 0,
    },
    sendButton: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.teal,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    sendButtonDisabled: {
      opacity: 0.6,
    },
  });
}
