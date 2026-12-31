import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSceneStatusBar } from './SceneStatusBar';

/**
 * Light status bar text for a page that is dark in both themes, while it is in
 * front and reaches the status bar: under a service notice it does not, and the
 * bar keeps the theme's text.
 */
export function DarkPageStatusBar() {
  const isFocused = useIsFocused();
  const underStatusBar = useSafeAreaInsets().top > 0;
  const light = isFocused && underStatusBar;
  useSceneStatusBar(light ? 'light' : null);
  return light ? <StatusBar style="light" /> : null;
}
