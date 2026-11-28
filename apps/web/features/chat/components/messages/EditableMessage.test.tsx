import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { EditableMessage } from './EditableMessage';

describe('EditableMessage', () => {
  it('hides the keyboard shortcut hint at phone width and on touch screens', () => {
    const { getByText } = render(
      <EditableMessage
        message={{ id: 'm1', content: 'hello' }}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const hint = getByText(/to save/);
    expect(hint).toHaveClass('max-sm:hidden', 'pointer-coarse:hidden');
  });
});
