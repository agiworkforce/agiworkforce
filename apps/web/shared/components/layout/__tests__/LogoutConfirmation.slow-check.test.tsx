import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  let arrive: () => void = () => undefined;
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  return {
    arrived,
    arrive: () => arrive(),
    asked: vi.fn(),
    loss: null as string | null,
    loading: vi.fn(() => 'progress'),
    dismiss: vi.fn(),
  };
});

vi.mock('sonner', () => ({
  toast: { loading: mocks.loading, dismiss: mocks.dismiss, error: vi.fn() },
}));
type UnsavedWorkModule = typeof import('@/features/chat/lib/unsaved-artifact-work');
vi.mock('@/features/chat/lib/unsaved-artifact-work', async (importOriginal) => {
  mocks.asked();
  const original = await importOriginal<UnsavedWorkModule>();
  await mocks.arrived;
  return { ...original, artifactWorkLostOnLogOut: () => mocks.loss };
});

import { useLogOut } from '@shared/hooks/useLogOut';
import { LogoutConfirmation, confirmLogout } from '../LogoutConfirmation';

const logout = vi.fn(async (): Promise<void> => undefined);

function Menu() {
  const logOut = useLogOut(logout);
  return (
    <>
      <LogoutConfirmation />
      <button type="button" onClick={() => void confirmLogout(logOut)}>
        Log out
      </button>
    </>
  );
}

const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  mocks.loading.mockReturnValue('progress');
  logout.mockResolvedValue(undefined);
});

afterEach(() => vi.useRealTimers());

// The check arrives once for the whole file, so its slow arrival is told in one story.
it('says after a second that a log out runs while the check is on its way, and asks before it ends anything', async () => {
  mocks.loss = 'Not saved to your account yet: Trip plan.';
  render(<Menu />);
  expect(mocks.asked).not.toHaveBeenCalled();
  await pass(2_500);
  expect(mocks.asked).toHaveBeenCalledOnce();

  screen.getByRole('button', { name: 'Log out' }).click();
  await pass(900);
  expect(mocks.loading).not.toHaveBeenCalled();
  await pass(200);
  expect(mocks.loading).toHaveBeenCalledExactlyOnceWith('Logging you out…');
  await pass(5_000);
  expect(logout).not.toHaveBeenCalled();

  mocks.arrive();
  vi.useRealTimers();
  expect(await screen.findByRole('alertdialog')).toHaveTextContent('Trip plan');
  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('progress');
  expect(logout).not.toHaveBeenCalled();
});

it('says so once, from the press on, when nothing would be lost', async () => {
  mocks.loss = null;
  let end: () => void = () => undefined;
  logout.mockReturnValue(new Promise((resolve) => (end = resolve)));
  render(<Menu />);
  screen.getByRole('button', { name: 'Log out' }).click();
  await pass(1_100);
  expect(logout).toHaveBeenCalledOnce();
  expect(mocks.loading).toHaveBeenCalledOnce();
  end();
  await pass(5_000);
  expect(mocks.dismiss).not.toHaveBeenCalled();
  window.history.pushState({}, '', '/next-page');
  await pass(300);
  expect(mocks.dismiss).toHaveBeenCalledExactlyOnceWith('progress');
});
