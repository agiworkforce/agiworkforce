'use client';

import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { usePathname } from 'next/navigation';
import { useSession } from '@/lib/identity/client';
import {
  confirmNavigation,
  SettingsModal,
  SETTINGS_NAV_GROUP_CUSTOMIZE,
  SETTINGS_NAV_GROUP_DESKTOP,
  SETTINGS_NAV_GROUP_SETTINGS,
} from '@agiworkforce/ui';
import type {
  DirectorySectionKey,
  SettingsDataAdapter,
  SettingsNavBadge,
  SettingsNavGroupResolved,
} from '@agiworkforce/ui';
import {
  buildSettingsCustomConnectorHash,
  buildSettingsHash,
  parseSettingsHash,
  replaceSettingsHash,
  settingsHashNow,
  settingsHashForSection,
} from '@/features/directory';
import { LifeBuoy } from 'lucide-react';
import { PluginsPane } from '@/features/directory/components/PluginsPane';
import { useConnectorsSettingsAdapter } from '@/features/connectors/hooks/useConnectorsSettingsAdapter';
import { useSkillsSettingsAdapter } from '@/features/skills/hooks/useSkillsSettingsAdapter';
import {
  addressedWebSettingsSection,
  canonicalWebSettingsSection,
  isSamePane,
  pluginsFilterFor,
  webSettingsAnchorFor,
  webSettingsPaneFor,
  WEB_SETTINGS_STACKED_SECTIONS,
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
import { StackedSettingsPane, type StackedSettingsSection } from './StackedSettingsPane';
import { CapabilityDeniedNotice } from './CapabilityDeniedNotice';
import { PreferenceSyncNoticeHolder } from './SettingsPreferenceRow';
import { useCapabilityDecision } from '@agiworkforce/unified-chat';
import { loadOnboardingSeed } from '@/features/onboarding/lib/onboarding-preferences';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_GROUPS,
  STACKED_SECTION_HEADINGS,
  settingsSectionFromPath,
  webSettingsSectionLabel,
} from './web-settings-navigation';
import { isSettingsRowId, settingsRowName } from '../lib/settings-rows';
import { SkillEditorDialog } from '@features/skills/components/SkillEditorDialog';

export { SETTINGS_CONNECTORS } from '@/features/connectors/hooks/useConnectorsSettingsAdapter';

// ---------------------------------------------------------------------------
// Skeleton shown while a section is still hydrating
// ---------------------------------------------------------------------------

function SectionSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-6">
      <div className="h-6 w-48 rounded-compact bg-muted" />
      <div className="h-4 w-80 rounded-compact bg-foreground/[0.07]" />
      <div className="h-40 w-full rounded-xl bg-foreground/[0.07]" />
    </div>
  );
}

const SETTINGS_SECTION_CONNECTORS = 'connectors';
const PLUGINS_PANE = 'plugins';

/** Sections that do something the moment they open, so they wait for the person to ask or address them. */
const DEFERRED_SECTIONS: ReadonlySet<string> = new Set(['referrals', 'reflect']);

const NAV_GROUP_LABEL_KEYS: Record<string, string> = {
  [SETTINGS_NAV_GROUP_SETTINGS]: 'nav.groupSettings',
  [SETTINGS_NAV_GROUP_CUSTOMIZE]: 'nav.groupCustomize',
  [SETTINGS_NAV_GROUP_DESKTOP]: 'nav.groupDesktop',
  'Account and billing': 'nav.groupAccount',
  'Workspace and add-ons': 'nav.groupAddons',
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
      ...(item.fields
        ? {
            // A setting or a stacked section is found by the name it is shown under,
            // in the reader's language, and still by its English name.
            fields: item.fields.map((field) => {
              if (isSettingsRowId(field.id)) {
                return { ...field, label: settingsRowName(field.id), englishLabel: field.label };
              }
              const address = STACKED_SECTION_HEADINGS[field.label];
              return address
                ? {
                    ...field,
                    label: t(`nav.${address}`, { defaultValue: field.label }),
                    englishLabel: field.label,
                  }
                : field;
            }),
          }
        : {}),
    })),
  }));
}

/**
 * Help is a link under the rail, not an entry in a group: it answers questions
 * rather than holding settings.
 */
