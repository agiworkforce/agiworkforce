import { useLocalSearchParams } from 'expo-router';
import { SkillDetailScreen } from '@/src/features/skills/SkillDetailScreen';

// The drawer keeps this screen mounted: without the key, the next skill shows
// the last one's text and its "Turned on" switch until its own answer arrives.
export default function SkillDetailRoute() {
  const { name } = useLocalSearchParams<{ name?: string }>();
  return <SkillDetailScreen key={name} />;
}
