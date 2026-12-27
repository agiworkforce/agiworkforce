'use client';

import { useEffect, useMemo, useState, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Image as ImageIcon, Lightbulb, Pencil } from '@agiworkforce/icons';
import {
  selectHomeStarters,
  type HomeStarterDefinition,
  type HomeStarterIconName,
} from '@agiworkforce/unified-chat';
import { buildSettingsBrowseHash } from '@/features/directory';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { useHomeStarterEligibility } from '@features/chat/hooks/use-home-starter-eligibility';
import { cn } from '@shared/lib/utils';
import { ConnectorsGlyph } from '../Composer/ComposerPlusMenu';
import { START_ROW_CLASS, START_ROW_ICON_CLASS } from './start-row';

const CONNECTORS_SECTION = 'connectors';

const ICONS: Record<HomeStarterIconName, ComponentType<{ className?: string }>> = {
  Image: ImageIcon,
  Pencil,
  Connectors: ConnectorsGlyph,
  FileText,
  Lightbulb,
};

const FADE_IN_CLASS = 'motion-safe:animate-in motion-safe:fade-in duration-quick ease-reveal';

export type HomeStarterRequestKind = 'image' | 'attach';

/** How long the rows wait for a composer notice read before showing anyway, so a hung read cannot hide them. */
export const COMPOSER_NOTICE_WAIT_MS = 3000;

interface HomeStartersProps {
  isFreeTrial: boolean;
  /** Whether the host can run an image turn at all, as the + menu's Create image row asks. */
  hostCanGenerateImage: boolean;
  onPrefill: (text: string) => void;
  onRequest: (kind: HomeStarterRequestKind) => void;
  /**
   * False while a notice that sits between the rows and the composer (the usage warning) may still
   * arrive. The rows keep their reserved height hidden until then, so that notice never moves them.
   */
  composerNoticesSettled?: boolean;
  /** Keeps the place of the starters without showing them, so what is above does not move. */
  held?: boolean;
}

export function HomeStarters({
  isFreeTrial,
  hostCanGenerateImage,
  onPrefill,
  onRequest,
  composerNoticesSettled = true,
  held = false,
}: HomeStartersProps) {
  const { t } = useTranslation('chat');
  const { openSettings } = useSettingsModal();
  const { settled, isEligible } = useHomeStarterEligibility({ isFreeTrial, hostCanGenerateImage });
  const starters = useMemo(() => selectHomeStarters(isEligible), [isEligible]);
  const reserved = useMemo(() => selectHomeStarters(() => false), []);

  const run = (starter: HomeStarterDefinition) => {
    switch (starter.action) {
      case 'prefill':
        onPrefill(t(`homeStarters.${starter.id}.prompt`));
        return;
      case 'connect':
        window.location.hash = buildSettingsBrowseHash(CONNECTORS_SECTION);
        openSettings(CONNECTORS_SECTION);
        return;
      case 'image':
      case 'attach':
        onRequest(starter.action);
        return;
    }
  };

  const [noticeWaitOver, setNoticeWaitOver] = useState(false);
  useEffect(() => {
    if (composerNoticesSettled) return undefined;
    const timer = setTimeout(() => setNoticeWaitOver(true), COMPOSER_NOTICE_WAIT_MS);
    return () => clearTimeout(timer);
  }, [composerNoticesSettled]);

  if (!settled || !(composerNoticesSettled || noticeWaitOver)) {
    return (
      <ul aria-hidden="true" className="invisible flex flex-col">
        {reserved.map((starter) => (
          <li key={starter.id}>
            <span className={START_ROW_CLASS}>
              <span className="h-4 w-4" />
              {' '}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul
      aria-label={t('homeStarters.label')}
      aria-hidden={held || undefined}
      className={cn('flex flex-col', held ? 'invisible' : FADE_IN_CLASS)}
    >
      {starters.map((starter) => {
        const Icon = ICONS[starter.iconName];
        return (
          <li key={starter.id}>
            <button type="button" onClick={() => run(starter)} className={START_ROW_CLASS}>
              <span aria-hidden="true" className="flex shrink-0">
                <Icon className={START_ROW_ICON_CLASS} />
              </span>
              <span>{t(`homeStarters.${starter.id}.label`)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
