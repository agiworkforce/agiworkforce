import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import {
  PUSH_ACCOUNT_BINDING_DOMAIN,
  PUSH_ACCOUNT_BINDING_FIELD,
} from '@agiworkforce/cloud-contracts';
import { FEATURES, type FeatureKey } from '@/lib/v1FeatureFlags';
import { TIMEOUTS } from '@/lib/constants';
import {
  nativeRouteForProductLink,
  productLinkWebFallbackUrl,
  readProductLink,
} from '@/src/features/notifications/productLinks';
import { storage, whenMmkvReady } from '@/lib/mmkv';
import { webContentPageUrl } from '@/src/platform/webContentPage';
import { ACCOUNT_PICKER_ROUTE } from '@/src/features/accounts/accountNavigation';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { isConversationOpenInForeground } from './conversationFocus';
import { notificationAllowedOnceReadable, vibrationAllowed } from './notificationGate';
import {
  immediateNotificationTrigger,
  registerAndroidChannels,
  IOS_INTERRUPTION_LEVELS,
  type NotificationPriority,
} from './notificationChannels';
import { AGENT_APPROVAL_REVIEW_ACTION_IDENTIFIER } from './notificationCategories';
import type { NotificationEventType } from './notificationEventTypes';
import {
  beginPushRegistration,
  postPushRegistration,
  stopPushPreferenceSync,
} from './pushPreferenceSync';
import {
  toPushPermissionStatus,
  trackPushPermissionRequest,
  type PushPermissionStatus,
} from './pushPermissionStatus';

let _isSignedIn = false;
export function setSignedIn(value: boolean): void {
  _isSignedIn = value;
}

let notePushTypeReceived: (type: unknown) => void = () => {};
export function setPushTypeReceivedListener(listener: (type: unknown) => void): void {
  notePushTypeReceived = listener;
}

export type { NotificationEventType };

export type { NotificationPriority };

export interface NotificationData {
  type: NotificationEventType;
  priority?: NotificationPriority;
  route?: string;
  agentId?: string;
  [key: string]: unknown;
}

function accountBinding(ownerId: string): string {
  return bytesToHex(sha256(PUSH_ACCOUNT_BINDING_DOMAIN + ownerId));
}

type NotificationAudience = 'device' | 'current' | 'other' | 'unbound';

function notificationAudience(
  notification: Notifications.Notification,
  owner: CloudAccountEpoch | null,
): NotificationAudience {
  const data = notification.request.content.data as NotificationData | undefined;
  if (data && Object.hasOwn(data, PUSH_ACCOUNT_BINDING_FIELD)) {
    return owner && data[PUSH_ACCOUNT_BINDING_FIELD] === accountBinding(owner.ownerId)
      ? 'current'
      : 'other';
  }
  const conversationId = data?.type === 'chat_message' ? readConversationId(data) : null;
  const trigger = notification.request.trigger;
  const isPush =
    trigger !== null && trigger !== undefined && 'type' in trigger && trigger.type === 'push';
  if (
    !isPush &&
    conversationId &&
    (data?.deviceConversation === true || LOCAL_CONVERSATION_ID.test(conversationId))
  )
    return 'device';
  return 'unbound';
}

function isReplyForOpenConversation(data: NotificationData | undefined): boolean {
  return data?.type === 'chat_message' && isConversationOpenInForeground(data.conversationId);
}

/** The system shows a notification in full when the app has not answered within 3 seconds. */
const PREFERENCES_WAIT_MS = 2_000;

const HELD: Notifications.NotificationBehavior = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

async function presentationOf(
  notification: Notifications.Notification,
): Promise<Notifications.NotificationBehavior> {
  const data = notification.request.content.data as NotificationData | undefined;
  const owner = captureCloudAccountEpoch();
  const audience = notificationAudience(notification, owner);
  if (audience === 'current' || audience === 'device') notePushTypeReceived(data?.type);

  if (
    audience === 'other' ||
    audience === 'unbound' ||
    isReplyForOpenConversation(data) ||
    (data?.type && !(await notificationAllowedOnceReadable(data.type, PREFERENCES_WAIT_MS))) ||
    (audience === 'current' && !isCloudAccountEpochCurrent(owner))
  ) {
    return HELD;
  }

  const priority = data?.priority ?? inferPriority(data?.type);

  switch (priority) {
    case 'critical':
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      };
    case 'high':
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      };
    case 'normal':
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: true,
      };
    case 'low':
      return {
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: true,
      };
  }
}

