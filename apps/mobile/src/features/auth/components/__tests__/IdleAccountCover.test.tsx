/**
 * What a person who picks up the phone after its inactivity limit can see and reach, on the real
 * signed-in shell, router and drawer, with a chat of the account and a Local one.
 */
import React from 'react';
import { Alert, BackHandler, Modal, Text } from 'react-native';
import { Slot, router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { create } from 'zustand';

jest.unmock('expo-router');

type Hidden = 'leaving' | 'failed' | null;
const mockIdle = create<{ hidden: Hidden }>(() => ({ hidden: null }));
const mockRetry = jest.fn();
const appLock = create<{ locked: boolean }>(() => ({ locked: false }));
jest.mock('@/src/features/auth/hooks/useSessionIdleLimit', () => ({
  useSessionIdleLimit: () => ({
    noteTouch: () => false,
    hidden: mockIdle((state) => state.hidden),
    retry: mockRetry,
  }),
}));
jest.mock('@/src/features/drawer/components/DrawerContent', () => ({ DrawerContent: () => null }));
jest.mock('@/src/features/continuity', () => ({ ContinuityOnboardingGate: () => null }));
jest.mock('@/src/features/auth/components/AppLockOffer', () => ({ AppLockOffer: () => null }));
jest.mock('@/src/features/device-registry', () => ({
  useDeviceRegistryHeartbeat: () => undefined,
}));
jest.mock('@/src/features/settings/account-security/WorkspaceMfaBanner', () => ({
  WorkspaceMfaBanner: () => null,
}));
jest.mock('@/src/features/release-state/releaseUpdateNotice', () => ({
  useReleaseUpdateNotice: () => undefined,
}));
jest.mock('@/src/features/service-notices/ServiceNoticesBanner', () => ({
  ServiceNoticesBanner: () => null,
}));
jest.mock('@/src/features/edge-cases/components/LocalDataResetNotice', () => ({
  LocalDataResetNotice: () => null,
}));
jest.mock('@/src/features/settings/notifications/TimeFocusReminder', () => ({
  TimeFocusReminder: () => null,
}));

import '@/src/i18n';
import AppLayout from '@/app/(app)/_layout';
import AppHome from '@/app/(app)/index';
import TabsLayout from '@/app/(app)/(tabs)/_layout';
import TabsHome from '@/app/(app)/(tabs)/index';
import SettingsLayout from '@/app/(app)/settings/_layout';
import { AppLockOverlay } from '@/src/features/auth/components/AppLockOverlay';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { ActionMenuHost, showActionMenu } from '@/src/shared/components/ActionMenuHost';
import { useUnsavedChangesGuard } from '@/src/shared/hooks/useUnsavedChangesGuard';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatMessageStore } from '@/stores/chat/chatMessageStore';

const HOME = 'Local chat home';
const COVER = 'idle-account-cover';

const conversation = (id: string, executionMode: 'cloud' | 'local') => ({
  id,
  title: id,
  updatedAt: '2026-12-26T10:00:00.000Z',
  createdAt: '2026-12-26T10:00:00.000Z',
  messageCount: 2,
  pinned: false,
  executionMode,
});

function page(label: string) {
  return function Page() {
    return <Text>{label}</Text>;
  };
}

/** Like the sheets of the app: a window of its own over the page that opened it. */
function PageWithSheet() {
  return (
    <>
      <Text>The page</Text>
      <Modal visible>
        <Text>Words of the account in a sheet</Text>
      </Modal>
    </>
  );
}

function PageWithUnsavedWords() {
  useUnsavedChangesGuard(true);
  return <Text>Words of the account not saved yet</Text>;
}

function Root() {
  const locked = appLock((state) => state.locked);
  return (
    <>
      <Slot />
      <ActionMenuHost />
      {locked ? <AppLockOverlay onUnlock={jest.fn()} /> : null}
    </>
  );
}

function openApp(initialUrl: string) {
  return renderRouter(
    {
      _layout: Root,
      '(app)/_layout': AppLayout,
      '(app)/index': AppHome,
      '(app)/(tabs)/_layout': TabsLayout,
      '(app)/(tabs)/index': TabsHome,
      '(app)/(tabs)/chat': page(HOME),
      '(app)/(tabs)/projects': page('Projects'),
      '(app)/chat/[id]': page('The words of the chat'),
      '(app)/chats/index': page('Chats'),
      '(app)/notifications/index': page('Your schedule has run'),
      '(app)/library/index': PageWithSheet,
      '(app)/plugins/index': page('A page no one has checked'),
      '(app)/schedules/create': PageWithUnsavedWords,
      '(app)/settings/_layout': SettingsLayout,
      '(app)/settings/index': page('Settings or the account list'),
      '(app)/settings/general': page('General'),
      '(app)/settings/account': page('me@example.com'),
    },
    { initialUrl },
  );
}

const openWindows = () =>
  screen.UNSAFE_queryAllByType(Modal).filter(({ props }) => props.visible !== false).length;

async function limitIsUp(hidden: Hidden = 'failed') {
  await act(async () => mockIdle.setState({ hidden }));
  await act(async () => jest.runOnlyPendingTimers());
}

async function continueInLocal() {
  await act(async () => fireEvent.press(screen.getByText('Continue in Local')));
  await act(async () => jest.runOnlyPendingTimers());
}

