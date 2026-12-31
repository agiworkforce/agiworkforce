import { Platform, StyleSheet } from 'react-native';
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Screen, ScreenContainer } from 'react-native-screens';

/**
 * Light status bar text for a page that is dark in both themes, while it is in
 * front and reaches the status bar: under a service notice it does not, and the
 * bar keeps the theme's text. iOS takes the style from the nearest native screen,
 * which outranks `StatusBar` there, so the page also mounts an empty screen.
 */
export function DarkPageStatusBar() {
  const isFocused = useIsFocused();
  const underStatusBar = useSafeAreaInsets().top > 0;
  const light = isFocused && underStatusBar;
  return (
    <>
      {light ? <StatusBar style="light" /> : null}
      {Platform.OS === 'ios' ? (
        <ScreenContainer style={styles.statusBarOwner} pointerEvents="none">
          <Screen activityState={2} statusBarStyle={light ? 'light' : 'auto'} />
        </ScreenContainer>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  statusBarOwner: { position: 'absolute', width: 0, height: 0 },
});
