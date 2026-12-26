import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { onDemand } from '../OnDemand';

function Editor({ value }: { value: string }) {
  return <p>editing {value}</p>;
}

function failingThen(component: typeof Editor) {
  return vi
    .fn<() => Promise<typeof Editor>>()
    .mockRejectedValueOnce(new Error('Failed to load chunk'))
    .mockResolvedValue(component);
}

describe('onDemand', () => {
  beforeEach(() => {
    toastError.mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('keeps the page when a part cannot be fetched, and fetches it again on Try again', async () => {
    const load = failingThen(Editor);
    const Part = onDemand(load, { Loading: () => <p>opening</p> });
    render(
      <main>
        <h1>The chat</h1>
        <Part value="the page" />
      </main>,
    );

    expect(screen.getByText('opening')).toBeTruthy();
    expect((await screen.findByRole('alert')).textContent).toContain("didn't load");
    expect(screen.getByText('The chat')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('editing the page')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('fetches a failed part again by itself once the connection is back', async () => {
    const Part = onDemand(failingThen(Editor));
    render(<Part value="the page" />);
    await screen.findByRole('alert');

    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('editing the page')).toBeTruthy();
  });

  it('shows a part fetched ahead of time without asking for it again', async () => {
    const load = vi.fn(async () => Editor);
    const Part = onDemand(load);
    Part.preload();
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await act(async () => undefined);

    render(<Part value="the page" />);
    expect(screen.getByText('editing the page')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('closes a dialog that could not be fetched and says so once', async () => {
    const Dialog = onDemand(failingThen(Editor));
    function Page() {
      const [open, setOpen] = useState(true);
      const [close] = useState(() => () => setOpen(false));
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Settings
          </button>
          {open ? <Dialog value="settings" onPartFailed={close} /> : null}
        </>
      );
    }
    render(<Page />);
    await vi.waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(await screen.findByText('editing settings')).toBeTruthy();
  });
});
