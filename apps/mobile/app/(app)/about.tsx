import { useCallback } from 'react';
import { View, ScrollView, Alert, Linking, Platform } from 'react-native';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  MessageCircle,
  Mail,
  Info,
  LifeBuoy,
  BookOpen,
  Activity,
  Scale,
} from 'lucide-react-native';
import { AgiMark } from '@/components/ui/AgiMark';
import { Text } from '@/components/ui/Text';
import { Card } from '@/components/ui/Card';
import { Separator } from '@/components/ui/Separator';
import { useThemeColors } from '@/src/ui/theme';
import { HEADER_TEXT_SCALE_LIMIT, typeScale } from '@/src/ui/theme/tokens';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { PRIVACY_POLICY_LABEL, TERMS_OF_SERVICE_LABEL } from '@/src/features/settings/screenTitles';
import { SUPPORT_EMAIL } from '@/src/features/support/contact';
import { useNoMailAppAlert } from '@/src/features/support/useNoMailAppAlert';
import { useAuthStore } from '@/src/features/auth/store';
import { readAppBuild } from '@/src/features/feedback/clientContext';
import { FEEDBACK_SCREEN_TITLE } from '@/src/features/feedback/presentation';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import pkg from '../../package.json';
import { contentColumn } from '@/src/shared/layout/contentColumn';

const ABOUT_SYMBOL_SIZE = 68;

const APP_VERSION = Constants.expoConfig?.version ?? 'unknown';
const embeddedBuild = readAppBuild();
const APP_BUILD = embeddedBuild ? `${APP_VERSION} (${embeddedBuild})` : APP_VERSION;
const expoVersion = (pkg.dependencies?.expo ?? '').replace(/^[~^]/, '').split('.')[0] || '?';
const rnVersion = pkg.dependencies?.['react-native'] ?? '?';
const RUNTIME = `Expo ${expoVersion} + React Native ${rnVersion}`;

