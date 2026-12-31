import { Tabs } from 'expo-router';
import { SceneStatusBar } from '@/src/ui/SceneStatusBar';
import { TimeFocusReminder } from '@/src/features/settings/notifications/TimeFocusReminder';

export default function TabsLayout() {
  return (
    <>
      <TimeFocusReminder />
      <Tabs
        tabBar={() => null}
        screenLayout={({ children }) => <SceneStatusBar>{children}</SceneStatusBar>}
        screenOptions={{
          headerShown: false,
          tabBarStyle: { display: 'none' },
        }}
      >
        {/* Back ends at the first tab, so a redirect here gives the chat home a dead Back. */}
        <Tabs.Screen name="chat" />
        <Tabs.Screen name="projects" />
        <Tabs.Screen name="index" options={{ href: null }} />
      </Tabs>
    </>
  );
}
