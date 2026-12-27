'use client';

import Link from 'next/link';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import {
  settingsSectionPath,
  type WebSettingsContentSection,
  type WebSettingsHostedSection,
  type WebSettingsPlace,
} from '@/features/settings/lib/web-settings-sections';
import {
  createContext,
  useContext,
  useMemo,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';

interface SettingsNavigationContextValue {
  onNavigate: (section: string) => void;
  onExit?: () => void;
}

const SettingsSectionNavigationContext = createContext<SettingsNavigationContextValue | null>(null);

export function SettingsSectionNavigationProvider({
  onNavigate,
  onExit,
  children,
}: {
  onNavigate: (section: string) => void;
  onExit?: () => void;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ onNavigate, onExit }), [onExit, onNavigate]);

  return (
    <SettingsSectionNavigationContext.Provider value={value}>
      {children}
    </SettingsSectionNavigationContext.Provider>
  );
}

export function SettingsSectionLink({
  section,
  place,
  children,
  className,
  style,
}: {
  section: WebSettingsContentSection | WebSettingsHostedSection;
  /** The part of that section to scroll to. A page of its own opens at the top. */
  place?: WebSettingsPlace;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const navigation = useContext(SettingsSectionNavigationContext);

  if (!navigation) {
    return (
      <PageLink href={settingsSectionPath(section)} className={className} style={style}>
        {children}
      </PageLink>
    );
  }

  return (
    <button
      type="button"
      className={className}
      style={{ background: 'transparent', border: 0, padding: 0, font: 'inherit', ...style }}
      onClick={() => navigation.onNavigate(place ?? section)}
    >
      {children}
    </button>
  );
}

export function SettingsPageLink({ onClick, ...props }: ComponentProps<typeof Link>) {
  const navigation = useContext(SettingsSectionNavigationContext);

  return (
    <Link
      {...props}
      onClick={(event) => {
        onClick?.(event);
        const opensInCurrentPage =
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          (!event.currentTarget.target || event.currentTarget.target === '_self');
        if (!event.defaultPrevented && opensInCurrentPage) navigation?.onExit?.();
      }}
    />
  );
}
