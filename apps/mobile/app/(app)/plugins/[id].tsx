import { useLocalSearchParams } from 'expo-router';
import { PluginDetailScreen } from '@/src/features/plugins';

// The drawer keeps this screen mounted: without the key, the next plugin shows
// the last one's details until its own answer arrives.
export default function PluginDetailRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <PluginDetailScreen key={id} />;
}