function LinkRow({
  icon: Icon,
  label,
  onPress,
}: {
  icon: typeof ExternalLink;
  label: string;
  onPress: () => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => ({
        width: '100%',
        minHeight: 44,
        borderRadius: 10,
        paddingHorizontal: 4,
        paddingVertical: 8,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: pressed ? c.surfaceHover : c.transparent,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon size={18} color={c.textSecondary} />
        <Text style={{ color: c.textPrimary, fontSize: typeScale.subhead }}>{label}</Text>
      </View>
    </Pressable>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const c = useThemeColors();
  return (
    <View
      style={{
        minHeight: 36,
        paddingHorizontal: 4,
        paddingVertical: 7,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
      }}
    >
      <Text style={{ color: c.textSecondary, fontSize: typeScale.subhead }}>{label}</Text>
      <Text
        numberOfLines={1}
        style={{ color: c.textMuted, fontSize: typeScale.subhead, flexShrink: 1 }}
      >
        {value}
      </Text>
    </View>
  );
}

function platformDisplayName(os: string): string {
  if (os === 'ios') return 'iOS';
  if (os === 'android') return 'Android';
  return os.charAt(0).toUpperCase() + os.slice(1);
}

export default function AboutScreen() {
  const c = useThemeColors();
  const router = useRouter();
  const isClerkSignedIn = useAuthStore((s) => s.isClerkSignedIn);
  const isCloudMode = useChatAppModeStore((s) => s.appMode) === 'cloud';
  const canOpenSupportTickets = isClerkSignedIn && isCloudMode;

  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(app)/settings' as Parameters<typeof router.replace>[0]);
  }, [router]);

  const openWebPage = useCallback(async (url: string) => {
    const opened = await openWebContentPage(url);
    if (!opened) {
      Alert.alert('Error', 'Could not open the link. Please try again.', undefined, {
        cancelable: true,
      });
    }
  }, []);

  const alertNoMailApp = useNoMailAppAlert();
  const openMail = useCallback(
    async (url: string) => {
      try {
        await Linking.openURL(url);
      } catch {
        alertNoMailApp();
      }
    },
    [alertNoMailApp],
  );

  const platformVersion = `${platformDisplayName(Platform.OS)} ${String(Platform.Version)}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <View
        style={{
          minHeight: 48,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Pressable
          hitSlop={4}
          onPress={handleBack}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          style={({ pressed }) => ({
            width: 36,
            height: 36,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? c.surfaceHover : c.transparent,
          })}
        >
          <ArrowLeft size={20} color={c.textSecondary} />
        </Pressable>
        <Text
          variant="subheading"
          maxFontSizeMultiplier={HEADER_TEXT_SCALE_LIMIT}
          style={{ marginLeft: 8, color: c.textPrimary, fontWeight: '700' }}
        >
          About
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          ...contentColumn('reading'),
          paddingHorizontal: 16,
          paddingBottom: 40,
          gap: 14,
        }}
      >
        <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 2, gap: 8 }}>
          <AgiMark size={ABOUT_SYMBOL_SIZE} testID="about.brand-symbol" />
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={{ color: c.textPrimary, fontSize: typeScale.title2, fontWeight: '700' }}>
              AGI Mobile
            </Text>
            <Text style={{ color: c.textMuted, fontSize: typeScale.callout }}>v{APP_VERSION}</Text>
          </View>
          <Text
            style={{
              color: c.textMuted,
              fontSize: typeScale.subhead,
              textAlign: 'center',
              paddingHorizontal: 32,
              lineHeight: 19,
            }}
          >
            Private Local Mode and AGI Cloud, on your device.
          </Text>
        </View>

        <Card style={{ padding: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Info size={14} color={c.textMuted} />
            <Text variant="caption" style={{ textTransform: 'uppercase', letterSpacing: 1 }}>
              Build Info
            </Text>
          </View>
          <InfoRow label="Build" value={APP_BUILD} />
          <Separator />
          <InfoRow label="Platform" value={platformVersion} />
          <Separator />
          <InfoRow label="Runtime" value={RUNTIME} />
        </Card>

        <Card style={{ padding: 14 }}>
          <Text
            variant="caption"
            style={{ marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}
          >
            Resources
          </Text>
          <LinkRow
            icon={ExternalLink}
            label={PRIVACY_POLICY_LABEL}
            onPress={() => void openWebPage('https://agiworkforce.com/privacy')}
          />
          <Separator />
          <LinkRow
            icon={ExternalLink}
            label={TERMS_OF_SERVICE_LABEL}
            onPress={() => void openWebPage('https://agiworkforce.com/terms')}
          />
          <Separator />
          <LinkRow
            icon={ExternalLink}
            label="Acceptable Use Policy"
            onPress={() => void openWebPage('https://agiworkforce.com/acceptable-use')}
          />
          <Separator />
          {/* In-app, not a web page: there is no /licenses route on the site,
              and store review expects the attribution inside the app. */}
          <LinkRow
            icon={FileText}
            label="Open Source Licenses"
            onPress={() =>
              router.push('/(app)/legal/licenses' as Parameters<typeof router.push>[0])
            }
          />
          <Separator />
          <LinkRow
            icon={Scale}
            label="EU AI Act Transparency"
            onPress={() => router.push('/legal/article-50' as Parameters<typeof router.push>[0])}
          />
        </Card>

        <Card style={{ padding: 14 }}>
          <Text
            variant="caption"
            style={{ marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}
          >
            Support
          </Text>
          <LinkRow
            icon={BookOpen}
            label="Help Center"
            onPress={() => void openWebPage('https://agiworkforce.com/help')}
          />
          <Separator />
          <LinkRow
            icon={Activity}
            label="Service Status"
            onPress={() => void openWebPage('https://agiworkforce.com/status')}
          />
          <Separator />
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/(app)/feedback',
                params: { returnTo: '/(app)/about' },
              } as Parameters<typeof router.push>[0])
            }
            accessibilityLabel={FEEDBACK_SCREEN_TITLE}
            accessibilityRole="button"
            style={({ pressed }) => ({
              width: '100%',
              minHeight: 44,
              borderRadius: 10,
              paddingHorizontal: 4,
              paddingVertical: 8,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: pressed ? c.surfaceHover : c.transparent,
            })}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <MessageCircle size={18} color={c.textSecondary} />
              <Text style={{ color: c.textPrimary, fontSize: typeScale.subhead }}>
                {FEEDBACK_SCREEN_TITLE}
              </Text>
            </View>
          </Pressable>
          {canOpenSupportTickets ? (
            <>
              <Separator />
              <LinkRow
                icon={LifeBuoy}
                label="Contact Support"
                onPress={() => router.push('/(app)/support' as Parameters<typeof router.push>[0])}
              />
            </>
          ) : null}
          <Separator />
          <LinkRow
            icon={Mail}
            label="Email Support"
            onPress={() => void openMail(`mailto:${SUPPORT_EMAIL}`)}
          />
        </Card>

        <View style={{ alignItems: 'center', paddingTop: 8 }}>
          <Text style={{ color: c.textMuted, fontSize: typeScale.caption }}>
            AGI Automation LLC · USA
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