beforeEach(() => {
  // The router names each page of the real drawer that these few pages leave out.
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockRetry.mockClear();
  mockIdle.setState({ hidden: null });
  appLock.setState({ locked: false });
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useChatCloudMessageStore.setState({ conversations: [conversation('of-account', 'cloud')] });
  useChatMessageStore.setState({ conversations: [conversation('on-device', 'local')] });
});

it('takes an open chat of the account off the screen, and Continue in Local does not bring it back', async () => {
  openApp('/chats');
  await act(async () => router.push('/chat/of-account'));
  expect(screen.getByText('The words of the chat')).toBeOnTheScreen();

  await limitIsUp();
  expect(screen.getByTestId(COVER)).toBeOnTheScreen();
  expect(screen.getByText('We could not log you out yet')).toBeOnTheScreen();
  expect(screen.queryByText('The words of the chat', { includeHiddenElements: true })).toBeNull();
  fireEvent.press(screen.getByText('Retry'));
  expect(mockRetry).toHaveBeenCalledTimes(1);

  await continueInLocal();
  expect(useChatAppModeStore.getState().appMode).toBe('local');
  expect(screen.getByText(HOME)).toBeOnTheScreen();
  expect(screen.queryByText('The words of the chat', { includeHiddenElements: true })).toBeNull();
  expect(router.canGoBack()).toBe(false);
});

it('covers the account from the start of the app, on a page a link opened', async () => {
  mockIdle.setState({ hidden: 'leaving' });
  openApp('/chat/of-account');

  expect(screen.getByText('Logging you out')).toBeOnTheScreen();
  await continueInLocal();
  expect(screen.getByText(HOME)).toBeOnTheScreen();
});

it.each([
  '/notifications',
  '/settings/account',
  '/settings?view=accounts',
  '/chat/of-account',
  '/plugins',
])('covers %s in Local as well, and leads to the Local chats', async (path) => {
  useChatAppModeStore.setState({ appMode: 'local' });
  openApp('/chats');
  await limitIsUp();
  expect(screen.getByText('Chats')).toBeOnTheScreen();

  await act(async () => router.push(path as Parameters<typeof router.push>[0]));
  expect(screen.getByTestId(COVER)).toBeOnTheScreen();

  await continueInLocal();
  expect(screen.getByText(HOME)).toBeOnTheScreen();
});

it.each([
  ['/chat', HOME],
  ['/chats', 'Chats'],
  ['/chat/on-device', 'The words of the chat'],
  ['/settings', 'Settings or the account list'],
  ['/settings/general', 'General'],
])('leaves %s open in Local', async (path, words) => {
  useChatAppModeStore.setState({ appMode: 'local' });
  openApp(path);
  await limitIsUp();

  expect(screen.queryByTestId(COVER)).toBeNull();
  expect(screen.getByText(words)).toBeOnTheScreen();
});

it('needs no window of its own, and closes the ones that show the account', async () => {
  openApp('/library');
  await act(async () =>
    showActionMenu({ title: 'A menu of the account', actions: [], dismissLabel: 'Close' }),
  );
  expect(screen.getByText('A menu of the account')).toBeOnTheScreen();
  expect(
    screen.getByText('Words of the account in a sheet', { includeHiddenElements: true }),
  ).toBeOnTheScreen();

  await limitIsUp();
  expect(screen.getByTestId(COVER)).toBeOnTheScreen();
  expect(openWindows()).toBe(0);
});

it.each([
  ['App Lock was there first', ['lock', 'limit']],
  ['the cover was there first', ['limit', 'lock']],
])('lets App Lock lie over the cover when %s', async (_case, order) => {
  openApp('/library');
  for (const step of order) {
    if (step === 'limit') await limitIsUp();
    else await act(async () => appLock.setState({ locked: true }));
  }

  expect(openWindows()).toBe(1);
  expect(screen.getByTestId('app-lock-in-app')).toBeOnTheScreen();
  expect(screen.queryByTestId(COVER)).toBeNull();

  await act(async () => appLock.setState({ locked: false }));
  expect(screen.getByTestId(COVER)).toBeOnTheScreen();
  expect(openWindows()).toBe(0);
});

it('takes a page with unsaved changes away without asking, and leads out of it', async () => {
  const ask = jest.spyOn(Alert, 'alert');
  openApp('/chats');
  await act(async () => router.push('/schedules/create'));
  expect(screen.getByText('Words of the account not saved yet')).toBeOnTheScreen();

  await limitIsUp('leaving');
  expect(screen.queryByText(/not saved yet/, { includeHiddenElements: true })).toBeNull();
  await limitIsUp(null);

  expect(screen.getByText(HOME)).toBeOnTheScreen();
  expect(ask).not.toHaveBeenCalled();
  ask.mockRestore();
});

it('keeps the Back button of the phone from leaving the cover', async () => {
  const listen = jest.spyOn(BackHandler, 'addEventListener');
  openApp('/chat');
  await limitIsUp();

  const back = listen.mock.calls.at(-1)?.[1] as () => boolean;
  expect(back()).toBe(true);
  listen.mockRestore();
});

it('opens the chat home once the account is logged out', async () => {
  openApp('/chat/of-account');
  await limitIsUp('leaving');
  await act(async () => useChatAppModeStore.setState({ appMode: 'local' }));
  expect(screen.getByTestId(COVER)).toBeOnTheScreen();

  await limitIsUp(null);
  expect(screen.queryByTestId(COVER)).toBeNull();
  expect(screen.getByText(HOME)).toBeOnTheScreen();
});
