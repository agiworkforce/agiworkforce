import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  Lightbulb,
  ShieldCheck,
  Smartphone,
  type LucideIcon,
} from 'lucide-react-native';
import type { ShortDisclosureCopy } from '@agiworkforce/compliance';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { useThemeColors } from '@/src/ui/theme';
import { spacing, typeScale } from '@/src/ui/theme/tokens';

export const PRIVACY_POLICY_PATH = '/privacy';
export const INDIA_DPDP_NOTICE_PATH = '/privacy/india';
export const TERMS_OF_USE_PATH = '/terms';

const NOTICE_ICON_SIZE = 22;

const PRIVACY_NOTICES: readonly { id: string; icon: LucideIcon; text: string }[] = [
  {
    id: 'local',
    icon: Smartphone,
    text: 'Local Mode: your chats stay on this device, encrypted.',
  },
  {
    id: 'cloud',
    icon: Cloud,
    text: 'AGI Cloud: your name, email, the messages you send, photos or files you attach and a device identifier go to AGI Cloud and the model provider.',
  },
  {
    id: 'tracking',
    icon: ShieldCheck,
    text: 'We never use your chats to track you across other apps or websites.',
  },
];

/**
 * The first-use notice the welcome screen carries: the EU AI Act Article 50
 * statement that this is an AI, what each mode collects, and the agreement to
 * the Terms. It is one screen with the welcome, as the leaders' first runs
 * are, so nothing is asked twice. Providers headquartered in China are not
 * offered here: they stay off until turned on, with their own consent, in
 * Settings.
 */
export function FirstRunDisclosure({ copy }: { copy: ShortDisclosureCopy }) {
  const colors = useThemeColors();
  const [legalExpanded, setLegalExpanded] = useState(false);
  const notices = [{ id: 'ai', icon: Lightbulb, text: copy.summary }, ...PRIVACY_NOTICES];

  return (
    <View testID="first-run-disclosure" style={styles.root}>
      <View testID="hero-notices" style={styles.noticeList}>
        {notices.map(({ id, icon: Icon, text }) => (
          <View key={id} testID={`hero-notice-${id}`} style={styles.noticeRow}>
            <View
              style={styles.noticeIcon}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Icon size={NOTICE_ICON_SIZE} color={colors.textSecondary} />
            </View>
            <Text style={[styles.noticeText, { color: colors.textSecondary }]}>{text}</Text>
          </View>
        ))}
      </View>

      <Text testID="hero-legal-line" style={[styles.legalLine, { color: colors.textMuted }]}>
        By continuing, you agree to the{' '}
        <Text
          testID="hero-terms-link"
          variant="inline"
          accessibilityRole="link"
          accessibilityLabel="Read the terms of use"
          onPress={() => void openWebContentPage(TERMS_OF_USE_PATH)}
          style={[styles.legalLink, { color: colors.textSecondary }]}
        >
          Terms of Use
        </Text>{' '}
        and acknowledge the{' '}
        <Text
          testID="hero-privacy-link"
          variant="inline"
          accessibilityRole="link"
          accessibilityLabel="Read the privacy policy"
          onPress={() => void openWebContentPage(PRIVACY_POLICY_PATH)}
          style={[styles.legalLink, { color: colors.textSecondary }]}
        >
          Privacy Policy
        </Text>
        .
      </Text>

      <View style={styles.secondaryLinks}>
        <PressableBox
          testID="disclosure-dpdp-notice-link"
          onPress={() => void openWebContentPage(INDIA_DPDP_NOTICE_PATH)}
          accessibilityRole="link"
          accessibilityLabel="Read the India DPDP notice"
          style={styles.secondaryLink}
        >
          <Text style={[styles.secondaryLinkText, styles.legalLink, { color: colors.textMuted }]}>
            India DPDP notice
          </Text>
        </PressableBox>
        <PressableBox
          testID="disclosure-details-toggle"
          onPress={() => setLegalExpanded((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={copy.detailsLabel}
          accessibilityState={{ expanded: legalExpanded }}
          style={[styles.secondaryLink, styles.detailsToggle]}
        >
          <Text style={[styles.secondaryLinkText, { color: colors.textMuted }]}>
            {copy.detailsLabel}
          </Text>
          {legalExpanded ? (
            <ChevronUp size={16} color={colors.textMuted} />
          ) : (
            <ChevronDown size={16} color={colors.textMuted} />
          )}
        </PressableBox>
      </View>

      {legalExpanded ? (
        <View
          testID="disclosure-legal-detail"
          style={[
            styles.legalBox,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.legalText, { color: colors.textSecondary }]}>
            {copy.article50_1}
          </Text>
          <Text style={[styles.legalText, { color: colors.textMuted }]}>{copy.sourceUrl}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    alignSelf: 'stretch',
  },
  noticeList: {
    gap: spacing.lg,
    marginBottom: spacing.xl,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  noticeIcon: {
    width: NOTICE_ICON_SIZE,
    height: typeScale.headline * 1.4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeText: {
    flex: 1,
    fontSize: typeScale.headline,
    lineHeight: Math.round(typeScale.headline * 1.4),
    textAlign: 'left',
  },
  legalLine: {
    fontSize: typeScale.callout,
    lineHeight: 22,
    textAlign: 'center',
  },
  legalLink: {
    textDecorationLine: 'underline',
  },
  secondaryLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 20,
    marginBottom: spacing.sm,
  },
  secondaryLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  secondaryLinkText: {
    fontSize: typeScale.footnote,
  },
  detailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legalBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: spacing.lg,
    gap: 8,
  },
  legalText: {
    fontSize: typeScale.caption,
    lineHeight: 18,
  },
});