/** Takes away what the system showed on its own while the app was too busy to answer. */
async function takeBackIfHeld(notification: Notifications.Notification): Promise<void> {
  try {
    const { shouldShowBanner, shouldShowList } = await presentationOf(notification).catch(
      () => HELD,
    );
    if (shouldShowBanner || shouldShowList) return;
    await Notifications.dismissNotificationAsync(notification.request.identifier);
  } catch (error) {
    console.warn('[notifications] Could not take a notification back:', error);
  }
}

Notifications.setNotificationHandler({
  handleNotification: presentationOf,
  handleError: (_id, error) => {
    if (error instanceof Notifications.NotificationTimeoutError) {
      void takeBackIfHeld(error.info.notification);
    }
  },
});

export interface PushNotificationAccountContext {
  ownerId: string;
  signal: AbortSignal;
  isCurrent: () => boolean;
  getAuthToken: () => Promise<string | null>;
}

function accountContextIsCurrent(accountContext: PushNotificationAccountContext): boolean {
  return !accountContext.signal.aborted && accountContext.isCurrent();
}

let _accountContext: PushNotificationAccountContext | null = null;
let tokenSelectionGeneration = 0;

export type PushRegistrationIssue = 'device_token' | 'server';

let _registrationIssue: PushRegistrationIssue | null = null;

export function getPushRegistrationIssue(): PushRegistrationIssue | null {
  return _registrationIssue;
}

export function setPushAccountContext(accountContext: PushNotificationAccountContext | null): void {
  if (_accountContext !== accountContext || accountContext === null) {
    tokenSelectionGeneration += 1;
    stopPushPreferenceSync();
    _registrationIssue = null;
  }
  _accountContext = accountContext;
}

export type { PushPermissionStatus };

export type PushDeliveryStatus = PushPermissionStatus | 'unregistered';

export async function getPushDeliveryStatus(): Promise<PushDeliveryStatus> {
  const status = await getPushPermissionStatus();
  return status === 'granted' && _registrationIssue ? 'unregistered' : status;
}

export async function getPushPermissionStatus(): Promise<PushPermissionStatus> {
  return toPushPermissionStatus(await Notifications.getPermissionsAsync());
}

// The OS prompt fires exactly once per install, so it is spent from an explicit
// user action after a primer, never from a lifecycle effect (MOBILE-021).
export async function enablePushNotifications(): Promise<PushDeliveryStatus> {
  const current = await getPushPermissionStatus();
  let status = current;
  if (status !== 'granted') {
    status = await trackPushPermissionRequest(() =>
      Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      }),
    );
  }
  if (status !== 'granted') return status;

  await registerAndroidChannels();
  if (_accountContext && accountContextIsCurrent(_accountContext)) {
    await registerForPushNotifications(_accountContext);
  }
  return _registrationIssue ? 'unregistered' : 'granted';
}

/**
 * Makes this phone's push token stop working when the server could not be told
 * that the signed-out account left, so its notifications stop reaching the
 * lock screen. The next registration asks the system for a token again.
 */
export async function stopPushDeliveryToThisDevice(): Promise<void> {
  setPushAccountContext(null);
  await Notifications.unregisterForNotificationsAsync();
}

export async function clearDeliveredNotifications(): Promise<void> {
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['dismiss delivered notifications', () => Notifications.dismissAllNotificationsAsync()],
    ['reset app badge', () => Notifications.setBadgeCountAsync(0)],
  ];
  for (const [label, step] of steps) {
    try {
      await step();
    } catch (error) {
      console.warn(`[notifications] Could not ${label}:`, error);
    }
  }
}

/**
 * The system can leave the push-address request unanswered (seen on the iOS
 * Simulator), and the screen would otherwise keep saying notifications are
 * delivered while no address ever reached AGI Cloud.
 */
function withinPushTokenDeadline<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('The push address request timed out')),
      TIMEOUTS.DEFAULT,
    );
  });
  return Promise.race([request, deadline]).finally(() => clearTimeout(timer));
}

