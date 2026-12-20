'use client';

import { forwardRef } from 'react';
import { ChevronDown, MessageCircle } from 'lucide-react';
import styles from './Messenger.module.css';

export const SupportLauncher = forwardRef<
  HTMLButtonElement,
  { open: boolean; panelId: string; onToggle: () => void }
>(function SupportLauncher({ open, panelId, onToggle }, ref) {
  const Mark = open ? ChevronDown : MessageCircle;
  return (
    <button
      ref={ref}
      type="button"
      className={styles['launcher']}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      aria-label={open ? 'Close product support' : 'Open product support'}
      data-support-launcher=""
      onClick={onToggle}
    >
      <Mark className={styles['launcherMark']} aria-hidden="true" />
      <span className={styles['launcherLabel']}>{open ? 'Close' : 'Support'}</span>
    </button>
  );
});
