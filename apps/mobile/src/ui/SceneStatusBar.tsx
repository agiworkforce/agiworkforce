import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { Screen, ScreenContainer } from 'react-native-screens';
import { useTheme } from '@/src/ui/theme';

type StatusBarText = 'light' | 'dark';

const SetSceneStatusBar = createContext<((style: StatusBarText | null) => void) | null>(null);

/**
 * iOS takes the status bar style from the page's native screen, which outranks
 * `StatusBar`. Left alone that screen follows the phone's appearance, so the
 * clock vanished when the app's theme differed from it. Each page mounts one
 * empty native screen that asks for the app's theme, or for what the page set.
 */
export function SceneStatusBar({ children }: { children: ReactNode }) {
  const { statusBarStyle } = useTheme();
  const [pageStyle, setPageStyle] = useState<StatusBarText | null>(null);
  return (
    <SetSceneStatusBar.Provider value={setPageStyle}>
      {Platform.OS === 'ios' ? (
        <ScreenContainer style={styles.owner} pointerEvents="none">
          <Screen activityState={2} statusBarStyle={pageStyle ?? statusBarStyle} />
        </ScreenContainer>
      ) : null}
      {children}
    </SetSceneStatusBar.Provider>
  );
}

/** Replaces the theme's style for the page this is called in, until null or unmount. */
export function useSceneStatusBar(style: StatusBarText | null): void {
  const setPageStyle = useContext(SetSceneStatusBar);
  useEffect(() => {
    setPageStyle?.(style);
    return () => setPageStyle?.(null);
  }, [setPageStyle, style]);
}

const styles = StyleSheet.create({
  owner: { position: 'absolute', width: 0, height: 0 },
});