export async function registerForPushNotifications(
  accountContext: PushNotificationAccountContext,
  devicePushToken?: Notifications.DevicePushToken,
): Promise<string | null> {
  if (!accountContextIsCurrent(accountContext)) return null;
  const selectionGeneration = ++tokenSelectionGeneration;
  const selectionIsCurrent = () =>
    selectionGeneration === tokenSelectionGeneration && accountContextIsCurrent(accountContext);
  try {
    if (!selectionIsCurrent()) return null;
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    if (!selectionIsCurrent()) return null;

    if (existingStatus !== 'granted') {
      return null;
    }

    await registerAndroidChannels();
    if (!selectionIsCurrent()) return null;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const tokenData = await withinPushTokenDeadline(
      Notifications.getExpoPushTokenAsync(
        projectId || devicePushToken
          ? {
              ...(projectId ? { projectId } : {}),
              ...(devicePushToken ? { devicePushToken } : {}),
            }
          : undefined,
      ),
    );
    if (!selectionIsCurrent()) return null;
    const pushToken = tokenData.data;

    const { registration, registered } = await sendTokenToBackend(pushToken, accountContext);
    // Discovery ordering ends at POST. Receipt/status ownership follows the exact lifetime.
    if (!registration.isCurrent()) return null;
    if (!registered) {
      _registrationIssue = 'server';
      return null;
    }

    _registrationIssue = null;
    return pushToken;
  } catch (err) {
    if (selectionIsCurrent()) _registrationIssue = 'device_token';
    if (__DEV__) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes('aps-environment')) {
        console.debug('[push] not available in this build (no aps-environment entitlement)');
      } else {
        console.warn('[push] registration skipped (non-fatal):', message);
      }
    }
    return null;
  }
}

async function sendTokenToBackend(token: string, accountContext: PushNotificationAccountContext) {
  const registration = beginPushRegistration(token, accountContext);
  const registered = await postPushRegistration(registration);
  return { registration, registered };
}

export async function scheduleLocalNotification(opts: {
  title: string;
  body: string;
  type: NotificationEventType;
  priority?: NotificationPriority;
  agentId?: string;
  route?: string;
  /** The session a remote-code approval belongs to, so the tap opens it. */
  rootId?: string;
  threadId?: string;
  /** The one approval this notification is about. */
  approvalId?: string;
  conversationId?: string;
  account?: CloudAccountEpoch | null;
}): Promise<void> {
  if (opts.account && !isCloudAccountEpochCurrent(opts.account)) return;
  const priority = opts.priority ?? inferPriority(opts.type);

  const data: NotificationData = {
    type: opts.type,
    priority,
    agentId: opts.agentId,
    route: opts.route,
    ...(opts.account ? { [PUSH_ACCOUNT_BINDING_FIELD]: accountBinding(opts.account.ownerId) } : {}),
    ...(opts.account === null ? { deviceConversation: true } : {}),
    ...(opts.rootId ? { rootId: opts.rootId } : {}),
    ...(opts.threadId ? { threadId: opts.threadId } : {}),
    ...(opts.approvalId ? { approvalId: opts.approvalId } : {}),
    ...(opts.conversationId ? { conversationId: opts.conversationId } : {}),
  };

  const content: Notifications.NotificationContentInput = {
    title: opts.title,
    body: opts.body,
    data: data as unknown as Record<string, unknown>,
    sound: priority === 'critical' || priority === 'high' ? 'default' : undefined,
    badge: 1,
    interruptionLevel: IOS_INTERRUPTION_LEVELS[priority],
  };

  await Notifications.scheduleNotificationAsync({
    content,
    trigger: immediateNotificationTrigger(priority, vibrationAllowed(priority)),
  });
}

const ALLOWED_ROUTE_PREFIXES: ReadonlyArray<{ prefix: string; flag: FeatureKey | null }> = [
  { prefix: '/(app)/companion', flag: 'companion' },
  { prefix: '/(app)/(tabs)/chat', flag: null },
  { prefix: '/(app)/settings', flag: null },
  { prefix: '/(app)/notifications', flag: 'cloudChat' },
  { prefix: '/(app)/schedules', flag: 'schedules' },
  { prefix: '/(app)/tasks', flag: 'cloudTasks' },
  { prefix: '/(app)/chat/', flag: null },
  { prefix: '/(app)/reports', flag: null },
  { prefix: '/(app)/cloud-code', flag: null },
  { prefix: '/(app)/library', flag: null },
  { prefix: '/(app)/artifacts', flag: null },
];

const CONVERSATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCAL_CONVERSATION_ID = /^conv_\d+_[a-z0-9]+$/;
const RELEASE_NOTE_SLUG = /^[a-z0-9-]{1,64}$/;

