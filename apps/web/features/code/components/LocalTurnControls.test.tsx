import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
} from '@agiworkforce/local-runtime-contract';
import { LOCAL_AGENT_MODE_HINTS, LOCAL_CODE_COPY } from '../local-code';
import { LocalTurnControls } from './LocalTurnControls';

async function openMenu(agentMode: 'ask' | 'bypass' = 'ask') {
  const user = userEvent.setup();
  const onModeChange = vi.fn();
  render(<LocalTurnControls agentMode={agentMode} disabled={false} onModeChange={onModeChange} />);
  await user.click(
    screen.getByRole('button', {
      name: LOCAL_CODE_COPY.agentModeNow(DEVELOPER_AGENT_MODE_LABELS[agentMode]),
    }),
  );
  return { user, onModeChange };
}

describe('local permissions', () => {
  it('gives every choice its name and the whole sentence of what it does', async () => {
    await openMenu();
    const rows = screen.getAllByRole('menuitemradio');
    expect(rows).toHaveLength(DEVELOPER_AGENT_MODES.length);
    DEVELOPER_AGENT_MODES.forEach((mode, index) => {
      expect(rows[index]).toHaveTextContent(DEVELOPER_AGENT_MODE_LABELS[mode]);
      expect(rows[index]).toHaveTextContent(LOCAL_AGENT_MODE_HINTS[mode]);
    });
    expect(screen.getByRole('menuitemradio', { checked: true })).toHaveTextContent('Ask first');
  });

  it('says Bypass is confirmed first', async () => {
    await openMenu();
    expect(screen.getByRole('menuitemradio', { name: /Bypass/ })).toHaveTextContent(
      LOCAL_CODE_COPY.bypassConfirmedFirst,
    );
  });

  it('picks a row by its number', async () => {
    const { user, onModeChange } = await openMenu();
    await user.keyboard('3');
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('auto');
  });

  it('never calls a permission Auto', async () => {
    await openMenu();
    expect(screen.getByRole('menu').textContent).not.toMatch(/\bAuto\b/);
  });
});
