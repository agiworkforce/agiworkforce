import { LoadingIndicator } from '@/components/ui/LoadingIndicator';
/**
 * ReportFlagButton: per-turn in-app report/flag control.
 *
 * Google Play GenAI policy requires a report/flag mechanism on every
 * assistant turn. This button renders as a small flag icon below assistant
 * messages and opens a modal for category selection + optional support email.
 *
 * Reports are submitted to the server trust-and-safety intake route (see
 * services/contentReport.ts), with an on-device copy kept as an offline / Local
 * Mode fallback. The confirmation reports the outcome the service actually
 * produced (ReportDelivery), it must never read as "submitted" for a report
 * that never left the phone.
 *
 * Usage: rendered inside MessageBubble for assistant turns (text, image or
 * video) and in the Library viewer. ReportSheet is the same sheet without the
 * flag trigger, for surfaces that open it from their own control.
 */
import { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { PressableBox } from '@/components/ui/PressableBox';
import { Flag, X } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useThemeColors } from '@/src/ui/theme';
import { dialogPadding, typeScale } from '@/src/ui/theme/tokens';
import { keyboardAvoidingBehavior } from '@/src/features/chat/chrome/keyboardSafeComposer';
import { FULL_SCREEN_TOUCH_TARGET } from '@/src/features/chat/chrome/fullScreenChrome';
import { PageSheetSafeArea } from '@/src/features/chat/components/ModalSafeArea';
import {
  openSupportEmail,
  resumeQueuedContentReports,
  saveContentReport,
  sendStoredContentReport,
  type ContentReport,
  type ReportAsset,
  type ReportCategory,
  type ReportDelivery,
  type ReportSubject,
  type SharedReportItem,
} from '@/services/contentReport';
import {
  CONTENT_REPORT_CATEGORIES,
  CONTENT_REPORT_NOTE_MAX_CHARS,
  type ContentReportCategory,
} from '@agiworkforce/cloud-contracts';

const CATEGORY_LABELS: Readonly<Record<ContentReportCategory, string>> = {
  harmful: 'Harmful or dangerous',
  inaccurate: 'Inaccurate or misleading',
  offensive: 'Offensive or hateful',
  misinformation: 'Misinformation',
  privacy: 'Privacy concern',
  other: 'Other',
};

const CATEGORIES: ReadonlyArray<{ id: ReportCategory; label: string }> =
  CONTENT_REPORT_CATEGORIES.map((id) => ({ id, label: CATEGORY_LABELS[id] }));

type ShownDelivery = Exclude<ReportDelivery['kind'], 'email-unavailable'>;

const DELIVERY_BODY: Record<ShownDelivery, string> = {
  'submitted-to-server': 'Your report was sent to the AGI safety team for review.',
  'stored-on-device': 'Saved on this device. Nothing was sent.',
  'queued-for-upload': 'Saved on this device. It sends as soon as it can.',
  'email-composer-opened': 'Send the email in your mail app to reach the support team.',
};

const MAIL_UNAVAILABLE_NOTE =
  'The email could not be opened. No mail app is set up on this device.';

const DELIVERY_TITLE: Record<ShownDelivery, string> = {
  'submitted-to-server': 'Report submitted for review',
  'stored-on-device': 'Send this report to AGI?',
  'queued-for-upload': 'Report queued',
  'email-composer-opened': 'Report saved on this device',
};

interface SavedReport {
  report: ContentReport;
  delivery: ReportDelivery;
  mailUnavailable: boolean;
}

function isAwaitingSend(saved: SavedReport): boolean {
  if (saved.delivery.kind === 'stored-on-device') return true;
  return (
    saved.delivery.kind === 'email-unavailable' &&
    !saved.report.serverAcknowledged &&
    !saved.report.uploadConsented
  );
}

function shownDelivery(saved: SavedReport): ShownDelivery {
  if (isAwaitingSend(saved)) return 'stored-on-device';
  if (saved.delivery.kind !== 'email-unavailable') return saved.delivery.kind;
  if (saved.report.serverAcknowledged) return 'submitted-to-server';
  return 'queued-for-upload';
}

export interface ReportTarget {
  messageId: string;
  conversationId: string;
  contentExcerpt: string;
  asset?: ReportAsset;
  sharedItem?: SharedReportItem;
  subject?: ReportSubject;
}

interface ReportFlagButtonProps extends ReportTarget {
  title?: string;
}

