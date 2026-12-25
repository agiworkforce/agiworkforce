import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreatePluginDialog } from '../CreatePluginDialog';
import { CREATE_PLUGIN_NAME_LABEL, UPLOAD_CANCEL_LABEL } from '../constants';

afterEach(cleanup);

function renderDialog() {
  const onClose = vi.fn();
  render(<CreatePluginDialog open onClose={onClose} onSubmit={vi.fn()} />);
  return { onClose };
}

const cancel = () => fireEvent.click(screen.getByRole('button', { name: UPLOAD_CANCEL_LABEL }));

describe('CreatePluginDialog closing', () => {
  it('closes at once when nothing was typed', () => {
    const { onClose } = renderDialog();
    cancel();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before it throws away what was typed', async () => {
    const { onClose } = renderDialog();
    fireEvent.change(screen.getByLabelText(CREATE_PLUGIN_NAME_LABEL), {
      target: { value: 'Release notes' },
    });

    cancel();
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(onClose).not.toHaveBeenCalled();
    const name = screen.getByLabelText(CREATE_PLUGIN_NAME_LABEL) as HTMLInputElement;
    expect(name.value).toBe('Release notes');

    cancel();
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