function HelpLink({ active, onOpen }: { active: boolean; onOpen: () => void }) {
  const { t } = useTranslation('settings');
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? 'page' : undefined}
      aria-controls="settings-pane"
      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        active
          ? 'bg-accent font-medium text-accent-foreground'
          : 'text-muted-foreground hover:bg-surface-active hover:text-foreground'
      }`}
    >
      <LifeBuoy aria-hidden className="size-4 shrink-0 opacity-60" />
      {t('nav.help', { defaultValue: 'Help' })}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface WebSettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialSection?: string;
  /**
   * Changes with every request to show `initialSection`, so a request naming
   * the section asked for last time is still followed after the user has moved
   * to another entry.
   */
  sectionRequest?: number;
  /** Told the section on screen whenever it changes, and null when the dialog unmounts. */
  onSectionShown?: (section: string | null) => void;
  /** Set when the window takes the place of one already on screen. */
  disableAnimation?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function WebSettingsModal({
  open,
  onClose,
  initialSection = 'general',
  sectionRequest = 0,
  onSectionShown,
  disableAnimation = false,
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
  }, [open, initialSection, sectionFromPath, sectionRequest]);

  useEffect(() => {
    onSectionShown?.(activeSection);
  }, [onSectionShown, activeSection]);
  useEffect(() => () => onSectionShown?.(null), [onSectionShown]);

  /**
   * Opening an entry again, from its rail entry or a link to one of its
   * sections, starts it over on the address that was just written: the Plugins
   * pane returns to its list, and a stacked entry scrolls to the section named.
   */
  const [navEpoch, setNavEpoch] = useState(0);

  const handleSectionChange = useCallback((requested: string) => {
    const key = canonicalWebSettingsSection(requested);
    setActiveSection(key);
    const next = settingsHashForSection(addressedWebSettingsSection(key), settingsHashNow());
    if (next !== null) replaceSettingsHash(next);
    setNavEpoch((epoch) => epoch + 1);
  }, []);

  const activeSectionRef = useRef(activeSection);
  activeSectionRef.current = activeSection;

  const handleSectionLink = useCallback(
    (key: string) => {
      // A link to a section of the pane already open only scrolls, and the
      // pane's unsaved edits stay where they are, so there is nothing to discard.
      if (isSamePane(activeSectionRef.current, key)) handleSectionChange(key);
      else confirmNavigation(() => handleSectionChange(key));
    },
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
    if (hash && settingsHashNow() !== hash) replaceSettingsHash(hash);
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

  const stackedHeading = (key: string) =>
    t(`nav.${key}`, { defaultValue: webSettingsSectionLabel(key) ?? key });
  const pane = webSettingsPaneFor(activeSection);
  const anchor = webSettingsAnchorFor(activeSection);
  const skills = useSkillsSettingsAdapter({ open, activeSection: pane, authedHeaders });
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

  const pluginsGates = useMemo(() => {
    const gates: Partial<Record<DirectorySectionKey, React.ReactNode>> = {};
    if (connectors.planPane) gates.connectors = connectors.planPane;
    if (skillsDecision?.allowed === false && skillsDecision.reason) {
      gates.skills = <CapabilityDeniedNotice reason={skillsDecision.reason} />;
    }
    if (pluginsDecision?.allowed === false && pluginsDecision.reason) {
      gates.plugins = <CapabilityDeniedNotice reason={pluginsDecision.reason} />;
    }
    return gates;
  }, [connectors.planPane, skillsDecision, pluginsDecision]);

  const connectorLockAction = connectors.directoryHeaderActions?.[SETTINGS_SECTION_CONNECTORS];

  const navBadges = useMemo<Partial<Record<string, SettingsNavBadge>> | undefined>(() => {
    const badge = connectors.navBadges?.[SETTINGS_SECTION_CONNECTORS];
    return badge ? { [PLUGINS_PANE]: badge } : undefined;
  }, [connectors.navBadges]);

  const [accountPageEnd, setAccountPageEnd] = useState<HTMLElement | null>(null);
  /** The sections an entry holds, stacked in order, each under the name it had as an entry. */
  const stacked = (entry: WebSettingsPane, contents: readonly React.ReactNode[]) => {
    const keys = WEB_SETTINGS_STACKED_SECTIONS[entry] ?? [entry];
    const sections: StackedSettingsSection[] = keys.map((key, index) => ({
      key,
      heading: stackedHeading(key),
      content: contents[index],
      ...(DEFERRED_SECTIONS.has(key)
        ? {
            deferred: t('stacked.show', {
              defaultValue: 'Show {{name}}',
              name: stackedHeading(key),
            }),
          }
        : {}),
    }));
    return (
      <StackedSettingsPane
        sections={sections}
        anchor={pane === entry ? anchor : null}
        epoch={navEpoch}
      />
    );
  };

  const sectionContent: Record<WebSettingsPane, React.ReactNode> &
    Partial<Record<WebSettingsHostedSection | 'plugins', React.ReactNode>> = {
    ...(host ? { desktop: <DesktopSettingsSection /> } : {}),
    ...(electronHost ? { 'computer-use': <ComputerUseSettings /> } : {}),
    ...(electronHost ? { 'browser-pane': <BrowserPaneSettings /> } : {}),
    ...(electronHost ? { 'local-mcp': <LocalMcpSettings /> } : {}),
    ...(electronHost ? { storage: <StorageSettings /> } : {}),
    plugins: (
      <PluginsPane
        key={navEpoch}
        directoryAdapter={connectors.directoryAdapter}
        initialFilter={pluginsFilterFor(activeSection) ?? 'all'}
        gates={pluginsGates}
        {...(connectorLockAction ? { lockActions: { connectors: connectorLockAction } } : {})}
        {...(adapter.addCustomConnector ? { onAddCustomConnector: openCustomConnector } : {})}
      />
    ),
    general: (
      <PreferenceSyncNoticeHolder>
        {stacked('general', [
          <GeneralSection key="general" />,
          <AppearanceSection key="appearance" />,
          <KeyboardShortcutsPane key="keyboard" shortcuts={KEYBOARD_SHORTCUT_DOCS} />,
        ])}
      </PreferenceSyncNoticeHolder>
    ),
    account: stacked('account', [
      <AccountSection
        key="account"
        emailEditorActive={open && pane === 'account'}
        deletionActionsActive={open && pane === 'account'}
        endOfPage={accountPageEnd}
      />,
      <Fragment key="security">
        <SecuritySection
          deviceSignInActive={open && pane === 'account'}
          twoFactorActive={open && pane === 'account'}
          passwordEditorActive={open}
          signInMethodsActive={open && pane === 'account'}
        />
        <div ref={setAccountPageEnd} />
      </Fragment>,
    ]),
    team: (
      <div
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--space-4)' }}
      >
        <TeamSection
          active={open && activeSection === 'team'}
          belowHeader={<WorkspaceConsolePointer />}
        />
      </div>
    ),
    // Retire privacy intents on close, before the dialog's exit animation ends.
    privacy: stacked('privacy', [
      open ? <PrivacySection key="privacy" /> : <Fragment key="privacy" />,
      <SafetySection key="safety" />,
    ]),
    archived: open ? <ArchivedChatsSection /> : <></>,
    'deleted-chats': open ? <DeletedChatsSection /> : <></>,
    'shared-links': <SharedLinksSection />,
    billing: stacked('billing', [
      <BillingSection key="billing" />,
      <ReferralsSection key="referrals" />,
    ]),
    usage: <UsageSection />,
    capabilities: stacked('capabilities', [
      <CapabilitiesSection key="capabilities" />,
      <VoiceSection key="voice" />,
    ]),
    personalization: <PersonalizationSection />,
    notifications: <NotificationsSection />,
    wellbeing: stacked('wellbeing', [
      <TimeFocusSection key="time-focus" />,
      <ReflectSection key="reflect" active={open && pane === 'wellbeing'} />,
    ]),
    slack: <SlackSection active={open && activeSection === 'slack'} />,
    help: <HelpSection />,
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
          disableAnimation={disableAnimation}
          activeSection={pane}
          onSectionChange={handleSectionChange}
          sectionContent={sectionContent}
          navGroups={navGroups}
          adapter={adapter}
          directoryAdapter={connectors.directoryAdapter}
          directoryHeaderActions={connectors.directoryHeaderActions}
          navBadges={navBadges}
          openCustomConnector={customConnectorOpen}
          onCustomConnectorOpenChange={changeCustomConnectorOpen}
          customConnectorSection={PLUGINS_PANE}
          size="wide"
          navFooter={<HelpLink active={pane === 'help'} onOpen={() => handleSectionLink('help')} />}
          workRole={workRole}
        />
        <SkillEditorDialog {...skills.skillEditorProps} />
      </SettingsSectionNavigationProvider>
    </Suspense>
  );
}
