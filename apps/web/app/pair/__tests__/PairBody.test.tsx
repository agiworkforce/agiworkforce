import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { REMOTE_CONTROL_COMING_SOON_DETAIL } from '@agiworkforce/types';

import { PairBody } from '../PairBody';

type AgiTypesModule = typeof import('@agiworkforce/types');

describe('/pair while Remote Control is coming soon', () => {
  it('says pairing is coming soon and no longer sends people to start it in Desktop', () => {
    render(<PairBody />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pairing is coming soon.');
    expect(screen.getByText(REMOTE_CONTROL_COMING_SOON_DETAIL)).toBeVisible();
    expect(screen.queryByText(/Pair a phone/)).toBeNull();
  });
});

describe('/pair once Remote Control is released', () => {
  it('sends people to start pairing from Desktop', async () => {
    vi.resetModules();
    vi.doMock('@agiworkforce/types', async (importOriginal) => ({
      ...(await importOriginal<AgiTypesModule>()),
      remoteControlReleased: () => true,
    }));
    const { PairBody: ReleasedPairBody } = await import('../PairBody');

    render(<ReleasedPairBody />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Start pairing from Desktop.',
    );
    vi.doUnmock('@agiworkforce/types');
  });
});