function reportTitle(target: ReportTarget): string {
  if (target.sharedItem) return 'Report this item';
  if (target.asset) return `Report this ${target.asset.kind}`;
  return 'Report this response';
}

export function ReportFlagButton({ title, ...target }: ReportFlagButtonProps) {
  const colors = useThemeColors();
  const [visible, setVisible] = useState(false);
  const label = title ?? reportTitle(target);

  return (
    <>
      <PressableBox
        testID="report-flag-button"
        onPress={() => setVisible(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.flagBtn}
      >
        <Flag size={12} color={colors.textMuted} />
        <Text style={[styles.flagLabel, { color: colors.textMuted }]}>Report</Text>
      </PressableBox>
      <ReportSheet
        visible={visible}
        onClose={() => setVisible(false)}
        title={label}
        target={target}
      />
    </>
  );
}

export function ReportSheet({
  visible,
  onClose,
  title,
  target,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  target: ReportTarget;
}) {
  const colors = useThemeColors();
  const [selectedCategory, setSelectedCategory] = useState<ReportCategory | null>(null);

  useEffect(() => {
    resumeQueuedContentReports();
  }, []);

  const [userNote, setUserNote] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [saved, setSaved] = useState<SavedReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSaved(null);
    setSelectedCategory(null);
    setUserNote('');
    setSendEmail(false);
    setErrorMessage(null);
  }, [visible]);

  const handleClose = onClose;
  const awaitingSend = saved ? isAwaitingSend(saved) : false;

  const handleSubmit = useCallback(async () => {
    if (!selectedCategory) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      const result = await saveContentReport({
        ...target,
        category: selectedCategory,
        userNote,
        sendEmail,
      });
      setSaved({
        ...result,
        mailUnavailable:
          result.delivery.kind === 'email-unavailable' ||
          (sendEmail && result.delivery.kind !== 'email-composer-opened'),
      });
    } catch {
      setErrorMessage('Report could not be saved on this device. Free up space and try again.');
    } finally {
      setLoading(false);
    }
  }, [target, selectedCategory, userNote, sendEmail]);

  const handleSendStored = useCallback(async () => {
    if (!saved) return;
    setLoading(true);
    try {
      const delivery = await sendStoredContentReport(saved.report.id);
      setSaved({ ...saved, report: { ...saved.report, uploadConsented: true }, delivery });
    } catch {
      setErrorMessage('Report could not be sent. Email it instead.');
    } finally {
      setLoading(false);
    }
  }, [saved]);

  const handleEmailHandoff = useCallback(async () => {
    if (!saved) return;
    setLoading(true);
    const opened = await openSupportEmail(saved.report);
    setSaved(
      opened
        ? {
            report: { ...saved.report, emailHandoffOpened: true },
            delivery: { kind: 'email-composer-opened' },
            mailUnavailable: false,
          }
        : { ...saved, mailUnavailable: true },
    );
    setLoading(false);
  }, [saved]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      allowSwipeDismissal
      onRequestClose={handleClose}
      accessibilityViewIsModal
    >
      <PageSheetSafeArea
        testID="report-sheet-frame"
        style={[styles.frame, { backgroundColor: colors.surfaceElevated }]}
      >
        <KeyboardAvoidingView style={styles.frame} behavior={keyboardAvoidingBehavior('modal')}>
          <View style={[styles.sheet, { backgroundColor: colors.surfaceElevated }]}>
            <View style={styles.header}>
              <Text
                style={[styles.sheetTitle, styles.headerTitle, { color: colors.textPrimary }]}
                accessibilityRole="header"
              >
                {saved ? DELIVERY_TITLE[shownDelivery(saved)] : (title ?? reportTitle(target))}
              </Text>
              <PressableBox
                testID="report-sheet-close"
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}
              >
                <X size={20} color={colors.textSecondary} />
              </PressableBox>
            </View>
            {saved ? (
              <View style={styles.resultContainer}>
                <Text style={[styles.resultBody, { color: colors.textSecondary }]}>
                  {DELIVERY_BODY[shownDelivery(saved)]}
                </Text>
                {saved.mailUnavailable ? (
                  <Text style={[styles.resultBody, { color: colors.textSecondary }]}>
                    {MAIL_UNAVAILABLE_NOTE}
                  </Text>
                ) : null}
                {errorMessage && (
                  <Text
                    selectable
                    accessibilityRole="alert"
                    style={[styles.resultError, { color: colors.agentError }]}
                  >
                    {errorMessage}
                  </Text>
                )}
                {awaitingSend && (
                  <PressableBox
                    testID="report-send-stored-btn"
                    onPress={() => void handleSendStored()}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel="Send"
                    accessibilityState={{ disabled: loading }}
                    style={[styles.submitBtn, { backgroundColor: colors.teal }]}
                  >
                    {loading ? (
                      <LoadingIndicator size="small" />
                    ) : (
                      <Text style={[styles.submitBtnText, { color: colors.accentText }]}>Send</Text>
                    )}
                  </PressableBox>
                )}
                {awaitingSend ? (
                  <PressableBox
                    testID="report-email-handoff-btn"
                    onPress={() => void handleEmailHandoff()}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel="Email this report to support"
                    accessibilityState={{ disabled: loading }}
                    style={styles.cancelBtn}
                  >
                    <Text style={[styles.cancelBtnText, { color: colors.textSecondary }]}>
                      Email support instead
                    </Text>
                  </PressableBox>
                ) : saved.delivery.kind !== 'email-composer-opened' ? (
                  <PressableBox
                    testID="report-email-handoff-btn"
                    onPress={() => void handleEmailHandoff()}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityLabel="Email this report to support"
                    accessibilityState={{ disabled: loading }}
                    style={[styles.submitBtn, { backgroundColor: colors.teal }]}
                  >
                    {loading ? (
                      <LoadingIndicator size="small" />
                    ) : (
                      <Text style={[styles.submitBtnText, { color: colors.accentText }]}>
                        Email this report to support
                      </Text>
                    )}
                  </PressableBox>
                ) : null}
                <PressableBox
                  testID="report-close-btn"
                  onPress={handleClose}
                  accessibilityRole="button"
                  accessibilityLabel={awaitingSend ? 'Cancel' : 'Done'}
                  style={
                    saved.delivery.kind === 'email-composer-opened'
                      ? [styles.submitBtn, { backgroundColor: colors.teal }]
                      : styles.cancelBtn
                  }
                >
                  <Text
                    style={
                      saved.delivery.kind === 'email-composer-opened'
                        ? [styles.submitBtnText, { color: colors.accentText }]
                        : [styles.cancelBtnText, { color: colors.textMuted }]
                    }
                  >
                    {awaitingSend ? 'Cancel' : 'Done'}
                  </Text>
                </PressableBox>
              </View>
            ) : (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.formContent}
              >
                <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
                  Reports are saved on this device and sent to the AGI safety team for review when
                  you’re online.
                </Text>

                <View style={styles.categoryList}>
                  {CATEGORIES.map((cat) => (
                    <PressableBox
                      key={cat.id}
                      testID={`report-category-${cat.id}`}
                      onPress={() => setSelectedCategory(cat.id)}
                      accessibilityRole="button"
                      accessibilityLabel={cat.label}
                      accessibilityState={{ selected: selectedCategory === cat.id }}
                      style={[
                        styles.categoryRow,
                        {
                          borderColor: selectedCategory === cat.id ? colors.teal : colors.border,
                          backgroundColor:
                            selectedCategory === cat.id
                              ? colors.accentSurface
                              : colors.surfaceElevated,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.radio,
                          {
                            borderColor: selectedCategory === cat.id ? colors.teal : colors.border,
                            backgroundColor:
                              selectedCategory === cat.id ? colors.teal : colors.transparent,
                          },
                        ]}
                      />
                      <Text style={[styles.categoryLabel, { color: colors.textPrimary }]}>
                        {cat.label}
                      </Text>
                    </PressableBox>
                  ))}
                </View>

                <Text style={[styles.noteLabel, { color: colors.textSecondary }]}>
                  Additional details (optional)
                </Text>
                <TextInput
                  testID="report-note-input"
                  value={userNote}
                  onChangeText={setUserNote}
                  placeholder="Describe the issue..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  numberOfLines={3}
                  maxLength={CONTENT_REPORT_NOTE_MAX_CHARS}
                  style={[
                    styles.noteInput,
                    {
                      color: colors.textPrimary,
                      borderColor: colors.border,
                      backgroundColor: colors.inputSurface,
                    },
                  ]}
                  accessibilityLabel="Additional details about the issue"
                />

                <PressableBox
                  testID="report-email-toggle"
                  onPress={() => setSendEmail((v) => !v)}
                  accessibilityRole="button"
                  accessibilityLabel="Email this report to support"
                  accessibilityHint="Opens your mail app with the report filled in. You still choose to send it."
                  accessibilityState={{ selected: sendEmail }}
                  style={styles.emailRow}
                >
                  <View
                    style={[
                      styles.checkbox,
                      {
                        borderColor: sendEmail ? colors.teal : colors.border,
                        backgroundColor: sendEmail ? colors.teal : colors.transparent,
                      },
                    ]}
                  >
                    {sendEmail && (
                      <Text
                        style={{
                          color: colors.accentText,
                          fontSize: typeScale.caption,
                          fontWeight: '700',
                        }}
                      >
                        ✓
                      </Text>
                    )}
                  </View>
                  <View style={styles.emailCopy}>
                    <Text style={[styles.emailLabel, { color: colors.textSecondary }]}>
                      Email this report to support
                    </Text>
                    <Text style={[styles.emailCaption, { color: colors.textMuted }]}>
                      Opens your mail app with the report filled in.
                    </Text>
                  </View>
                </PressableBox>

                {errorMessage && (
                  <Text
                    selectable
                    accessibilityRole="alert"
                    style={{
                      color: colors.agentError,
                      fontSize: typeScale.footnote,
                      lineHeight: 18,
                      marginBottom: 12,
                    }}
                  >
                    {errorMessage}
                  </Text>
                )}

                {/* Save, "submit" would name a transmission that does not happen */}
                <PressableBox
                  testID="report-submit-btn"
                  onPress={handleSubmit}
                  disabled={!selectedCategory || loading}
                  accessibilityRole="button"
                  accessibilityLabel={loading ? 'Saving report' : 'Save report'}
                  accessibilityState={{ disabled: !selectedCategory || loading }}
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: selectedCategory && !loading ? colors.teal : colors.border,
                    },
                  ]}
                >
                  {loading ? (
                    <LoadingIndicator size="small" />
                  ) : (
                    <Text style={[styles.submitBtnText, { color: colors.accentText }]}>
                      Save report
                    </Text>
                  )}
                </PressableBox>

                <PressableBox
                  testID="report-cancel-btn"
                  onPress={handleClose}
                  accessibilityRole="button"
                  style={styles.cancelBtn}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textMuted }]}>Cancel</Text>
                </PressableBox>
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
      </PageSheetSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 2,
    opacity: 0.6,
  },
  flagLabel: {
    fontSize: typeScale.caption,
  },
  frame: {
    flex: 1,
  },
  sheet: {
    flex: 1,
    paddingHorizontal: dialogPadding,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    paddingBottom: 6,
  },
  headerTitle: {
    flex: 1,
    marginBottom: 0,
  },
  closeBtn: {
    width: FULL_SCREEN_TOUCH_TARGET,
    height: FULL_SCREEN_TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formContent: {
    paddingBottom: 40,
  },
  sheetTitle: {
    fontSize: typeScale.headline,
    fontWeight: '700',
    marginBottom: 6,
  },
  sheetSubtitle: {
    fontSize: typeScale.subhead,
    lineHeight: 20,
    marginBottom: 20,
  },
  categoryList: {
    gap: 8,
    marginBottom: 20,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  radio: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  categoryLabel: {
    fontSize: typeScale.body,
    flex: 1,
  },
  noteLabel: {
    fontSize: typeScale.footnote,
    marginBottom: 8,
  },
  noteInput: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    fontSize: typeScale.subhead,
    lineHeight: 20,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emailCopy: {
    flex: 1,
    gap: 2,
  },
  emailLabel: {
    fontSize: typeScale.subhead,
  },
  emailCaption: {
    fontSize: typeScale.caption,
    lineHeight: 16,
  },
  submitBtn: {
    borderRadius: 9999,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  submitBtnText: {
    fontWeight: '600',
    fontSize: typeScale.callout,
  },
  cancelBtn: {
    paddingVertical: 12,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: typeScale.subhead,
  },
  resultContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  resultError: {
    fontSize: typeScale.footnote,
    lineHeight: 18,
    marginBottom: 12,
    textAlign: 'center',
  },
  resultBody: {
    fontSize: typeScale.body,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
    marginTop: 8,
  },
});
