'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/identity/client';
import { confirmNavigation, SettingsModal, SETTINGS_NAV_GROUP_DESKTOP } from '@agiworkforce/ui';
import type {
  SettingsDataAdapter,
  SettingsModalProps,
  SettingsNavGroupResolved,
} from '@agiworkforce/ui';
import {
  buildSettingsCustomConnectorHash,
  buildSettingsHash,
  parseSettingsHash,
  replaceSettingsHash,
  settingsHashForSection,
} from '@/features/directory';
import { useConnectorsSettingsAdapter } from '@/features/connectors/hooks/useConnectorsSettingsAdapter';
import { useSkillsSettingsAdapter } from '@/features/skills/hooks/useSkillsSettingsAdapter';
import {
  canonicalWebSettingsSection,
  WEB_SETTINGS_MERGED_BLOCKS,
  webSettingsBlocksFor,
  webPluginsFilterFor,
  webSectionForPluginsFilter,
  webSettingsPaneFor,
  WEB_SETTINGS_PLUGINS_PANE,
  type WebSettingsHostedSection,
  type WebSettingsPane,
} from '../lib/web-settings-sections';
import { DesktopSettingsSection, useDesktopHost } from '@/features/desktop-host';
import { ComputerUseSettings } from '@/features/desktop-host/components/ComputerUseSettings';
import { StorageSettings } from '@/features/desktop-host/components/StorageSettings';
import { BrowserPaneSettings } from '@/features/desktop-host/components/BrowserPaneSettings';
import { LocalMcpSettings } from '@/features/desktop-host/components/LocalMcpSettings';

import { GeneralSection } from '../sections/GeneralSection';
import { AppearanceSection } from '../sections/AppearanceSection';
import { AccountSection } from '../sections/AccountSection';
import { TeamSection } from '../sections/TeamSection';
import { WorkspaceConsolePointer } from '../sections/WorkspaceConsolePointer';
import { SecuritySection } from '../sections/SecuritySection';
import { SafetySection } from '../sections/SafetySection';
import { PrivacySection } from '../sections/PrivacySection';
import { ArchivedChatsSection } from '../sections/ArchivedChatsSection';
import { DeletedChatsSection } from '../sections/DeletedChatsSection';
import { SharedLinksSection } from '../sections/SharedLinksSection';
import { BillingSection } from '../sections/BillingSection';
import { UsageSection } from '../sections/UsageSection';
import { ReferralsSection } from '../sections/ReferralsSection';
import { CapabilitiesSection } from '../sections/CapabilitiesSection';
import { PersonalizationSection } from '../sections/PersonalizationSection';
import { NotificationsSection } from '../sections/NotificationsSection';
import { VoiceSection } from '../sections/VoiceSection';
import { ReflectSection } from '../sections/ReflectSection';
import { TimeFocusSection } from '../sections/TimeFocusSection';
import { HelpSection } from '../sections/HelpSection';
import { SlackSection } from '../sections/SlackSection';
import { KeyboardShortcutsPane } from '@/features/chat/components/dialogs/KeyboardShortcutsDialog';
import { KEYBOARD_SHORTCUT_DOCS } from '@/features/chat/hooks/use-keyboard-shortcuts';
import { SettingsSectionNavigationProvider } from './SettingsSectionLink';
import { CapabilityDeniedNotice } from './CapabilityDeniedNotice';
import { useCapabilityDecision } from '@agiworkforce/unified-chat';
import { loadOnboardingSeed } from '@/features/onboarding/lib/onboarding-preferences';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_GROUPS,
  foldNavBadges,
  pluginPacksMaturityLabel,
  settingsSectionFromPath,
  WEB_SETTINGS_SECTION_LABELS,
} from './web-settings-navigation';
import { MergedSettingsPane } from './MergedSettingsPane';
import { SkillEditorDialog } from '@features/skills/components/SkillEditorDialog';

export { SETTINGS_CONNECTORS } from '@/features/connectors/hooks/useConnectorsSettingsAdapter';

// ---------------------------------------------------------------------------
// Skeleton shown while a section is still hydrating
// ---------------------------------------------------------------------------

function SectionSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-6">
      <div className="h-6 w-48 rounded-compact bg-foreground/10" />
      <div className="h-4 w-80 rounded-compact bg-foreground/[0.07]" />
      <div className="h-40 w-full rounded-xl bg-foreground/[0.07]" />
    </div>
  );
}

const SETTINGS_SECTION_CONNECTORS = 'connectors';

const NAV_GROUP_LABEL_KEYS: Record<string, string> = {
  [SETTINGS_NAV_GROUP_DESKTOP]: 'nav.groupDesktop',
};

const ELECTRON_ONLY_SECTIONS: ReadonlySet<string> = new Set<WebSettingsHostedSection>([
  'computer-use',
  'browser-pane',
  'local-mcp',
  'storage',
]);

