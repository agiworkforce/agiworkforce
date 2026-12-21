import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import {
  Brain,
  CalendarDays,
  History,
  Images,
  Sparkles,
  Zap,
  type LucideIcon,
} from 'lucide-react-native';

import { FEATURES } from '@/lib/v1FeatureFlags';
import { DEVICE_INTEGRATIONS_SCREEN_TITLE } from '@/src/features/integrations/presentation';
import { SettingsGroup, SettingsRow } from '@/src/features/settings/Common';
import { MEDIA_SCREEN_TITLE } from '@/src/features/settings/screenTitles';
import { useImageModelChoosable } from '@/src/features/settings/media/useImageModelChoosable';
import { useOpenCloudRoute } from '@/src/features/settings/useOpenCloudRoute';

export interface CustomizeSettingsRow {
  key: string;
  label: string;
  icon: LucideIcon;
  route: string;
  cloud?: boolean;
}

export function customizeSettingsRows(options: {
  isCloud: boolean;
  connectors: boolean;
  media: boolean;
}): CustomizeSettingsRow[] {
  return [
    {
      key: 'personalization',
      label: 'Personalization',
      icon: Sparkles,
      route: '/(app)/settings/personalization',
    },
    { key: 'memory', label: 'Memory', icon: Brain, route: '/(app)/settings/memory' },
    {
      key: 'capabilities',
      label: 'Capabilities',
      icon: Zap,
      route: '/(app)/settings/capabilities',
    },
    ...(options.connectors
      ? [
          {
            key: 'integrations',
            label: DEVICE_INTEGRATIONS_SCREEN_TITLE,
            icon: CalendarDays,
            route: '/(app)/settings/integrations',
          },
        ]
      : []),
    ...(options.media
      ? [{ key: 'media', label: MEDIA_SCREEN_TITLE, icon: Images, route: '/(app)/settings/media' }]
      : []),
    ...(options.isCloud
      ? [
          {
            key: 'reflect',
            label: 'Reflect',
            icon: History,
            route: '/(app)/settings/reflect',
            cloud: true,
          },
        ]
      : []),
  ];
}

/** The settings that shape the assistant. They work without an account; Reflect needs one. */
export function CustomizeSettingsRows({ isCloud }: { isCloud: boolean }) {
  const router = useRouter();
  const openCloudRoute = useOpenCloudRoute();
  const imageModelChoosable = useImageModelChoosable();
  const rows = useMemo(
    () =>
      customizeSettingsRows({
        isCloud,
        connectors: FEATURES.connectors,
        media: FEATURES.imageGen && imageModelChoosable,
      }),
    [imageModelChoosable, isCloud],
  );

  return (
    <SettingsGroup>
      {rows.map((row, index) => (
        <SettingsRow
          key={row.key}
          label={row.label}
          icon={row.icon}
          isLast={index === rows.length - 1}
          onPress={
            row.cloud
              ? openCloudRoute(row.route as Parameters<typeof openCloudRoute>[0])
              : () => router.push(row.route as Parameters<typeof router.push>[0])
          }
        />
      ))}
    </SettingsGroup>
  );
}
