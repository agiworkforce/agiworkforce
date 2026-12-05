'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/identity/client';
import {
  confirmNavigation,
  SettingsModal,
  SETTINGS_NAV_GROUP_CUSTOMIZE,
  SETTINGS_NAV_GROUP_DESKTOP,
  SETTINGS_NAV_GROUP_SETTINGS,
} from '@agiworkforce/ui';
import type { SettingsDataAdapter, SettingsNavGroupResolved } from '@agiworkforce/ui';
import {
  buildSettingsCustomConnectorHash,
  buildSettingsHash,
  parseSettingsHash,
  replaceSettingsHash,
  settingsHashForSection,
} from '@/features/directory';
import { ToolPermissionsPanel } from '@/features/connectors/components/ToolPermissionsPanel';
import { useConnectorsSettingsAdapter } from '@/features/connectors/hooks/useConnectorsSettingsAdapter';
import { useSkillsSettingsAdapter } from '@/features/skills/hooks/useSkillsSettingsAdapter';
import {
  canonicalWebSettingsSection,
  isWebSettingsPart,
  type WebSettingsHostedSection,
  type WebSettingsPane,
} from '../lib/web-settings-sections';
import {
  useScrollToSettingsPart,
  type SettingsPartRequest,
} from '../hooks/useScrollToSettingsPart';
import { DesktopSettingsSection, useDesktopHost } from '@/features/desktop-host';
import { ComputerUseSettings } from '@/features/desktop-host/components/ComputerUseSettings';
import { StorageSettings } from '@/features/desktop-host/components/StorageSettings';
import { BrowserPaneSettings } from '@/features/desktop-host/components/BrowserPaneSettings';
import { LocalMcpSettings } from '@/features/desktop-host/components/LocalMcpSettings';

import { GeneralPane } from '../sections/GeneralPane';
import { AppearanceSection } from '../sections/AppearanceSection';
import { AccountPane } from '../sections/AccountPane';
import { WellbeingPane } from '../sections/WellbeingPane';
import { SettingsPart } from './SettingsPart';
import { SafetySection } from '../sections/SafetySection';
import { PrivacySection } from '../sections/PrivacySection';
import { ArchivedChatsSection } from '../sections/ArchivedChatsSection';
import { DeletedChatsSection } from '../sections/DeletedChatsSection';
import { SharedLinksSection } from '../sections/SharedLinksSection';
import { BillingSection } from '../sections/BillingSection';
import { UsageSection } from '../sections/UsageSection';
import { CapabilitiesSection } from '../sections/CapabilitiesSection';
import { PersonalizationSection } from '../sections/PersonalizationSection';
import { NotificationsSection } from '../sections/NotificationsSection';
import { HelpSection } from '../sections/HelpSection';
import { SlackSection } from '../sections/SlackSection';
import { SettingsSectionNavigationProvider } from './SettingsSectionLink';
import { CapabilityDeniedNotice } from './CapabilityDeniedNotice';
import { useCapabilityDecision } from '@agiworkforce/unified-chat';
import { loadOnboardingSeed } from '@/features/onboarding/lib/onboarding-preferences';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_GROUPS,
  settingsPartFromPath,
  settingsSectionFromPath,
} from './web-settings-navigation';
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
  [SETTINGS_NAV_GROUP_SETTINGS]: 'nav.groupSettings',
  [SETTINGS_NAV_GROUP_CUSTOMIZE]: 'nav.groupCustomize',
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
  const partFromPath = settingsPartFromPath(pathname);

  const [activeSection, setActiveSection] = useState<string>(
    sectionFromPath ?? canonicalWebSettingsSection(initialSection),
  );
  const partRequests = useRef(0);
  const requestPart = useCallback((requested: string | null): SettingsPartRequest | null => {
    if (!requested || !isWebSettingsPart(requested)) return null;
    partRequests.current += 1;
    return { part: requested, id: partRequests.current };
  }, []);
  const [partRequest, setPartRequest] = useState<SettingsPartRequest | null>(() =>
    requestPart(partFromPath ?? initialSection),
  );

  useEffect(() => {
    if (sectionFromPath) {
      setActiveSection(sectionFromPath);
      setPartRequest(requestPart(partFromPath));
    } else if (open) {
      setActiveSection(canonicalWebSettingsSection(initialSection));
      setPartRequest(requestPart(initialSection));
    }
  }, [open, initialSection, sectionFromPath, partFromPath, requestPart]);

  useScrollToSettingsPart(open, activeSection, partRequest);

  const handleSectionChange = useCallback(
    (requested: string) => {
      const key = canonicalWebSettingsSection(requested);
      setActiveSection(key);
      setPartRequest(requestPart(requested));
      const next = settingsHashForSection(key, window.location.hash);
      if (next !== null) replaceSettingsHash(next);
    },
    [requestPart],
  );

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
      : buildSettingsHash(SETTINGS_SECTION_CONNECTORS);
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

  const skills = useSkillsSettingsAdapter({ open, activeSection, authedHeaders });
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
    general: <GeneralPane />,
    appearance: <AppearanceSection />,
    account: <AccountPane open={open} active={open && activeSection === 'account'} />,
    safety: <SafetySection />,
    // Retire privacy intents on close, before the dialog's exit animation ends.
    privacy: open ? <PrivacySection /> : <></>,
    archived: open ? <ArchivedChatsSection /> : <></>,
    'deleted-chats': open ? <DeletedChatsSection /> : <></>,
    'shared-links': <SharedLinksSection />,
    billing: <BillingSection />,
    usage: <UsageSection />,
    capabilities: <CapabilitiesSection />,
    personalization: <PersonalizationSection />,
    notifications: <NotificationsSection />,
    wellbeing: <WellbeingPane active={open && activeSection === 'wellbeing'} />,
    help: <HelpSection />,
    // connectors / skills / plugins fall through to adapter-driven built-in panels
  };

  // The Slack app is a part of Connectors. The shell builds the directory
  // itself, so the part goes above it, where the directory's length cannot bury
  // it. It has its own plan line, so a plan without Connectors still reaches
  // it; only the custom connector form, which stands in for the whole pane,
  // hides it.
  const sectionHeader = customConnectorOpen
    ? undefined
    : {
        [SETTINGS_SECTION_CONNECTORS]: (
          <div className="mb-8 border-b border-border pb-8">
            <SettingsPart part="slack" divided={false}>
              <SlackSection active={open && activeSection === SETTINGS_SECTION_CONNECTORS} />
            </SettingsPart>
          </div>
        ),
      };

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
          activeSection={activeSection}
          onSectionChange={handleSectionChange}
          sectionContent={sectionContent}
          sectionHeader={sectionHeader}
          navGroups={navGroups}
          adapter={adapter}
          directoryAdapter={connectors.directoryAdapter}
          directoryHeaderActions={connectors.directoryHeaderActions}
          navBadges={connectors.navBadges}
          openCustomConnector={customConnectorOpen}
          onCustomConnectorOpenChange={changeCustomConnectorOpen}
          workRole={workRole}
        />
        <ToolPermissionsPanel
          connector={connectors.toolPermissionsConnector}
          open={connectors.toolPermissionsConnector !== null}
          onOpenChange={(next) => {
            if (!next) connectors.setToolPermissionsConnectorId(null);
          }}
        />
        <SkillEditorDialog {...skills.skillEditorProps} />
      </SettingsSectionNavigationProvider>
    </Suspense>
  );
}
