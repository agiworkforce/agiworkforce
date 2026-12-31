import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CreatePluginDialog } from '../CreatePluginDialog';
import {
  CREATE_PLUGIN_LABEL,
  CREATE_PLUGIN_NAME_LABEL,
  CREATE_PLUGIN_SUBMIT_LABEL,
  UPLOAD_CANCEL_LABEL,
} from '../constants';

afterEach(cleanup);

function renderDialog() {
  const onClose = vi.fn();
  render(<CreatePluginDialog open onClose={onClose} onSubmit={vi.fn()} />);
  return { onClose };
}

const cancel = () => fireEvent.click(screen.getByRole('button', { name: UPLOAD_CANCEL_LABEL }));

// jsdom has no layout: this holds which part of the window scrolls, not where it is drawn.
describe('CreatePluginDialog long form', () => {
  it('scrolls the fields and leaves the title and the buttons outside them', () => {
    renderDialog();
    const scroller = screen.getByLabelText(CREATE_PLUGIN_NAME_LABEL).closest('.overflow-y-auto')!;

    expect(scroller.getAttribute('role')).toBeNull();
    expect(scroller.classList.contains('relative')).toBe(true);
    expect(scroller.classList.contains('min-h-0')).toBe(true);
    expect(scroller.contains(screen.getByRole('heading', { name: CREATE_PLUGIN_LABEL }))).toBe(
      false,
    );
    for (const name of [UPLOAD_CANCEL_LABEL, CREATE_PLUGIN_SUBMIT_LABEL]) {
      expect(scroller.contains(screen.getByRole('button', { name }))).toBe(false);
    }
  });
});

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
