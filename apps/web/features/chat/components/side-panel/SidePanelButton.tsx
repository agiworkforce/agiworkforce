'use client';

import { useLayoutEffect, useRef } from 'react';
import { PanelRight } from '@agiworkforce/icons';
import { useUiTranslation } from '@agiworkforce/ui';
import { HeaderIconButton } from './HeaderIconButton';
import { markPanelPress, panelPressLostFocus } from './panel-press';
import type { SidePanelControls } from './use-side-panel';

/** The last icon of the header; an open panel puts its own close button in this spot. */
export function SidePanelButton({ panel }: { panel: SidePanelControls }) {
  const { t } = useUiTranslation('chat');
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { open, show } = panel;

  useLayoutEffect(() => {
    if (!open && panelPressLostFocus()) buttonRef.current?.focus();
  }, [open]);

  return (
    <HeaderIconButton
      ref={buttonRef}
      icon={PanelRight}
      label={t('sidePanel.show', 'Open side panel')}
      onClick={() => {
        markPanelPress();
        show();
      }}
      aria-expanded={open}
      data-testid="side-panel-open"
    />
  );
}
