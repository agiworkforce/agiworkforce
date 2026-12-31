import { Platform } from 'react-native';
import { Redirect } from 'expo-router';
import ReminderReviewScreen from '@/src/features/reminders';

/** The page writes to Apple Reminders. Elsewhere a reminder is asked for in a chat. */
export default function ReminderReviewRoute() {
  if (Platform.OS !== 'ios') return <Redirect href={{ pathname: '/(app)/(tabs)/chat' as const }} />;
  return <ReminderReviewScreen />;
}
