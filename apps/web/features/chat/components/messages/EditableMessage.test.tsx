import { MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH } from '@agiworkforce/cloud-contracts';
import { fireEvent, render, screen } from '@testing-library/react';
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

  it('lets a message over the old 20,000 characters be edited', () => {
    const onSave = vi.fn();
    const long = 'a'.repeat(30_000);
    render(
      <EditableMessage message={{ id: 'm1', content: long }} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: `${long}b` } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Retry' }));
    expect(onSave).toHaveBeenCalledWith(`${long}b`);
  });

  it('keeps an over-long paste, says the limit, and saves once it is shortened', () => {
    const onSave = vi.fn();
    render(
      <EditableMessage
        message={{ id: 'm1', content: 'short' }}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    const box = screen.getByRole('textbox');
    const save = screen.getByRole('button', { name: 'Save & Retry' });
    fireEvent.change(box, {
      target: { value: 'a'.repeat(MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH + 5) },
    });

    expect(box).toHaveValue('a'.repeat(MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH + 5));
    expect(screen.getByRole('alert')).toHaveTextContent(
      `Too long by 5. A message can hold ${MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH.toLocaleString()} characters.`,
    );
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(save).toBeDisabled();
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();

    const fits = 'a'.repeat(MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH);
    fireEvent.change(box, { target: { value: fits } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith(fits);
  });
});
