import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { View, StyleSheet, Linking, TextInput, KeyboardAvoidingView, Alert } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { CameraView, useCameraPermissions, type CameraType, type FlashMode } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  X,
  Zap,
  ZapOff,
  Send,
  RotateCcw,
  Camera,
  SwitchCamera,
  Flashlight,
  FlashlightOff,
} from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useThemeColors, type ColorScheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { useChatStore } from '@/stores/chatStore';
import { planLimitMessage } from '@/services/userMessage';
import { useUploadLifecycleStore } from '@/src/features/chat/upload/uploadLifecycle';
import { useModelStore } from '@/src/features/model-picker/store';
import { CapabilityUnavailable, useCapabilityDenialReason } from '@/src/lib/Capabilities';
import { IMAGE_CAPTURE_QUALITY } from '@/src/features/media/image-normalization';
import type { Attachment } from '@/src/features/chat/components/AttachmentPreview';
import { useFullScreenChrome } from '@/src/features/chat/chrome/fullScreenChrome';
import { useKeyboardSafeComposer } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { useGoBack } from '@/src/shared/hooks/useGoBack';
import { stagedIntentFileUri } from '@/src/features/share-preview/sharedAttachments';

export default function CameraScreen() {
  const router = useRouter();
  const c = useThemeColors();
  const styles = useMemo(() => createStyles(c), [c]);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraDenial = useCapabilityDenialReason('canUseCamera');
  const cameraAllowed = cameraDenial === null;
  const params = useLocalSearchParams<{ imageUri?: string; question?: string }>();

  const [flashMode, setFlashMode] = useState<FlashMode>('off');
  const [torchOn, setTorchOn] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [capturedUri, setCapturedUri] = useState<string | null>(
    stagedIntentFileUri(params.imageUri) ?? null,
  );
  const [isCapturing, setIsCapturing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [promptText, setPromptText] = useState(params.question ?? '');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraSlow, setCameraSlow] = useState(false);

  const cameraRef = useRef<CameraView>(null);
  const createConversation = useChatStore((s) => s.createConversation);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const openConversationId = useChatStore((s) => s.currentConversationId);

  useEffect(() => {
    if (!permission?.granted || capturedUri || cameraReady) {
      setCameraSlow(false);
      return;
    }

    const timeout = setTimeout(() => setCameraSlow(true), 3500);
    return () => clearTimeout(timeout);
  }, [permission?.granted, capturedUri, cameraReady]);

  const handleClose = useGoBack('/(app)/(tabs)/chat');

  const handleCapture = useCallback(async () => {
    if (!cameraRef.current || isCapturing || !cameraReady) return;

    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: IMAGE_CAPTURE_QUALITY,
        exif: false,
      });
      if (photo?.uri) {
        setCapturedUri(photo.uri);
      }
    } catch {
      Alert.alert('Capture failed', 'The camera could not capture the image. Please try again.');
    } finally {
      setIsCapturing(false);
    }
  }, [isCapturing, cameraReady]);

  const handleRetake = useCallback(() => {
    setCapturedUri(null);
    setPromptText('');
    setCameraReady(false);
    setCameraSlow(false);
  }, []);

  const keyboard = useKeyboardSafeComposer('screen');
  const chrome = useFullScreenChrome({
    surface: 'camera',
    back: { onPress: handleClose, label: 'Close camera' },
    close: { onPress: handleClose, label: 'Close camera' },
    ...(capturedUri
      ? {
          cancel: {
            onPress: handleRetake,
            label: 'Retake photo',
            hint: 'Discards this photo and returns to the viewfinder',
          },
        }
      : {}),
    interceptHardwareBack: true,
  });

  const handleSend = useCallback(async () => {
    if (!capturedUri || isSending) return;

    setIsSending(true);
    try {
      if (!openConversationId) useModelStore.getState().endConversationModel();
      const conversationId = openConversationId ?? (await createConversation('Vision Analysis'));

      const attachment: Attachment = {
        id: `img_${Date.now()}`,
        uri: capturedUri,
        mimeType: 'image/jpeg',
        fileName: `capture_${Date.now()}.jpg`,
      };

      const messageContent = promptText.trim() || 'What do you see in this image?';
      const accepted = await sendMessage(
        conversationId,
        messageContent,
        useModelStore.getState().selectedModel,
        [attachment],
      );
      if (!accepted) {
        Alert.alert(
          'Send failed',
          useUploadLifecycleStore.getState().uploads[attachment.id]?.error ??
            'The image could not be sent. Check your model and try again.',
        );
        setIsSending(false);
        return;
      }

      if (conversationId === openConversationId && router.canGoBack()) {
        router.back();
        return;
      }
      router.replace(`/(app)/chat/${conversationId}` as Parameters<typeof router.replace>[0]);
    } catch (error) {
      Alert.alert(
        'Send failed',
        planLimitMessage(error) ??
          'The image could not be sent. Check your connection and try again.',
      );
      setIsSending(false);
    }
  }, [
    capturedUri,
    isSending,
    openConversationId,
    createConversation,
    sendMessage,
    promptText,
    router,
  ]);

  const toggleFlash = useCallback(() => {
    setFlashMode((prev) => (prev === 'off' ? 'on' : 'off'));
  }, []);

  const toggleTorch = useCallback(() => {
    setTorchOn((prev) => !prev);
  }, []);

  // The torch belongs to the rear module, so a switch to the front camera puts
  // it out rather than leaving a lamp lit that nothing on screen controls.
  const toggleFacing = useCallback(() => {
    setCameraReady(false);
    setFacing((prev) => {
      const next = prev === 'back' ? 'front' : 'back';
      if (next === 'front') setTorchOn(false);
      return next;
    });
  }, []);

  const handleCameraReady = useCallback(() => {
    setCameraReady(true);
    setCameraSlow(false);
  }, []);

  if (!cameraAllowed) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <CapabilityUnavailable label="The camera" reason={cameraDenial} onDismiss={handleClose} />
      </SafeAreaView>
    );
  }

  if (!capturedUri && !permission) {
    return (
      <View style={styles.centered}>
        <LoadingIndicator />
      </View>
    );
  }

  if (!capturedUri && !permission?.granted) {
    return (
      <SafeAreaView style={styles.permissionContainer}>
        <View style={styles.permissionContent}>
          <View style={styles.permissionIconWrap}>
            <Camera size={36} color={c.textMuted} />
          </View>
          <Text style={styles.permissionTitle}>Camera access required</Text>
          <Text style={styles.permissionDescription}>
            Allow camera access to capture images for visual questions.
          </Text>
          <View style={styles.permissionButtons}>
            <PressableBox
              onPress={requestPermission}
              style={styles.primaryButton}
              accessibilityRole="button"
              accessibilityLabel="Allow camera access"
            >
              <Text style={styles.primaryButtonText}>Allow Access</Text>
            </PressableBox>
            <PressableBox
              onPress={() => Linking.openSettings()}
              style={styles.outlineButton}
              accessibilityRole="button"
              accessibilityLabel="Open device settings"
            >
              <Text style={styles.outlineButtonText}>Open Settings</Text>
            </PressableBox>
            <PressableBox
              {...chrome.close}
              className="items-center py-3"
              style={chrome.close.style}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </PressableBox>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (capturedUri) {
    return (
      <View ref={keyboard.screenRef} onLayout={keyboard.onScreenLayout} style={styles.flex}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={keyboard.behavior}
          keyboardVerticalOffset={keyboard.keyboardVerticalOffset}
        >
          <View style={styles.previewContainer}>
            <Image
              source={{ uri: capturedUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />

            <SafeAreaView style={styles.topBarSafeArea} edges={['top']}>
              <View style={styles.topBar}>
                <PressableBox {...chrome.close} style={[styles.iconButton, chrome.close.style]}>
                  <X size={22} color={c.cameraOverlayText} />
                </PressableBox>
                {chrome.cancel ? (
                  <PressableBox {...chrome.cancel} style={[styles.iconButton, chrome.cancel.style]}>
                    <RotateCcw size={20} color={c.cameraOverlayText} />
                  </PressableBox>
                ) : null}
              </View>
            </SafeAreaView>

            <SafeAreaView style={styles.promptSafeArea} edges={['bottom']}>
              <View style={styles.promptContainer}>
                <TextInput
                  value={promptText}
                  onChangeText={setPromptText}
                  placeholder="Ask about this image..."
                  placeholderTextColor={c.cameraOverlayTextMuted}
                  multiline
                  maxLength={500}
                  style={styles.promptInput}
                  accessibilityLabel="Image prompt"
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
        enableTorch={torchOn}
        mode="picture"
        onCameraReady={handleCameraReady}
      />

      <SafeAreaView style={styles.topBarSafeArea} edges={['top']}>
        <View style={styles.topBar}>
          <PressableBox {...chrome.close} style={[styles.iconButton, chrome.close.style]}>
            <X size={22} color={c.cameraOverlayText} />
          </PressableBox>

          <View style={styles.topBarActions}>
            <PressableBox
              testID="camera-facing-toggle"
              onPress={toggleFacing}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={
                facing === 'back' ? 'Switch to front camera' : 'Switch to rear camera'
              }
            >
              <SwitchCamera size={20} color={c.cameraOverlayText} />
            </PressableBox>

            {facing === 'back' && (
              <PressableBox
                testID="camera-torch-toggle"
                onPress={toggleTorch}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityState={{ selected: torchOn }}
                accessibilityLabel={torchOn ? 'Turn torch off' : 'Turn torch on'}
              >
                {torchOn ? (
                  <Flashlight size={20} color={c.agentWarning} />
                ) : (
                  <FlashlightOff size={20} color={c.cameraOverlayText} />
                )}
              </PressableBox>
            )}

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
          {cameraReady ? 'Frame the image' : cameraSlow ? 'Preparing camera' : 'Starting camera'}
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
            accessibilityLabel="Take photo"
          >
            {isCapturing ? (
              <LoadingIndicator />
            ) : !cameraReady ? (
              <LoadingIndicator />
            ) : (
              <View style={styles.captureInner} />
            )}
          </PressableBox>
        </View>
      </SafeAreaView>
    </View>
  );
}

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
    permissionTitle: {
      color: colors.textPrimary,
      textAlign: 'center',
      fontSize: typeScale.callout,
      fontWeight: '600',
      marginTop: 16,
    },
    permissionDescription: {
      color: colors.textSecondary,
      textAlign: 'center',
      fontSize: typeScale.subhead,
      lineHeight: 20,
      marginTop: 8,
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
    primaryButtonText: {
      color: colors.accentText,
      fontSize: typeScale.subhead,
      fontWeight: '600',
    },
    outlineButton: {
      borderWidth: 1,
      borderColor: colors.neutralBorder,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: 'center',
    },
    outlineButtonText: {
      color: colors.textSecondary,
      fontSize: typeScale.subhead,
    },
    cancelButtonText: {
      color: colors.textMuted,
      fontSize: typeScale.subhead,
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
    topBarActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.cameraOverlaySurface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    hintBadge: {
      position: 'absolute',
      left: 24,
      right: 24,
      bottom: 132,
      alignItems: 'center',
    },
    hintText: {
      color: colors.cameraOverlayText,
      backgroundColor: colors.cameraOverlaySurface,
      borderColor: colors.cameraOverlayBorder,
      borderWidth: 1,
      borderRadius: 999,
      overflow: 'hidden',
      paddingHorizontal: 14,
      paddingVertical: 8,
      fontSize: typeScale.footnote,
      fontWeight: '600',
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
    captureInner: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.cameraOverlayText,
    },
    previewContainer: {
      flex: 1,
      backgroundColor: colors.black,
    },
    promptSafeArea: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
    },
    promptContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      marginHorizontal: 16,
      marginBottom: 16,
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
      maxHeight: 120,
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
