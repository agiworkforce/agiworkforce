import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import type { ShortDisclosureCopy } from '@agiworkforce/compliance';
import { PressableBox } from '@/components/ui/PressableBox';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { EntryAgreement, EntryInlineLink, EntryNote, useEntryColors } from '@/src/ui/entry';

export const INDIA_DPDP_NOTICE_PATH = '/privacy/india';

const DATA_NOTICES: readonly { id: string; title: string; text: string }[] = [
  {
    id: 'local',
    title: 'On this device',
    text: 'Your chats stay on this device, encrypted.',
  },
  {
    id: 'cloud',
    title: 'AGI Cloud',
    text: 'Your name, email, the messages you send, photos or files you attach and a device identifier go to AGI Cloud and the model provider.',
  },
  {
    id: 'tracking',
    title: 'No tracking',
    text: 'We never use your chats to track you across other apps or websites.',
  },
];

/**
 * The first-use notice at the foot of the welcome card: the EU AI Act Article 50 statement that
 * this is an AI and the agreement to the Terms, always in view, with what each mode collects one
 * tap away. Providers headquartered in China are not offered here: they stay off until turned on,
 * with their own consent, in Settings.
 */
export function FirstRunDisclosure({ copy }: { copy: ShortDisclosureCopy }) {
  const colors = useEntryColors();
  const [expanded, setExpanded] = useState(false);
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <View testID="first-run-disclosure">
      <EntryNote testID="hero-notice-ai">{copy.summary}</EntryNote>
      <EntryAgreement testID="hero-legal-line" linkTestID="hero" style={styles.agreement} />
      <PressableBox
        testID="disclosure-details-toggle"
        accessibilityRole="button"
        accessibilityLabel="Your data and this notice"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((value) => !value)}
        style={styles.toggle}
      >
        <EntryNote style={{ color: colors.ink }}>Your data and this notice</EntryNote>
        <Chevron size={16} color={colors.ink} />
      </PressableBox>
      {expanded ? (
        <View testID="hero-notices" style={styles.details}>
          {DATA_NOTICES.map(({ id, title, text }) => (
            <Detail key={id} testID={`hero-notice-${id}`} title={title} text={text} />
          ))}
          <Detail
            testID="disclosure-legal-detail"
            title={copy.detailsLabel}
            text={copy.article50_1}
            source={copy.sourceUrl}
          />
          <EntryNote>
            <EntryInlineLink
              testID="disclosure-dpdp-notice-link"
              label="Read the India DPDP notice"
              onPress={() => void openWebContentPage(INDIA_DPDP_NOTICE_PATH)}
            >
              India DPDP notice
            </EntryInlineLink>
          </EntryNote>
        </View>
      ) : null}
    </View>
  );
}

function Detail({
  testID,
  title,
  text,
  source,
}: {
  testID: string;
  title: string;
  text: string;
  source?: string;
}) {
  const colors = useEntryColors();
  return (
    <View testID={testID}>
      <EntryNote style={[styles.detailTitle, { color: colors.ink }]}>{title}</EntryNote>
      <EntryNote>{text}</EntryNote>
      {source ? <EntryNote>{source}</EntryNote> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  agreement: { marginTop: 8 },
  toggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  details: { gap: 12, paddingBottom: 8 },
  detailTitle: { fontWeight: '600' },
});