function readConversationId(data: NotificationData): string | null {
  const id = data.conversationId;
  return typeof id === 'string' && (CONVERSATION_ID.test(id) || LOCAL_CONVERSATION_ID.test(id))
    ? id
    : null;
}

export function releaseNoteUrl(data: NotificationData): string | null {
  const release = data.release;
  if (typeof release !== 'string' || !RELEASE_NOTE_SLUG.test(release)) return null;
  return webContentPageUrl(`/release-notes/${release}`);
}

function openConversation(conversationId: string, navigate = safeNavigate): void {
  navigate({
    pathname: '/(app)/chat/[id]',
    params: { id: conversationId },
  } as Parameters<typeof router.push>[0]);
}

function isAllowedRoute(route: string): boolean {
  return ALLOWED_ROUTE_PREFIXES.some(
    ({ prefix, flag }) => route.startsWith(prefix) && (flag === null || FEATURES[flag]),
  );
}

/**
 * A notification names a screen by path only. Its route never carries query
 * parameters, a fragment, encoding or dot segments, because a parameter can
 * make a screen act on arrival and router.push does not pass the system-link
 * gate. A conversation route must name a real conversation id.
 */
const NOTIFICATION_ROUTE_SHAPE = /^\/\(app\)(?:\/[A-Za-z0-9_()-]+){1,3}$/;
const CHAT_ROUTE_PREFIX = '/(app)/chat/';

function notificationRoute(route: unknown): string | null {
  if (typeof route !== 'string' || !NOTIFICATION_ROUTE_SHAPE.test(route)) return null;
  if (route.startsWith(CHAT_ROUTE_PREFIX)) {
    const conversationId = route.slice(CHAT_ROUTE_PREFIX.length);
    return readConversationId({ type: 'chat_message', conversationId }) ? route : null;
  }
  return ALLOWED_ROUTE_PREFIXES.some(
    ({ prefix, flag }) =>
      (route === prefix || route.startsWith(`${prefix}/`)) && (flag === null || FEATURES[flag]),
  )
    ? route
    : null;
}

let _navigatorReady = false;

export function setNavigatorReady(ready: boolean): void {
  _navigatorReady = ready;
}

function safeNavigate(route: Parameters<typeof router.push>[0], isCurrent = () => true): void {
  let attempts = 0;
  const maxAttempts = 4;

  const attemptPush = () => {
    if (!isCurrent()) return;
    attempts++;
    try {
      router.push(route);
    } catch (err) {
      if (attempts < maxAttempts && !_navigatorReady) {
        setTimeout(attemptPush, 100 * Math.pow(2, attempts - 1));
      } else {
        console.warn('[notifications] Navigation failed after retries:', err);
      }
    }
  };

  if (_navigatorReady) {
    attemptPush();
  } else {
    setTimeout(attemptPush, 50);
  }
}

function companionHomeRoute(): Parameters<typeof router.push>[0] {
  return isAllowedRoute('/(app)/companion')
    ? { pathname: '/(app)/companion' as const }
    : { pathname: '/(app)/notifications' as const };
}

/**
 * Where an approval notification opens.
 *
 * A tap on "approval required" that lands on the list of every session leaves
 * the reader to find the one thing they were asked about, which is the whole
 * reason the notification woke them. The payload names the session it came
 * from, so the tap goes there and carries the approval's own id so the screen
 * can put it in front.
 */
function approvalRoute(data: NotificationData): Parameters<typeof router.push>[0] {
  const companionOpen = isAllowedRoute('/(app)/companion');
  const approvalId = readIdentifier(data, 'approvalId') ?? readIdentifier(data, 'requestId');
  const threadId = readIdentifier(data, 'threadId');
  const rootId = readIdentifier(data, 'rootId');
  if (companionOpen && threadId && rootId) {
    return {
      pathname: '/(app)/companion/code/[threadId]' as const,
      params: { threadId, rootId, ...(approvalId ? { approvalId } : {}) },
    };
  }
  const agentId = readIdentifier(data, 'agentId');
  if (companionOpen && agentId) {
    return {
      pathname: '/(app)/companion/agent/[id]' as const,
      params: { id: agentId, ...(approvalId ? { approvalId } : {}) },
    };
  }
  return companionHomeRoute();
}

