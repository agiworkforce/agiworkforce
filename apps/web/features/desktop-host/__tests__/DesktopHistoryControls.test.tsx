import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { hostBridgeStub } from '@/test/host-bridge-stub';
import { DesktopHistoryControls } from '../components/DesktopHistoryControls';

describe('DesktopHistoryControls', () => {
  // The list under them starts with New chat, and the room beside them is the Home and Code switch's.
  it('is back and forward and nothing else', () => {
    const host = hostBridgeStub({
      navigation: {
        read: async () => ({ canGoBack: false, canGoForward: false }),
        go: async () => undefined,
        onChange: () => () => undefined,
      },
    });

    render(<DesktopHistoryControls host={host} />);

    const toolbar = screen.getByRole('toolbar', { name: 'Window history' });
    expect(within(toolbar).getAllByRole('button')).toHaveLength(2);
    expect(within(toolbar).queryByRole('button', { name: /New chat/ })).toBeNull();
  });
});
