import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import type { MobileChatAppMode } from '@/src/features/chat/store/appModeStore';
import { CLOUD_CODE_SCREEN_TITLE } from '@/src/features/cloud-code/presentation';
import { isShownInMode } from '@/src/features/shell/destinationScope';
import { AGE_SETTING_LABEL, AGE_SETTING_ROUTE } from '@/src/features/settings/ageSettingValue';
import { FEEDBACK_SCREEN_TITLE } from '@/src/features/feedback/presentation';
import { DEVICE_INTEGRATIONS_SCREEN_TITLE } from '@/src/features/integrations/presentation';
import {
  ACCENT_COLOR_SCREEN_TITLE,
  ACCOUNT_SCREEN_TITLE,
  CUSTOMIZE_SCREEN_TITLE,
  DATA_CONTROLS_SCREEN_TITLE,
  ACCOUNT_DETAILS_SCREEN_TITLE,
  GENERAL_SCREEN_TITLE,
  MEDIA_SCREEN_TITLE,
  NOTIFICATIONS_SCREEN_TITLE,
  PRIVACY_SCREEN_TITLE,
  PROFILE_SCREEN_TITLE,
  SAFETY_SCREEN_TITLE,
  SECURITY_LOGIN_SCREEN_TITLE,
  SHARED_LINKS_SCREEN_TITLE,
  SUBSCRIPTION_SCREEN_TITLE,
  TIME_AND_FOCUS_SCREEN_TITLE,
  USAGE_SCREEN_TITLE,
  WORKSPACE_SCREEN_TITLE,
} from '@/src/features/settings/screenTitles';
import type { MobileGlobalSearchResult } from './mobileGlobalSearch';

/** Where a page sits now: a row on the Settings home ('Settings') or inside the page that holds it. */
export type SettingsHomeSection =
  'Settings' | 'Account' | 'Customize' | 'General' | 'Data controls' | 'Help';

export interface MobileDestination {
  route: string;
  title: string;
  section: string;
  keywords: readonly string[];
  settingsSection?: SettingsHomeSection;
  /** The same screen is already listed under Go to; Settings search alone offers this route. */
  settingsSearchOnly?: boolean;
}

export interface SettingsPageSearchResult {
  route: string;
  title: string;
  settingsSection: SettingsHomeSection;
}