const CLOUD_RUN_NOTIFICATION_TYPES: readonly NotificationEventType[] = [
  'agent_approval_needed',
  'agent_paused',
  'agent_failed',
  'task_completed',
];

export function cloudRunNotificationRoute(
  data: NotificationData,
): Parameters<typeof router.push>[0] | null {
  const runId = readIdentifier(data, 'runId');
  if (!runId || !CLOUD_RUN_NOTIFICATION_TYPES.includes(data.type)) return null;
  if (!isAllowedRoute('/(app)/tasks')) return null;
  return { pathname: '/(app)/tasks', params: { runId } } as Parameters<typeof router.push>[0];
}

function readIdentifier(data: NotificationData, key: string): string | null {
  const value = data[key];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function handleNotificationResponse(response: Notifications.NotificationResponse): void {
  const data = response.notification.request.content.data as NotificationData | undefined;
  if (!data) return;

  if (
    response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER &&
    response.actionIdentifier !== AGENT_APPROVAL_REVIEW_ACTION_IDENTIFIER
  ) {
    console.warn('[notifications] Ignored unknown notification action:', response.actionIdentifier);
    return;
  }

  const owner = captureCloudAccountEpoch();
  const audience = notificationAudience(response.notification, owner);
  if (audience === 'other') {
    Alert.alert('Notification for another account', 'Switch accounts to view this notification.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Switch account',
        onPress: () => safeNavigate(_isSignedIn ? ACCOUNT_PICKER_ROUTE : '/(auth)/login'),
      },
    ]);
    return;
  }
  if (audience === 'unbound') {
    safeNavigate({ pathname: '/(app)' as const });
    return;
  }
  const current = () => audience === 'device' || isCloudAccountEpochCurrent(owner);
  const navigate = (route: Parameters<typeof router.push>[0]) => safeNavigate(route, current);
  notificationCenterStore.add(response.notification);
  notePushTypeReceived(data.type);

  const localConversationId = data.type === 'chat_message' ? readConversationId(data) : null;
  if (audience === 'device' && localConversationId) {
    openConversation(localConversationId, navigate);
    return;
  }

  // Local Mode is the app's own front door, so a tap never lands on a sign-in
  // wall. Whatever the notification was about, the app opens (MOBILE-052).
  if (!_isSignedIn) {
    navigate({ pathname: '/(app)' as const });
    return;
  }

  const codeSessionId = readIdentifier(data, 'codeSessionId');
  if (codeSessionId) {
    navigate(
      `/(app)/cloud-code/${encodeURIComponent(codeSessionId)}` as Parameters<typeof router.push>[0],
    );
    return;
  }

  if (readIdentifier(data, 'threadId') && readIdentifier(data, 'rootId')) {
    navigate(approvalRoute(data) as Parameters<typeof router.push>[0]);
    return;
  }

  const runRoute = cloudRunNotificationRoute(data);
  if (runRoute) {
    navigate(runRoute);
    return;
  }

  const researchConversationId =
    data.type === 'research_completed' ? readConversationId(data) : null;
  if (researchConversationId) {
    navigate(
      `/(app)/open/chat/${encodeURIComponent(researchConversationId)}` as Parameters<
        typeof router.push
      >[0],
    );
    return;
  }

  const productLink = readProductLink(data);
  if (productLink) {
    const nativeRoute = nativeRouteForProductLink(productLink);
    if (nativeRoute) {
      navigate(
        (productLink.target === 'chat'
          ? `/(app)/open/${productLink.target}/${encodeURIComponent(productLink.id)}`
          : nativeRoute) as Parameters<typeof router.push>[0],
      );
    } else {
      const fallbackUrl = productLinkWebFallbackUrl(productLink);
      void import('@/lib/safeOpenURL').then(({ openInAppBrowser }) =>
        current() ? openInAppBrowser(fallbackUrl) : undefined,
      );
    }
    return;
  }

  switch (data.type) {
    case 'agent_failed':
    case 'emergency_stop_triggered':
    case 'agent_paused':
      navigate('/(app)/tasks' as Parameters<typeof router.push>[0]);
      break;

    case 'agent_approval_needed':
    case 'approval_pending_escalation':
      navigate(approvalRoute(data) as Parameters<typeof router.push>[0]);
      break;

    case 'task_completed': {
      const route = notificationRoute(data.route);
      if (route) {
        navigate(route as Parameters<typeof router.push>[0]);
      } else {
        if (data.route) {
          console.warn('[notifications] Blocked navigation to disallowed route:', data.route);
        }
        navigate({ pathname: '/(app)' as const });
      }
      break;
    }

    case 'schedule_run':
      if (readConversationId(data)) {
        openConversation(readConversationId(data) as string, navigate);
      } else {
        navigate({ pathname: '/(app)/schedules' as const });
      }
      break;

    case 'schedule_triggered':
      navigate({ pathname: '/(app)/schedules' as const });
      break;

    case 'companion_connected':
      navigate(companionHomeRoute());
      break;

    case 'chat_message':
      if (readConversationId(data)) {
        openConversation(readConversationId(data) as string, navigate);
      } else if (data.route) {
        const route = notificationRoute(data.route);
        if (route) {
          navigate(route as Parameters<typeof router.push>[0]);
        } else {
          console.warn('[notifications] Blocked navigation to disallowed route:', data.route);
          navigate({ pathname: '/(app)/(tabs)/chat' as const });
        }
      } else {
        navigate({ pathname: '/(app)/(tabs)/chat' as const });
      }
      break;

    case 'status_update':
    case 'heartbeat_info':
      navigate({ pathname: '/(app)/notifications' as const });
      break;

    case 'usage_limit_reset':
      navigate({ pathname: '/(app)/(tabs)/chat' as const });
      break;

    case 'research_completed':
      navigate({ pathname: '/(app)/reports' as const });
      break;

    case 'code_session_completed':
    case 'code_session_failed':
    case 'code_session_needs_input':
      navigate({ pathname: '/(app)/cloud-code' as const });
      break;

    case 'product_update': {
      const url = releaseNoteUrl(data);
      if (url) {
        void import('@/lib/safeOpenURL').then(({ openUntrustedUrlInAppBrowser }) =>
          current() ? openUntrustedUrlInAppBrowser(url) : undefined,
        );
      } else {
        navigate({ pathname: '/(app)/notifications' as const });
      }
      break;
    }

    default:
      navigate({ pathname: '/(app)' as const });
      break;
  }
}

