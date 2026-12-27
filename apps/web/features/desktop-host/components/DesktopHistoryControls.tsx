'use client';

import { useLayoutEffect } from 'react';
import { ArrowLeft, ArrowRight } from '@agiworkforce/icons';
import {
  HOST_MENU_SHORTCUTS,
  describeAccelerator,
  type HostBridge,
} from '@agiworkforce/local-runtime-contract';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger, cn } from '@agiworkforce/ui';
import { useHostNavigation } from '../hooks/use-host-navigation';

const HOST_NAVIGATION_ATTRIBUTE = 'data-host-navigation';
const TOOLTIP_DELAY_MS = 200;

const BUTTON_CLASS = cn(
  'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground',
  'transition-colors hover:bg-accent hover:text-foreground',
  'outline-none focus-visible:ring-2 focus-visible:ring-focus-ring',
  'disabled:pointer-events-none disabled:opacity-40',
);

function chordFor(id: string, platform: string): string | null {
  const shortcut = HOST_MENU_SHORTCUTS.find((candidate) => candidate.id === id);
  return shortcut ? describeAccelerator(shortcut.accelerator, platform) : null;
}

interface ControlProps {
  label: string;
  chord: string | null;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function Control({ label, chord, disabled, onClick, children }: ControlProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={chord ? `${label} (${chord})` : label}
          disabled={disabled}
          onClick={onClick}
          className={BUTTON_CLASS}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" align="start" sideOffset={8}>
        {chord ? `${label}  ${chord}` : label}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Back and forward in the window's first row, after the fold button wherever
 * there is a list. They stay in one place whether it is open or folded.
 *
 * Only macOS and Windows hand that row to the page, and only a shell that
 * exposes its window history gets the controls, so a browser and an older
 * shell render nothing. While they are drawn the stylesheet moves everything
 * behind them clear of them, keyed on the attribute this sets before paint.
 */
export function DesktopHistoryControls({ host }: { host: HostBridge }) {
  const navigation = useHostNavigation(host);
  const drawn = navigation !== null && /darwin|win32/.test(host.platform);

  useLayoutEffect(() => {
    if (!drawn) return undefined;
    const root = document.documentElement;
    root.setAttribute(HOST_NAVIGATION_ATTRIBUTE, '');
    return () => root.removeAttribute(HOST_NAVIGATION_ATTRIBUTE);
  }, [drawn]);

  if (!drawn || !navigation) return null;

  return (
    <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
      <div
        role="toolbar"
        aria-label="Window history"
        className="fixed start-[var(--agi-window-history-left)] top-0 z-[var(--z-sticky)] flex h-[max(44px,var(--agi-window-title-strip))] items-center"
      >
        <Control
          label="Back"
          chord={chordFor('host-back', host.platform)}
          disabled={!navigation.canGoBack}
          onClick={() => navigation.go('back')}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Control>
        <Control
          label="Forward"
          chord={chordFor('host-forward', host.platform)}
          disabled={!navigation.canGoForward}
          onClick={() => navigation.go('forward')}
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Control>
      </div>
    </TooltipProvider>
  );
}
