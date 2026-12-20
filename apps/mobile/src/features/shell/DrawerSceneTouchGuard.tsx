import { useCallback, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { DrawerContentComponentProps } from 'expo-router/drawer';
import { isDrawerOpen } from './drawerGestures';

type DrawerState = DrawerContentComponentProps['state'];

interface DrawerSceneTouchGuardProps {
  navigation: { getState: () => unknown };
  usesPersistentDrawer: boolean;
  children: ReactNode;
}

/**
 * The drawer's overlay only takes touches once the opening slide is past 5
 * percent, so a tap aimed at a sidebar row in those first frames reached the
 * screen underneath (the composer's model chip opened its picker under the
 * open sidebar). From the moment the drawer is told to open, the screen
 * swallows new touches; the drawer state is read when the touch starts, not
 * from the last render.
 */
export function DrawerSceneTouchGuard({
  navigation,
  usesPersistentDrawer,
  children,
}: DrawerSceneTouchGuardProps) {
  const blocksTouch = useCallback(
    () => !usesPersistentDrawer && isDrawerOpen(navigation.getState() as DrawerState),
    [navigation, usesPersistentDrawer],
  );

  return (
    <View
      style={styles.fill}
      onStartShouldSetResponderCapture={blocksTouch}
      onMoveShouldSetResponderCapture={blocksTouch}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
