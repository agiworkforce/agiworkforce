'use client';

import { ListChecks, Pencil, ShieldAlert, ShieldCheck, type Icon } from '@agiworkforce/icons';
import {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
  type DeveloperAgentMode,
} from '@agiworkforce/local-runtime-contract';
import { CODE_AGENT_MODE_CYCLE_SHORTCUT } from '@/features/desktop-host';
import { safePlatform } from '@shared/utils/browser-utils';
import { LOCAL_AGENT_MODE_HINTS, LOCAL_CODE_COPY, localShortcutBadge } from '../local-code';
import { CodePermissionMenu } from './CodePermissionMenu';

const MODE_GLYPH: Record<DeveloperAgentMode, Icon> = {
  plan: ListChecks,
  ask: ShieldCheck,
  auto: Pencil,
  bypass: ShieldAlert,
};

export interface LocalTurnControlsProps {
  agentMode: DeveloperAgentMode;
  /** The choices to offer. Absent, every one is. */
  modes?: readonly DeveloperAgentMode[];
  /** False where the switching shortcut has no message box to work in. */
  shortcut?: boolean;
  disabled: boolean;
  onModeChange: (mode: DeveloperAgentMode) => void;
}

export function LocalTurnControls({
  agentMode,
  modes = DEVELOPER_AGENT_MODES,
  shortcut = true,
  disabled,
  onModeChange,
}: LocalTurnControlsProps) {
  return (
    <CodePermissionMenu
      heading={LOCAL_CODE_COPY.agentMode}
      rows={modes.map((mode) => ({
        value: mode,
        label: DEVELOPER_AGENT_MODE_LABELS[mode],
        hint:
          mode === 'bypass'
            ? `${LOCAL_AGENT_MODE_HINTS[mode]} ${LOCAL_CODE_COPY.bypassConfirmedFirst}`
            : LOCAL_AGENT_MODE_HINTS[mode],
        icon: MODE_GLYPH[mode],
      }))}
      value={agentMode}
      name={LOCAL_CODE_COPY.agentModeNow(DEVELOPER_AGENT_MODE_LABELS[agentMode])}
      warning={agentMode === 'bypass'}
      disabled={disabled}
      {...(shortcut
        ? {
            title: LOCAL_CODE_COPY.agentModeShortcut,
            shortcut: {
              keys: localShortcutBadge(CODE_AGENT_MODE_CYCLE_SHORTCUT, safePlatform.isMac()),
              hint: LOCAL_CODE_COPY.agentModeShortcutHint,
            },
          }
        : {})}
      onChange={onModeChange}
    />
  );
}