export const MOBILE_DESTINATIONS: readonly MobileDestination[] = [
  {
    route: '/(app)/chats',
    title: 'Chats',
    section: 'Go to',
    keywords: ['history', 'conversations'],
  },
  { route: '/(app)/(tabs)/projects', title: 'Projects', section: 'Go to', keywords: ['folders'] },
  {
    route: '/(app)/library',
    title: 'Library',
    section: 'Go to',
    keywords: ['images', 'generated'],
  },
  {
    route: '/(app)/artifacts',
    title: 'Artifacts',
    section: 'Go to',
    keywords: ['documents', 'code'],
  },
  {
    route: '/(app)/schedules',
    title: 'Scheduled tasks',
    section: 'Go to',
    keywords: ['schedules', 'automations', 'recurring'],
  },
  { route: '/(app)/tasks', title: 'Tasks', section: 'Go to', keywords: ['work', 'runs'] },
  {
    route: '/(app)/cloud-code',
    title: `${CLOUD_CODE_SCREEN_TITLE} sessions`,
    section: 'Go to',
    keywords: [
      'code',
      'repository',
      'agi code',
      'remote',
      'computer',
      'pair',
      'desktop',
      'devices',
    ],
  },
  {
    route: '/(app)/connectors',
    title: 'Connectors',
    section: 'Go to',
    keywords: ['integrations', 'apps', 'mcp'],
  },
  { route: '/(app)/skills', title: 'Skills', section: 'Go to', keywords: ['plugins'] },
  {
    route: '/(app)/customize',
    title: CUSTOMIZE_SCREEN_TITLE,
    section: 'Go to',
    keywords: ['personality'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/plugins',
    title: 'Plugins',
    section: 'Go to',
    keywords: ['marketplace', 'extensions'],
  },
  {
    route: '/(app)/agents',
    title: 'Agents',
    section: 'Go to',
    keywords: ['gpts', 'assistants', 'custom'],
  },
  {
    route: '/(app)/sites',
    title: 'Sites',
    section: 'Go to',
    keywords: ['publish', 'published sites', 'artifacts', 'apps'],
  },
  { route: '/(app)/models', title: 'Models', section: 'Go to', keywords: ['model picker'] },
  {
    route: '/(app)/notifications',
    title: 'Notifications',
    section: 'Go to',
    keywords: ['inbox', 'alerts'],
  },
  {
    route: '/(app)/support',
    title: 'Help and support',
    section: 'Go to',
    keywords: ['ticket', 'contact'],
  },
  { route: '/(app)/settings', title: 'Settings', section: 'Settings', keywords: ['preferences'] },
  {
    route: '/(app)/settings/account',
    title: ACCOUNT_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['profile photo', 'name', 'avatar', 'picture'],
    settingsSection: 'Settings',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/profile',
    title: PROFILE_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['name', 'avatar', 'picture'],
    settingsSection: 'Settings',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/cloud-account',
    title: ACCOUNT_DETAILS_SCREEN_TITLE,
    section: 'Settings',
    // The page was titled "Email" until mobile/VQ-9; people still search for it so.
    keywords: ['email', 'address', 'sessions'],
    settingsSection: 'Account',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/cloud-billing',
    title: SUBSCRIPTION_SCREEN_TITLE,
    section: 'Settings',
    keywords: NATIVE_PURCHASES_AVAILABLE
      ? ['plan', 'subscription', 'payment', 'credits']
      : ['plan', 'subscription'],
    settingsSection: 'Account',
  },
  {
    route: '/(app)/settings/cloud-usage',
    title: USAGE_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['limits', 'credits', 'tokens'],
    settingsSection: 'Account',
  },
  {
    route: AGE_SETTING_ROUTE,
    title: AGE_SETTING_LABEL,
    section: 'Settings',
    keywords: ['age', 'adult'],
    settingsSection: 'Account',
  },
  {
    route: '/(app)/settings/workspace',
    title: WORKSPACE_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['team', 'members', 'roles', 'invite'],
    settingsSection: 'Account',
  },
  {
    route: '/(app)/settings/personalization',
    title: 'Personalization',
    section: 'Settings',
    keywords: ['custom instructions', 'name', 'style'],
    settingsSection: 'Customize',
  },
  {
    route: '/(app)/settings/memory',
    title: 'Memory',
    section: 'Settings',
    keywords: ['remember', 'saved memories', 'forget'],
    settingsSection: 'Customize',
  },
  {
    route: '/(app)/settings/capabilities',
    title: 'Capabilities',
    section: 'Settings',
    keywords: ['web search', 'code', 'images', 'tools'],
    settingsSection: 'Customize',
  },
  {
    route: '/(app)/settings/integrations',
    title: DEVICE_INTEGRATIONS_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['calendar', 'contacts', 'reminders', 'apple'],
    settingsSection: 'Customize',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/media',
    title: MEDIA_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['image', 'images', 'image generation'],
    settingsSection: 'Customize',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/reflect',
    title: 'Reflect',
    section: 'Settings',
    keywords: ['recap', 'monthly'],
    settingsSection: 'Customize',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/cloud-connectors',
    title: 'Connectors',
    section: 'Settings',
    keywords: ['integrations', 'apps', 'mcp'],
    settingsSection: 'Customize',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/general',
    title: GENERAL_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['language', 'startup', 'haptics', 'haptic feedback'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/appearance',
    title: 'Appearance',
    section: 'Settings',
    keywords: ['theme', 'dark mode', 'text size'],
    settingsSection: 'General',
  },
  {
    route: '/(app)/settings/accent-color',
    title: ACCENT_COLOR_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['accent', 'colour', 'color'],
    settingsSection: 'General',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/widget-setup',
    title: 'Quick Access',
    section: 'Settings',
    keywords: ['widget', 'shortcut', 'home screen'],
    settingsSection: 'General',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/time-and-focus',
    title: TIME_AND_FOCUS_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['quiet hours', 'focus', 'breaks', 'wellbeing'],
    settingsSection: 'General',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/permissions',
    title: 'Permissions',
    section: 'Settings',
    keywords: ['camera', 'microphone', 'photos', 'location', 'contacts'],
    settingsSection: 'General',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/notifications',
    title: NOTIFICATIONS_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['push', 'alerts'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/voice',
    title: 'Voice',
    section: 'Settings',
    keywords: ['speech', 'read aloud', 'dictation', 'voice input', 'microphone'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/voice-language',
    title: 'Voice language',
    section: 'Settings',
    keywords: ['dictation', 'speech language'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/safety-security',
    title: SAFETY_SCREEN_TITLE,
    section: 'Settings',
    keywords: [
      'safety & security',
      'app lock',
      'face id',
      'biometric',
      'sensitive content',
      'content filter',
    ],
    settingsSection: 'Settings',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/account-security',
    title: SECURITY_LOGIN_SCREEN_TITLE,
    section: 'Settings',
    keywords: [
      'account security',
      'password',
      'two-factor',
      'mfa',
      'passkey',
      'sessions',
      'sign in',
      'log out',
    ],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/code',
    title: `${CLOUD_CODE_SCREEN_TITLE} settings`,
    section: 'Settings',
    keywords: [
      'wrap',
      'wrap long lines',
      'wrap lines',
      'long lines',
      'diff',
      'code blocks',
      'coding',
    ],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/storage',
    title: 'Storage',
    section: 'Settings',
    keywords: ['cache', 'space'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/data-controls',
    title: DATA_CONTROLS_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['export', 'delete', 'delete account', 'training'],
    settingsSection: 'Settings',
  },
  {
    route: '/(app)/settings/cloud-privacy',
    title: PRIVACY_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['privacy center', 'data use', 'chat privacy'],
    settingsSection: 'Data controls',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/settings/archived-chats',
    title: 'Archived chats',
    section: 'Settings',
    keywords: ['archive'],
    settingsSection: 'Data controls',
  },
  {
    route: '/(app)/settings/shared-links',
    title: SHARED_LINKS_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['share', 'links'],
    settingsSection: 'Data controls',
  },
  {
    route: '/(app)/feedback',
    title: FEEDBACK_SCREEN_TITLE,
    section: 'Settings',
    keywords: ['report a problem', 'bug', 'feedback', 'issue'],
    settingsSection: 'Help',
    settingsSearchOnly: true,
  },
  {
    route: '/(app)/about',
    title: 'About',
    section: 'Settings',
    keywords: ['version', 'legal', 'licenses', 'terms', 'privacy policy'],
    settingsSection: 'Help',
  },
];

function matchingDestinations(query: string, appMode: MobileChatAppMode): MobileDestination[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [];
  return MOBILE_DESTINATIONS.filter(
    (destination) =>
      isShownInMode(destination.route, appMode) &&
      (destination.title.toLocaleLowerCase().includes(needle) ||
        destination.keywords.some((keyword) => keyword.includes(needle))),
  );
}

export function searchMobileDestinations(
  query: string,
  appMode: MobileChatAppMode,
): MobileGlobalSearchResult[] {
  return matchingDestinations(query, appMode)
    .filter((destination) => !destination.settingsSearchOnly)
    .map((destination) => ({
      id: destination.route,
      title: destination.title,
      subtitle: destination.section,
      targetId: destination.route,
    }));
}

function matchRank(destination: MobileDestination, needle: string): number {
  const title = destination.title.toLocaleLowerCase();
  if (title.startsWith(needle)) return 0;
  const wholeWord = new RegExp(
    `(^|[^\\p{L}\\p{N}])${escapeRegExp(needle)}($|[^\\p{L}\\p{N}])`,
    'u',
  );
  if (wholeWord.test(title) || destination.keywords.some((keyword) => wholeWord.test(keyword))) {
    return 1;
  }
  return 2;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function searchSettingsPages(
  query: string,
  appMode: MobileChatAppMode,
): SettingsPageSearchResult[] {
  const needle = query.trim().toLocaleLowerCase();
  return matchingDestinations(query, appMode)
    .flatMap((destination) =>
      destination.settingsSection
        ? [
            {
              rank: matchRank(destination, needle),
              page: {
                route: destination.route,
                title: destination.title,
                settingsSection: destination.settingsSection,
              },
            },
          ]
        : [],
    )
    .sort((a, b) => a.rank - b.rank)
    .map(({ page }) => page);
}
