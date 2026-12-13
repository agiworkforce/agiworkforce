import { useCallback, useMemo, useState } from 'react';
import { Modal, View, ScrollView, StyleSheet } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import { Switch } from '@/components/ui/Switch';
import { useThemeColors, elevation } from '@/src/ui/theme';
import { dialogPadding, typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import {
  FORM_SHEET_ORIENTATIONS,
  useSheetPresentation,
} from '@/src/shared/layout/sheetPresentation';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { API_URL } from '@/lib/constants';
import type { ChineseHqProviderId, ShortDisclosureCopy } from '@agiworkforce/compliance';

export const PRIVACY_POLICY_URL = 'https://agiworkforce.com/privacy';
export const INDIA_DPDP_NOTICE_URL = 'https://agiworkforce.com/privacy/india';
export const TERMS_OF_USE_URL = new URL('/terms', API_URL).toString();

export const PROVIDER_TOGGLE_TEST_ID_PREFIX = 'disclosure-provider-toggle-';

const PROVIDER_SECTION_TITLE = 'China-headquartered providers';
const PROVIDER_SECTION_BODY =
  'Used only in AGI Cloud. Each stays off until you turn it on, here or later in Settings, Privacy.';

const PRIVACY_NOTICE_TITLE = 'What we collect';
const PRIVACY_NOTICE_BODY = [
  'Local Mode: your chats stay on this device, encrypted.',
  'AGI Cloud: your name, email, the messages you send, photos or files you attach and a device identifier go to AGI Cloud and the model provider.',
  'We never use your chats to track you across other apps or websites.',
].join('\n\n');

interface Props {
  visible: boolean;
  copy: ShortDisclosureCopy;
  onAccept: (acceptedProviderIds: readonly ChineseHqProviderId[]) => void;
  onDecline: () => void;
}

export function FirstRunDisclosureModal({ visible, copy, onAccept, onDecline }: Props) {
  const colors = useThemeColors();
  const presentation = useSheetPresentation();
  const formSheet = presentation.kind === 'form' ? presentation : null;
  const [legalExpanded, setLegalExpanded] = useState(false);
  const [providerOptIns, setProviderOptIns] = useState<
    Partial<Record<ChineseHqProviderId, boolean>>
  >(() =>
    Object.fromEntries(copy.chineseHqProviderRows.map((row) => [row.id, row.defaultEnabled])),
  );

  const acceptedProviderIds = useMemo(
    () => copy.chineseHqProviderRows.filter((row) => providerOptIns[row.id]).map((row) => row.id),
    [copy.chineseHqProviderRows, providerOptIns],
  );

  const handleAccept = useCallback(() => {
    onAccept(acceptedProviderIds);
  }, [acceptedProviderIds, onAccept]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={formSheet ? 'fade' : 'slide'}
      supportedOrientations={formSheet ? FORM_SHEET_ORIENTATIONS : undefined}
      statusBarTranslucent
      accessibilityViewIsModal
      onRequestClose={onDecline}
    >
      <View
        style={[
          formSheet ? [styles.formScrim, { padding: formSheet.margin }] : styles.scrim,
          { backgroundColor: colors.scrim },
        ]}
      >
        <View
          testID="disclosure-sheet"
          style={[
            formSheet
              ? {
                  width: formSheet.width,
                  maxHeight: formSheet.maxHeight,
                  borderRadius: formSheet.borderRadius,
                  overflow: 'hidden',
                  backgroundColor: colors.surfaceBase,
                  ...elevation.e4,
                }
              : [
                  styles.sheet,
                  {
                    backgroundColor: colors.surfaceBase,
                    ...elevation.e4,
                    shadowOffset: { width: 0, height: -elevation.e4.shadowOffset.height },
                  },
                ],
          ]}
        >
          {/* A form sheet cannot be dragged, so it shows no grabber. */}
          {formSheet ? null : (
            <View style={[styles.handle, { backgroundColor: colors.neutralBorder }]} />
          )}

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
              {copy.title}
            </Text>

            <Text style={[styles.summary, { color: colors.textSecondary }]}>{copy.summary}</Text>

            <View
              testID="disclosure-privacy-card"
              style={[
                styles.privacyCard,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Text
                style={[styles.privacyTitle, { color: colors.textPrimary }]}
                accessibilityRole="header"
              >
                {PRIVACY_NOTICE_TITLE}
              </Text>
              <Text style={[styles.privacyBody, { color: colors.textSecondary }]}>
                {PRIVACY_NOTICE_BODY}
              </Text>
              <View testID="disclosure-legal-links" style={styles.legalLinks}>
                <PressableBox
                  testID="disclosure-privacy-policy-link"
                  onPress={() => void openWebContentPage(PRIVACY_POLICY_URL)}
                  accessibilityRole="link"
                  accessibilityLabel="Read the AGI privacy policy"
                  style={styles.legalLink}
                >
                  <Text style={[styles.privacyLink, { color: colors.teal }]}>Privacy Policy</Text>
                </PressableBox>
                <PressableBox
                  testID="disclosure-terms-link"
                  onPress={() => void openWebContentPage(TERMS_OF_USE_URL)}
                  accessibilityRole="link"
                  accessibilityLabel="Read the AGI terms of use"
                  style={styles.legalLink}
                >
                  <Text style={[styles.privacyLink, { color: colors.teal }]}>Terms of Use</Text>
                </PressableBox>
                <PressableBox
                  testID="disclosure-dpdp-notice-link"
                  onPress={() => void openWebContentPage(INDIA_DPDP_NOTICE_URL)}
                  accessibilityRole="link"
                  accessibilityLabel="Read the India DPDP notice"
                  style={styles.legalLink}
                >
                  <Text style={[styles.privacyLink, { color: colors.teal }]}>
                    India DPDP notice
                  </Text>
                </PressableBox>
              </View>
            </View>

            {copy.chineseHqProviderRows.length > 0 && (
              <View
                testID="disclosure-provider-consent-card"
                style={[
                  styles.privacyCard,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Text
                  style={[styles.privacyTitle, { color: colors.textPrimary }]}
                  accessibilityRole="header"
                >
                  {PROVIDER_SECTION_TITLE}
                </Text>
                <Text style={[styles.privacyBody, { color: colors.textSecondary }]}>
                  {PROVIDER_SECTION_BODY}
                </Text>
                {copy.chineseHqProviderRows.map((row) => (
                  <View key={row.id} style={styles.providerRow}>
                    <Text style={[styles.providerLabel, { color: colors.textPrimary }]}>
                      {row.displayName}
                    </Text>
                    <Switch
                      testID={`${PROVIDER_TOGGLE_TEST_ID_PREFIX}${row.id}`}
                      value={providerOptIns[row.id] === true}
                      onValueChange={(next) =>
                        setProviderOptIns((current) => ({ ...current, [row.id]: next }))
                      }
                      accessibilityLabel={`Route conversations through ${row.displayName}`}
                    />
                  </View>
                ))}
              </View>
            )}

            <PressableBox
              testID="disclosure-details-toggle"
              onPress={() => setLegalExpanded((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={copy.detailsLabel}
              accessibilityState={{ expanded: legalExpanded }}
              style={styles.legalToggle}
            >
              <Text style={[styles.legalToggleText, { color: colors.teal }]}>
                {copy.detailsLabel}
              </Text>
              {legalExpanded ? (
                <ChevronUp size={16} color={colors.teal} />
              ) : (
                <ChevronDown size={16} color={colors.teal} />
              )}
            </PressableBox>

            {legalExpanded && (
              <View
                style={[
                  styles.legalBox,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.legalText, { color: colors.textMuted }]}>
                  {copy.article50_1}
                </Text>
                <Text style={[styles.legalSource, { color: colors.teal }]}>{copy.sourceUrl}</Text>
              </View>
            )}
          </ScrollView>

          <View
            style={[
              styles.actions,
              formSheet ? styles.formActions : null,
              { borderTopColor: colors.border },
            ]}
          >
            <PressableBox
              testID="disclosure-accept-btn"
              onPress={handleAccept}
              accessibilityRole="button"
              accessibilityLabel={copy.acceptLabel}
              style={[styles.acceptBtn, { backgroundColor: colors.teal }]}
            >
              <Text style={[styles.acceptBtnText, { color: colors.accentText }]}>
                {copy.acceptLabel}
              </Text>
            </PressableBox>
            <PressableBox
              testID="disclosure-decline-btn"
              onPress={onDecline}
              accessibilityRole="button"
              accessibilityLabel={copy.declineLabel}
              style={styles.declineBtn}
            >
              <Text style={[styles.declineBtnText, { color: colors.textMuted }]}>
                {copy.declineLabel}
              </Text>
            </PressableBox>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  formScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    ...contentColumn('reading'),
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 4,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingHorizontal: dialogPadding,
    paddingTop: 16,
    paddingBottom: 8,
  },
  title: {
    fontSize: typeScale.title2,
    fontWeight: '700',
    marginBottom: 16,
    letterSpacing: 0,
  },
  summary: {
    fontSize: typeScale.body,
    lineHeight: 22,
    marginBottom: 16,
  },
  privacyCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
    gap: 8,
  },
  privacyTitle: {
    fontSize: typeScale.subhead,
    fontWeight: '600',
  },
  privacyBody: {
    fontSize: typeScale.footnote,
    lineHeight: 19,
  },
  privacyLink: {
    fontSize: typeScale.footnote,
    fontWeight: '500',
    textDecorationLine: 'underline',
  },
  legalLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 20,
  },
  legalLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 40,
  },
  providerLabel: {
    flex: 1,
    fontSize: typeScale.subhead,
  },
  legalToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    minHeight: 44,
    marginBottom: 8,
  },
  legalToggleText: {
    fontSize: typeScale.footnote,
    fontWeight: '500',
  },
  legalBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
    gap: 8,
  },
  legalText: {
    fontSize: typeScale.caption,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  legalSource: {
    fontSize: typeScale.caption,
  },
  actions: {
    paddingHorizontal: dialogPadding,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    gap: 8,
  },
  formActions: {
    paddingBottom: 20,
  },
  acceptBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  acceptBtnText: {
    fontWeight: '600',
    fontSize: typeScale.callout,
  },
  declineBtn: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  declineBtnText: {
    fontSize: typeScale.subhead,
  },
});
