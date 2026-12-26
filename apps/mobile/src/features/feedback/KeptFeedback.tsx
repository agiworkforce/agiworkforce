import { useSyncExternalStore } from 'react';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { FEEDBACK_REPORT_MAX_AGE_DAYS } from '@agiworkforce/cloud-contracts';
import { PressableBox as Pressable } from '@/components/ui/PressableBox';
import { Text } from '@/components/ui/Text';
import {
  deleteKeptFeedback,
  forgetFeedbackNotes,
  sendRefusedFeedbackAgain,
  shownFeedback,
  subscribeFeedbackQueue,
  type QueuedFeedback,
} from '@/services/feedbackQueue';
import { useTheme } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

interface TextButtonProps {
  label: string;
  onPress: () => void;
  color: string;
}

function TextButton({ label, onPress, color }: TextButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ minHeight: 44, justifyContent: 'center', paddingEnd: 16 }}
    >
      <Text style={{ color, fontSize: typeScale.footnote, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function RefusedReport({ report }: { report: QueuedFeedback }) {
  const { colors } = useTheme();
  const { t } = useTranslation(['settings']);
  const { message, report_id: reportId } = report.body;
  const askToDelete = () =>
    Alert.alert(t('settings:feedbackReport.deleteTitle'), t('settings:feedbackReport.deleteBody'), [
      { text: t('settings:feedbackReport.cancel'), style: 'cancel' },
      {
        text: t('settings:feedbackReport.delete'),
        style: 'destructive',
        onPress: () => deleteKeptFeedback(reportId),
      },
    ]);
  return (
    <View
      style={{
        gap: 6,
        paddingHorizontal: 14,
        paddingTop: 12,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
      }}
    >
      <Text style={{ color: colors.textMuted, fontSize: typeScale.footnote, lineHeight: 18 }}>
        {t('settings:feedbackReport.keptRefused')}
      </Text>
      <Text selectable style={{ color: colors.textPrimary, fontSize: typeScale.subhead }}>
        {message}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <TextButton
          label={t('settings:feedbackReport.sendAgain')}
          onPress={() => void sendRefusedFeedbackAgain(reportId)}
          color={colors.textPrimary}
        />
        <TextButton
          label={t('settings:feedbackReport.delete')}
          onPress={askToDelete}
          color={colors.agentError}
        />
      </View>
    </View>
  );
}

/** What became of reports written earlier: waiting, not accepted, or gone. */
export function KeptFeedback() {
  const { colors } = useTheme();
  const { t, i18n } = useTranslation(['settings']);
  const { waiting, refused, notes } = useSyncExternalStore(subscribeFeedbackQueue, shownFeedback);
  const muted = { color: colors.textMuted, fontSize: typeScale.footnote, lineHeight: 18 } as const;
  const [firstNote] = notes;
  return (
    <>
      {waiting ? <Text style={muted}>{t('settings:feedbackReport.waiting')}</Text> : null}
      {firstNote ? (
        <View>
          {notes.map(({ reportId, writtenAt, note }) => {
            const date = new Date(writtenAt).toLocaleDateString(i18n.language, {
              dateStyle: 'medium',
            });
            return (
              <Text key={reportId} style={muted}>
                {note === 'expired'
                  ? t('settings:feedbackReport.expired', {
                      date,
                      days: FEEDBACK_REPORT_MAX_AGE_DAYS,
                    })
                  : t('settings:feedbackReport.sentWithoutPicture', { date })}
              </Text>
            );
          })}
          <TextButton
            label={t('settings:feedbackReport.noteSeen')}
            onPress={() => forgetFeedbackNotes(firstNote.ownerId)}
            color={colors.textPrimary}
          />
        </View>
      ) : null}
      {refused.map((report) => (
        <RefusedReport key={report.body.report_id} report={report} />
      ))}
    </>
  );
}