export interface NotificationCenterItem {
  id: string;
  title: string;
  body: string;
  data: NotificationData;
  priority: NotificationPriority;
  receivedAt: string;
  read: boolean;
}

type NotificationCenterListener = (items: NotificationCenterItem[]) => void;

const NOTIFICATION_CENTER_KEY = 'notification-center-items';
const NOTIFICATION_CENTER_LIMIT = 50;

function isStoredItem(value: unknown): value is NotificationCenterItem {
  const item = value as NotificationCenterItem | null;
  return (
    typeof item?.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.body === 'string' &&
    typeof item.receivedAt === 'string' &&
    typeof item.read === 'boolean'
  );
}

function readStoredItems(): NotificationCenterItem[] {
  try {
    const raw = storage.getString(NOTIFICATION_CENTER_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isStoredItem) : [];
  } catch {
    return [];
  }
}

const notificationCenterStore = (() => {
  let items: NotificationCenterItem[] = [];
  const listeners = new Set<NotificationCenterListener>();

  function persist(): void {
    try {
      storage.set(NOTIFICATION_CENTER_KEY, JSON.stringify(items));
    } catch (err) {
      console.warn('[notifications] Could not persist notification history:', err);
    }
  }

  function commit(next: NotificationCenterItem[]): void {
    const seen = new Set<string>();
    items = next
      .filter((item) => !seen.has(item.id) && seen.add(item.id))
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))
      .slice(0, NOTIFICATION_CENTER_LIMIT);
    persist();
    for (const listener of listeners) {
      listener([...items]);
    }
    Notifications.setBadgeCountAsync(items.filter((item) => !item.read).length).catch((err) => {
      console.warn('[notifications] Failed to update badge count:', err);
    });
  }

  return {
    getAll: (): NotificationCenterItem[] => [...items],

    hydrate: (): void => {
      commit([...items, ...readStoredItems()]);
    },

    add: (notification: Notifications.Notification): void => {
      const content = notification.request.content;
      const data = (content.data ?? {}) as NotificationData;

      commit([
        {
          id: notification.request.identifier,
          title: content.title ?? '',
          body: content.body ?? '',
          data,
          priority: data.priority ?? inferPriority(data.type),
          receivedAt: new Date().toISOString(),
          read: false,
        },
        ...items,
      ]);
    },

    markRead: (id: string): void => {
      commit(items.map((item) => (item.id === id ? { ...item, read: true } : item)));
    },

    markAllRead: (): void => {
      commit(items.map((item) => ({ ...item, read: true })));
    },

    clear: (): void => {
      commit([]);
    },

    subscribe: (listener: NotificationCenterListener): (() => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getUnreadCount: (): number => items.filter((i) => !i.read).length,
  };
})();