function hostedNavGroups(
  groups: SettingsNavGroupResolved[],
  electronHost: boolean,
): SettingsNavGroupResolved[] {
  if (electronHost) return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => !ELECTRON_ONLY_SECTIONS.has(item.key)),
  }));
}

function translateNavGroups(
  groups: SettingsNavGroupResolved[],
  t: (key: string, options: { defaultValue: string }) => string,
): SettingsNavGroupResolved[] {
  return groups.map((group) => ({
    ...group,
    ...(group.label
      ? {
          label: t(NAV_GROUP_LABEL_KEYS[group.label] ?? group.label, { defaultValue: group.label }),
        }
      : {}),
    items: group.items.map((item) => ({
      ...item,
      label: t(`nav.${item.key}`, { defaultValue: item.label }),
    })),
  }));
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface WebSettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WebSettingsModal({
  open,
  onClose,
  initialSection = 'general',
}: WebSettingsModalProps) {
  const pathname = usePathname();
  const host = useDesktopHost();
  const { t } = useTranslation('settings');
  const electronHost = host?.shell === 'electron';
  const navGroups = useMemo(
    () =>
      translateNavGroups(
        host ? hostedNavGroups(HOSTED_SETTINGS_NAV_GROUPS, electronHost) : WEB_SETTINGS_NAV_GROUPS,
        t,
      ),
    [host, electronHost, t],
  );

  const sectionFromPath = settingsSectionFromPath(pathname);

  const [activeSection, setActiveSection] = useState<string>(
    sectionFromPath ?? canonicalWebSettingsSection(initialSection),
  );

  useEffect(() => {
    if (sectionFromPath) {
      setActiveSection(sectionFromPath);
    } else if (open) {
      setActiveSection(canonicalWebSettingsSection(initialSection));
    }
  }, [open, initialSection, sectionFromPath]);

  const paneSection = webSettingsPaneFor(activeSection);
  const pluginsFilter = webPluginsFilterFor(activeSection);
  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;

  const handleSectionChange = useCallback((requested: string) => {
    const key = canonicalWebSettingsSection(requested);
    setActiveSection(key);
    const next = settingsHashForSection(key, window.location.hash);
    if (next !== null) replaceSettingsHash(next);
  }, []);

  const handleSectionLink = useCallback(
    (key: string) => confirmNavigation(() => handleSectionChange(key)),
    [handleSectionChange],
  );

  const [customConnectorOpen, setCustomConnectorOpen] = useState(false);

  useEffect(() => {
    const sync = () => {
      const route = parseSettingsHash(window.location.hash);
      setCustomConnectorOpen(route?.section === SETTINGS_SECTION_CONNECTORS && route.custom);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const handleCustomConnectorOpenChange = useCallback((next: boolean) => {
    setCustomConnectorOpen(next);
    const hash = next
      ? buildSettingsCustomConnectorHash()
      : buildSettingsHash(
          webSettingsPaneFor(activeSectionRef.current) === WEB_SETTINGS_PLUGINS_PANE
            ? activeSectionRef.current
            : SETTINGS_SECTION_CONNECTORS,
        );
    if (hash && window.location.hash !== hash) replaceSettingsHash(hash);
  }, []);

  // The `__session` cookie is a short-lived JWT that only a document request
  // can refresh through Clerk's handshake redirect. A fetch that relies on it
  // alone starts 401ing as soon as it goes stale, so mint a fresh token the
  // way the chat sync client does and send it explicitly.
  const { getToken } = useSession();
  const authedHeaders = useCallback(
    async (base?: Record<string, string>): Promise<Record<string, string>> => {
      const token = await getToken();
      return { ...base, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    },
    [getToken],
  );

  const skills = useSkillsSettingsAdapter({ open, activeSection: paneSection, authedHeaders });
  const openCustomConnector = useCallback(
    () => handleCustomConnectorOpenChange(true),
    [handleCustomConnectorOpenChange],
  );
  const connectors = useConnectorsSettingsAdapter({
    open,
    authedHeaders,
    onOpenCustomConnector: openCustomConnector,
    directorySkillActions: skills.directorySkillActions,
  });
  const { clearCustomConnectorPreset } = connectors;
  const changeCustomConnectorOpen = useCallback(
    (next: boolean) => {
      clearCustomConnectorPreset();
      handleCustomConnectorOpenChange(next);
    },
    [clearCustomConnectorPreset, handleCustomConnectorOpenChange],
  );

  const adapter: SettingsDataAdapter = connectors.adapter;
  const navBadges = useMemo(() => foldNavBadges(connectors.navBadges), [connectors.navBadges]);
  const directoryHub = useMemo<NonNullable<SettingsModalProps['directoryHub']>>(() => {
    const packsMaturityLabel = pluginPacksMaturityLabel();
    return {
      filter: pluginsFilter,
      onFilterChange: (filter) => handleSectionChange(webSectionForPluginsFilter(filter)),
      ...(packsMaturityLabel ? { packsMaturityLabel } : {}),
    };
  }, [pluginsFilter, handleSectionChange]);
  const skillsDecision = useCapabilityDecision('canUseSkills');
  const pluginsDecision = useCapabilityDecision('canUsePlugins');

  const sectionContent: Record<WebSettingsPane, React.ReactNode> &
    Partial<
      Record<WebSettingsHostedSection | 'connectors' | 'skills' | 'plugins', React.ReactNode>
    > = {
    ...(host ? { desktop: <DesktopSettingsSection /> } : {}),
    ...(electronHost ? { 'computer-use': <ComputerUseSettings /> } : {}),
    ...(electronHost ? { 'browser-pane': <BrowserPaneSettings /> } : {}),
    ...(electronHost ? { 'local-mcp': <LocalMcpSettings /> } : {}),
    ...(electronHost ? { storage: <StorageSettings /> } : {}),
    ...(connectors.planPane ? { connectors: connectors.planPane } : {}),
    ...(skillsDecision?.allowed === false && skillsDecision.reason
      ? { skills: <CapabilityDeniedNotice reason={skillsDecision.reason} /> }
      : {}),
    ...(pluginsDecision?.allowed === false && pluginsDecision.reason
      ? { plugins: <CapabilityDeniedNotice reason={pluginsDecision.reason} /> }
      : {}),
    general: <GeneralSection />,
    appearance: <AppearanceSection />,
    account: (
      <AccountSection
        emailEditorActive={open && paneSection === 'account'}
        deletionActionsActive={open && paneSection === 'account'}
      />
    ),
    team: (
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <WorkspaceConsolePointer />
        <TeamSection active={open && paneSection === 'team'} />
      </div>
    ),
    security: (
      <SecuritySection
        deviceSignInActive={open && paneSection === 'account'}
        twoFactorActive={open && paneSection === 'account'}
        passwordEditorActive={open}
        signInMethodsActive={open && paneSection === 'account'}
      />
    ),
    safety: <SafetySection />,
    // Retire privacy intents on close, before the dialog's exit animation ends.
    privacy: open ? <PrivacySection /> : <></>,
    archived: open ? <ArchivedChatsSection /> : <></>,
    'deleted-chats': open ? <DeletedChatsSection /> : <></>,
    'shared-links': <SharedLinksSection />,
    billing: <BillingSection />,
    usage: <UsageSection />,
    referrals: <ReferralsSection />,
    capabilities: <CapabilitiesSection />,
    personalization: <PersonalizationSection />,
    notifications: <NotificationsSection />,
    voice: <VoiceSection />,
    keyboard: <KeyboardShortcutsPane shortcuts={KEYBOARD_SHORTCUT_DOCS} />,
    reflect: <ReflectSection active={open && paneSection === 'time-focus'} />,
    'time-focus': <TimeFocusSection />,
    slack: <SlackSection active={open && paneSection === 'slack'} />,
    help: <HelpSection />,
    // connectors / skills / plugins fall through to adapter-driven built-in panels
  };

  const paneContent: Partial<Record<string, React.ReactNode>> = { ...sectionContent };
  for (const pane of new Set(Object.values(WEB_SETTINGS_MERGED_BLOCKS))) {
    paneContent[pane] = (
      <MergedSettingsPane
        focusKey={activeSection}
        blocks={webSettingsBlocksFor(pane).map((key) => ({
          key,
          label: t(`nav.${key}`, { defaultValue: WEB_SETTINGS_SECTION_LABELS[key] ?? key }),
          content: sectionContent[key],
        }))}
      />
    );
  }

  const [workRole, setWorkRole] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadOnboardingSeed()
      .then((seed) => {
        if (!cancelled) setWorkRole(seed.workDescription || null);
      })
      .catch(() => {
        if (!cancelled) setWorkRole(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Suspense fallback={<SectionSkeleton />}>
      <SettingsSectionNavigationProvider onNavigate={handleSectionLink} onExit={onClose}>
        <SettingsModal
          open={open}
          onClose={onClose}
          activeSection={paneSection}
          onSectionChange={handleSectionChange}
          sectionContent={paneContent}
          navGroups={navGroups}
          adapter={adapter}
          directoryAdapter={connectors.directoryAdapter}
          directoryHeaderActions={connectors.directoryHeaderActions}
          navBadges={navBadges}
          openCustomConnector={customConnectorOpen}
          onCustomConnectorOpenChange={changeCustomConnectorOpen}
          directoryHub={directoryHub}
          workRole={workRole}
        />
        <SkillEditorDialog {...skills.skillEditorProps} />
      </SettingsSectionNavigationProvider>
    </Suspense>
  );
}
