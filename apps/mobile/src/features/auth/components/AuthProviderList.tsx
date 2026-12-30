import { StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import Svg, { Path } from 'react-native-svg';
import type { AuthProvider, AuthProviderId } from '@agiworkforce/client-runtime';
import {
  agiEntryRadii,
  agiProviderBrandColors,
  agiProviderMarks,
} from '@agiworkforce/design-tokens';
import { useTheme } from '@/src/ui/theme';
import { EntryOutlineButton, useEntryColors } from '@/src/ui/entry';

const MARK_SIZE = 20;
const APPLE_BUTTON_HEIGHT = 48;

function ProviderMark({ provider }: { provider: AuthProviderId }) {
  const { ink } = useEntryColors();
  return (
    <Svg width={MARK_SIZE} height={MARK_SIZE} viewBox="0 0 24 24">
      {agiProviderMarks[provider].map(({ fill, d }) => (
        <Path key={d} fill={fill === 'ink' ? ink : agiProviderBrandColors[fill]} d={d} />
      ))}
    </Svg>
  );
}

/** The provider buttons of the sign-in and the create-account form. */
export function AuthProviderList({
  form,
  providers,
  pending,
  busy,
  onApple,
  onProvider,
}: {
  form: 'sign-in' | 'sign-up';
  providers: readonly AuthProvider[];
  pending: AuthProviderId | null;
  busy: boolean;
  onApple: () => void;
  onProvider: (provider: AuthProviderId) => void;
}) {
  const { isDark } = useTheme();
  return (
    <>
      {providers.map((provider) =>
        provider.id === 'apple' ? (
          <View
            key={provider.id}
            testID={`mobile-${form}-apple`}
            pointerEvents={busy ? 'none' : 'auto'}
            style={{ opacity: busy ? 0.6 : 1 }}
          >
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={
                isDark
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.WHITE_OUTLINE
              }
              cornerRadius={agiEntryRadii.control}
              style={styles.apple}
              onPress={onApple}
            />
          </View>
        ) : (
          <EntryOutlineButton
            key={provider.id}
            testID={`mobile-${form}-${provider.id}`}
            label={pending === provider.id ? 'Opening…' : `Continue with ${provider.label}`}
            icon={<ProviderMark provider={provider.id} />}
            disabled={busy}
            onPress={() => onProvider(provider.id)}
          />
        ),
      )}
    </>
  );
}

const styles = StyleSheet.create({
  apple: { height: APPLE_BUTTON_HEIGHT, width: '100%' },
});