whenMmkvReady(() => {
  notificationCenterStore.hydrate();
});

export { notificationCenterStore };

import { useEffect, useState } from 'react';

export function useNotificationCenter(): {
  items: NotificationCenterItem[];
  unreadCount: number;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clear: () => void;
} {
  const [items, setItems] = useState<NotificationCenterItem[]>(notificationCenterStore.getAll());

  useEffect(() => {
    const unsub = notificationCenterStore.subscribe(setItems);
    return unsub;
  }, []);

  return {
    items,
    unreadCount: items.filter((i) => !i.read).length,
    markRead: notificationCenterStore.markRead,
    markAllRead: notificationCenterStore.markAllRead,
    clear: notificationCenterStore.clear,
  };
}

interface NotificationListenerLifetime {
  active: boolean;
  subscriptions: Notifications.Subscription[];
}

let notificationListenerLifetime: NotificationListenerLifetime | null = null;

function retireNotificationListeners(lifetime: NotificationListenerLifetime): void {
  if (!lifetime.active) return;
  lifetime.active = false;
  for (const subscription of lifetime.subscriptions) subscription.remove();
  if (notificationListenerLifetime === lifetime) {
    notificationListenerLifetime = null;
    tokenSelectionGeneration += 1;
    stopPushPreferenceSync();
  }
}

export function setupNotificationListeners(
  accountContext: PushNotificationAccountContext | null = null,
): () => void {
  if (notificationListenerLifetime) retireNotificationListeners(notificationListenerLifetime);
  if (accountContext) setPushAccountContext(accountContext);
  const lifetime: NotificationListenerLifetime = { active: true, subscriptions: [] };
  notificationListenerLifetime = lifetime;
  const isCurrent = () => lifetime.active && notificationListenerLifetime === lifetime;

  lifetime.subscriptions.push(
    Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as NotificationData | undefined;
      const audience = notificationAudience(notification, captureCloudAccountEpoch());
      if (
        isCurrent() &&
        (audience === 'current' || audience === 'device') &&
        !isReplyForOpenConversation(data)
      ) {
        notificationCenterStore.add(notification);
      }
    }),
    Notifications.addNotificationResponseReceivedListener((response) => {
      if (isCurrent()) handleNotificationResponse(response);
    }),
    Notifications.addPushTokenListener((newToken) => {
      if (!isCurrent()) return;
      const current = _accountContext;
      if (current && accountContextIsCurrent(current)) {
        // The listener receives the raw APNs/FCM token, and fires on every native
        // registration, including the one inside getExpoPushTokenAsync. The server
        // delivers only to Expo tokens, so the native token is exchanged for its Expo
        // token; passing it skips a second native registration that would fire this
        // listener again. The new lookup supersedes any older one still outstanding.
        void registerForPushNotifications(current, newToken);
      }
    }),
  );

  return () => retireNotificationListeners(lifetime);
}

export async function handleInitialNotification(): Promise<void> {
  const response = await Notifications.getLastNotificationResponseAsync();
  if (response) {
    handleNotificationResponse(response);
  }
}

function inferPriority(type: NotificationEventType | undefined): NotificationPriority {
  switch (type) {
    case 'agent_failed':
    case 'emergency_stop_triggered':
    case 'code_session_failed':
      return 'critical';
    case 'agent_approval_needed':
    case 'approval_pending_escalation':
    case 'code_session_needs_input':
      return 'high';
    case 'task_completed':
    case 'research_completed':
    case 'code_session_completed':
    case 'agent_paused':
    case 'schedule_triggered':
    case 'companion_connected':
    case 'chat_message':
      return 'normal';
    case 'status_update':
    case 'heartbeat_info':
      return 'low';
    default:
      return 'normal';
  }
}

export function getPriorityLabel(priority: NotificationPriority): string {
  switch (priority) {
    case 'critical':
      return 'Critical';
    case 'high':
      return 'High';
    case 'normal':
      return 'Normal';
    case 'low':
      return 'Low';
  }
}
