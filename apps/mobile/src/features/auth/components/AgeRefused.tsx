import { StyleSheet, View } from 'react-native';
import { ACCOUNT_AGE_REQUIREMENT_NOTICE, ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';
import {
  EntryBody,
  EntryButton,
  EntryCard,
  EntryHeading,
  EntryLinkButton,
  EntryPage,
} from '@/src/ui/entry';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { useLocalDataExport } from '@/src/features/settings/data-controls/useLocalDataExport';
import { useEraseDeviceData } from '@/src/features/settings/data-controls/useEraseDeviceData';

export const ACCOUNT_DATA_RIGHTS_PATH = '/privacy/requests';

type AgeRefusedProps = {
  scope: 'device' | 'account';
  threshold: number;
  signedIn: boolean;
  onSignOut: () => void;
  onDeviceDataErased?: () => void;
  onContinueLocal?: () => void;
};

function refusalNotice(threshold: number): string {
  return threshold === ACCOUNT_MINIMUM_AGE
    ? ACCOUNT_AGE_REQUIREMENT_NOTICE
    : `AGI is for people ${threshold} and older in your region.`;
}

function DeviceDataActions({ onErased }: { onErased: () => void }) {
  const { exporting, handleExport } = useLocalDataExport();
  const { isWiping, eraseDeviceData } = useEraseDeviceData(onErased);
  return (
    <>
      <EntryLinkButton
        testID="age-gate-refused-export"
        label={exporting ? 'Preparing export…' : 'Export this device’s data'}
        disabled={exporting || isWiping}
        onPress={() => void handleExport()}
      />
      <EntryLinkButton
        testID="age-gate-refused-erase"
        label={isWiping ? 'Erasing…' : 'Erase this device’s data'}
        disabled={exporting || isWiping}
        onPress={eraseDeviceData}
      />
    </>
  );
}

export function AgeRefused({
  scope,
  threshold,
  signedIn,
  onSignOut,
  onDeviceDataErased,
  onContinueLocal,
}: AgeRefusedProps) {
  return (
    <EntryPage testID="age-gate-refused">
      <EntryCard>
        <EntryHeading>Age requirement</EntryHeading>
        <EntryBody testID="age-gate-refusal" style={styles.lead}>
          {refusalNotice(threshold)}
        </EntryBody>
        <EntryBody style={styles.reason}>
          {scope === 'device'
            ? `This device recorded an age under ${threshold}. Only erasing AGI’s data on this device resets it.`
            : `This account gave an age under ${ACCOUNT_MINIMUM_AGE}, so AGI Cloud stays closed to it.`}
        </EntryBody>

        {signedIn ? (
          <EntryButton
            testID="age-gate-refused-sign-out-btn"
            label="Log out"
            onPress={onSignOut}
            style={styles.action}
          />
        ) : null}

        <View style={styles.asides}>
          {scope === 'device' && onDeviceDataErased ? (
            <DeviceDataActions onErased={onDeviceDataErased} />
          ) : null}
          {signedIn ? (
            <EntryLinkButton
              testID="age-gate-refused-account-data"
              label="Account data and deletion"
              onPress={() => void openWebContentPage(ACCOUNT_DATA_RIGHTS_PATH)}
            />
          ) : null}
          {onContinueLocal ? (
            <EntryLinkButton
              testID="age-gate-refused-continue-local"
              label="Continue in Local Mode"
              onPress={onContinueLocal}
            />
          ) : null}
        </View>
      </EntryCard>
    </EntryPage>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: 8 },
  reason: { marginTop: 12 },
  action: { marginTop: 24 },
  asides: { marginTop: 12 },
});
