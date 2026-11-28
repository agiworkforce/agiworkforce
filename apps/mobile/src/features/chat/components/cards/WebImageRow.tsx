import { useState } from 'react';
import { Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import type { WebImagesCardBody } from '@agiworkforce/types';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { openUntrustedUrlInAppBrowser } from '@/lib/safeOpenURL';
import { useThemeColors } from '@/src/ui/theme';
import { radii, spacing, typeScale } from '@/src/ui/theme/tokens';
import { SideScroller } from '../SideScroller';
import { shownWebImages, type ShownWebImage } from './webImages';

const TILE_WIDTH = spacing['4xl'] * 4;
const TILE_HEIGHT = spacing['4xl'] * 3;
const TOUCH_TARGET = 44;

function WebImageViewer({ image, onClose }: { image: ShownWebImage | null; onClose: () => void }) {
  const colors = useThemeColors();
  return (
    <Modal
      visible={image !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      accessibilityViewIsModal
    >
      {image ? (
        <SafeAreaView
          testID="web-image-viewer"
          style={{ flex: 1, backgroundColor: colors.surfaceBase }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingLeft: spacing.lg,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <Text
              variant="inline"
              accessibilityRole="header"
              numberOfLines={2}
              style={{
                flex: 1,
                fontSize: typeScale.callout,
                fontWeight: '600',
                color: colors.textPrimary,
              }}
            >
              {image.title}
            </Text>
            <PressableBox
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={{
                minWidth: TOUCH_TARGET,
                minHeight: TOUCH_TARGET,
                paddingHorizontal: spacing.md,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                variant="inline"
                style={{ fontSize: typeScale.body, color: colors.textPrimary }}
              >
                Close
              </Text>
            </PressableBox>
          </View>
          <View style={{ flex: 1, padding: spacing.sm }}>
            <Image
              source={{ uri: image.imageUrl }}
              accessibilityLabel={image.title}
              contentFit="contain"
              style={{ flex: 1 }}
            />
          </View>
          <PressableBox
            onPress={() => void openUntrustedUrlInAppBrowser(image.sourceUrl)}
            accessibilityRole="link"
            accessibilityLabel={`Visit ${image.site}`}
            style={{
              minHeight: TOUCH_TARGET,
              justifyContent: 'center',
              paddingHorizontal: spacing.lg,
            }}
          >
            <Text
              variant="inline"
              numberOfLines={1}
              style={{
                fontSize: typeScale.body,
                color: colors.textSecondary,
                textDecorationLine: 'underline',
              }}
            >
              {`Visit ${image.site}`}
            </Text>
          </PressableBox>
        </SafeAreaView>
      ) : null}
    </Modal>
  );
}

export function WebImageRow({ body }: { body: WebImagesCardBody }) {
  const colors = useThemeColors();
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const [openUrl, setOpenUrl] = useState<string | null>(null);
  const images = shownWebImages(body.images).filter((image) => !failed.has(image.imageUrl));
  const open = images.find((image) => image.imageUrl === openUrl) ?? null;
  if (images.length === 0) return null;

  const markFailed = (imageUrl: string) =>
    setFailed((current) => (current.has(imageUrl) ? current : new Set(current).add(imageUrl)));

  return (
    <View testID="web-image-row" style={{ marginVertical: spacing.sm }}>
      <SideScroller
        accessibilityLabel={`Photos: ${body.title ?? body.query}`}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm }}
      >
        {images.map((image) => (
          <View key={image.imageUrl} testID="web-image-tile" style={{ width: TILE_WIDTH }}>
            <PressableBox
              onPress={() => setOpenUrl(image.imageUrl)}
              accessibilityRole="imagebutton"
              accessibilityLabel={image.title}
              accessibilityHint="Opens a larger view"
            >
              <Image
                source={{ uri: image.imageUrl }}
                accessible={false}
                contentFit="cover"
                onError={() => markFailed(image.imageUrl)}
                style={{
                  width: TILE_WIDTH,
                  height: TILE_HEIGHT,
                  borderRadius: radii.lg,
                  backgroundColor: colors.surfaceBase,
                }}
              />
            </PressableBox>
            <Text
              variant="inline"
              numberOfLines={1}
              style={{
                marginTop: spacing.xs,
                fontSize: typeScale.footnote,
                color: colors.textSecondary,
              }}
            >
              {image.site}
            </Text>
          </View>
        ))}
      </SideScroller>
      <WebImageViewer image={open} onClose={() => setOpenUrl(null)} />
    </View>
  );
}
