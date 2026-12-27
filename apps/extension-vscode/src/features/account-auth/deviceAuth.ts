import * as vscode from 'vscode';
import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';
import { DeviceTokenErrorSchema, type AccountDenialReason } from '@agiworkforce/cloud-contracts';
import {
  pollDeviceAuthorization as pollSharedDeviceAuthorization,
  refreshDeviceSession as refreshSharedDeviceSession,
  requestDeviceAuthorization as requestSharedDeviceAuthorization,
  slowedDevicePollIntervalMs,
  type DeviceAuthorizationPollResult as SharedPollResult,
  type DeviceAuthorizationPost,
  type DeviceAuthorizationRequest,
  type DeviceSessionRefreshResult as SharedRefreshResult,
} from '@agiworkforce/client-runtime';
import { noticeText } from '../../platform/noticeText';
import {
  clearAccountToken,
  getAccountRefreshToken,
  getAccountToken,
  getCloudWebOrigin,
  setAccountToken,
} from '../../utils/api';
import { boundedRefusalText, connectionFailureMessage } from '../../utils/accountRefusal';
import { getExtensionUserAgent } from '../../platform/version';
import { describeRemoteEnvironment } from '../../platform/remoteEnvironment';
import { presentDeviceCode } from './deviceCodeActions';
import {
  accountStandingFromDeviceRefusal,
  reportAccountStanding,
} from '../account-notice/accountStanding';

const REQUEST_TIMEOUT_MS = 10_000;
const ACCOUNT_UNAVAILABLE_FALLBACK = 'This AGI Cloud account cannot be used right now.';
const SIGN_IN_REJECTED_FALLBACK =
  'AGI Cloud could not complete the device sign-in request. Start again.';
const BROWSER_OPEN_CONFIRM_TIMEOUT_MS = 2_500;
const REMOTE_BROWSER_OPEN_CONFIRM_TIMEOUT_MS = 8_000;

export type DeviceAuthPost = DeviceAuthorizationPost;
export type { DeviceAuthorizationRequest };

/**
 * A refusal for an account the server will not issue a credential to. The shared
 * client reduces it to a sentence; the page that resolves it is read from the
 * same response here, because the shared result has nowhere to carry it.
 */
export interface DeviceAccountUnavailable {
  kind: 'account-unavailable';
  message: string;
  reason?: AccountDenialReason;
  recoveryUrl?: string;
}

export type DeviceAuthorizationPollResult =
  | Exclude<SharedPollResult, { kind: 'rejected' }>
  | { kind: 'rejected'; message: string }
  | DeviceAccountUnavailable;
export type DeviceSessionRefreshResult =
  Exclude<SharedRefreshResult, { kind: 'account-unavailable' }> | DeviceAccountUnavailable;

/** Wraps `post` so the last response body can be read again after the shared client has consumed it. */
function recordingPost(post: DeviceAuthPost): { post: DeviceAuthPost; lastBody: () => string } {
  let body = '';
  return {
    post: async (url, payload, headers) => {
      const response = await (headers === undefined
        ? post(url, payload)
        : post(url, payload, headers));
      body = response.body;
      return response;
    },
    lastBody: () => body,
  };
}

function accountUnavailableIn(
  body: string,
): { description: string; reason?: AccountDenialReason; recoveryUrl?: string } | null {
  try {
    const parsed = DeviceTokenErrorSchema.safeParse(JSON.parse(body));
    if (!parsed.success || parsed.data.error !== 'account_unavailable') return null;
    return {
      description: parsed.data.error_description,
      ...(parsed.data.reason === undefined ? {} : { reason: parsed.data.reason }),
      ...(parsed.data.recovery_url === undefined ? {} : { recoveryUrl: parsed.data.recovery_url }),
    };
  } catch {
    return null;
  }
}

export type DeviceAuthOpenExternal = (url: string) => PromiseLike<boolean>;
export type DeviceAuthBrowserOpenResult = 'opened' | 'rejected' | 'unconfirmed';

/**
 * A remote window forwards openExternal to the local client, so the round trip
 * is slower than a local one and a short confirm window reads as a failure.
 */
export function deviceAuthorizationOpenTimeoutMs(remoteName: string | undefined): number {
  return describeRemoteEnvironment(remoteName).kind === 'local'
    ? BROWSER_OPEN_CONFIRM_TIMEOUT_MS
    : REMOTE_BROWSER_OPEN_CONFIRM_TIMEOUT_MS;
}

export function describeDeviceAuthorizationBrowser(remoteName: string | undefined): string {
  const remote = describeRemoteEnvironment(remoteName);
  return remote.kind === 'local'
    ? 'The approval page opens in the browser on this computer.'
    : `VS Code is connected to ${remote.label}, so the approval page opens in the browser on your own computer and not on ${remote.label}.`;
}

const postJson: DeviceAuthPost = (urlString, payload, headers) =>
  new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const transport = url.protocol === 'http:' ? http : https;
    const data = JSON.stringify(payload);
    const request = transport.request(
      {
        method: 'POST',
        hostname: url.hostname,
        path: `${url.pathname}${url.search}`,
        port: url.port || (url.protocol === 'http:' ? 80 : 443),
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          'User-Agent': getExtensionUserAgent(),
          ...headers,
        },
        timeout: REQUEST_TIMEOUT_MS,
      },
      (response) => {
        let body = '';
        response.on('data', (chunk) => {
          body += String(chunk);
        });
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
      },
    );
    request.on('error', reject);
    request.on('timeout', () =>
      request.destroy(new Error('device authorization request timed out')),
    );
    request.write(data);
    request.end();
  });

export function requestDeviceAuthorization(
  origin: string,
  post: DeviceAuthPost = postJson,
): Promise<DeviceAuthorizationRequest> {
  return requestSharedDeviceAuthorization(origin, post, 'vscode');
}

/**
 * The editor's view of one poll. A server fault (HTTP 5xx) is its own kind so
 * the loop can keep polling through a short outage instead of throwing away a
 * code the person may be approving right now; an unreadable answer is a
 * rejection with a message, never an exception out of the progress.
 */
export type EditorDeviceAuthorizationPollResult =
  DeviceAuthorizationPollResult | { kind: 'service-fault'; message: string };

const UNREADABLE_CREDENTIAL_MESSAGE =
  'AGI Cloud sent a sign-in answer the editor could not read. Start the sign-in again.';

export async function pollDeviceAuthorization(
  origin: string,
  deviceCode: string,
  post: DeviceAuthPost = postJson,
): Promise<EditorDeviceAuthorizationPollResult> {
  let lastStatus = 0;
  let lastBody = '';
  const observedPost: DeviceAuthPost = async (url, payload, headers) => {
    const response = await (headers === undefined
      ? post(url, payload)
      : post(url, payload, headers));
    lastStatus = response.status;
    lastBody = response.body;
    return response;
  };
  let result: SharedPollResult;
  try {
    result = await pollSharedDeviceAuthorization(origin, deviceCode, observedPost);
  } catch {
    return { kind: 'rejected', message: UNREADABLE_CREDENTIAL_MESSAGE };
  }
  if (result.kind !== 'rejected') return result;
  const unavailable = accountUnavailableIn(lastBody);
  if (unavailable !== null) {
    return {
      kind: 'account-unavailable',
      message: boundedRefusalText(unavailable.description) ?? ACCOUNT_UNAVAILABLE_FALLBACK,
      ...(unavailable.reason === undefined ? {} : { reason: unavailable.reason }),
      ...(unavailable.recoveryUrl === undefined ? {} : { recoveryUrl: unavailable.recoveryUrl }),
    };
  }
  const message = boundedRefusalText(result.message) ?? SIGN_IN_REJECTED_FALLBACK;
  return lastStatus >= 500 ? { kind: 'service-fault', message } : { kind: 'rejected', message };
}

/** Consecutive server faults the editor waits through before it gives up. */
export const MAX_CONSECUTIVE_POLL_FAULTS = 3;

export async function refreshDeviceSession(
  origin: string,
  refreshToken: string,
  post: DeviceAuthPost = postJson,
): Promise<DeviceSessionRefreshResult> {
  const recorded = recordingPost(post);
  const result = await refreshSharedDeviceSession(origin, refreshToken, recorded.post);
  if (result.kind !== 'account-unavailable') return result;
  const unavailable = accountUnavailableIn(recorded.lastBody());
  return {
    kind: 'account-unavailable',
    message: boundedRefusalText(result.message) ?? ACCOUNT_UNAVAILABLE_FALLBACK,
    ...(unavailable?.reason === undefined ? {} : { reason: unavailable.reason }),
    ...(unavailable?.recoveryUrl === undefined ? {} : { recoveryUrl: unavailable.recoveryUrl }),
  };
}

export async function revokeDeviceAuthorization(
  gatewayOrigin: string,
  credentials: { token?: string; refreshToken?: string },
  post: DeviceAuthPost = postJson,
): Promise<boolean> {
  try {
    const response = await post(
      `${new URL(gatewayOrigin).origin}/api/auth/logout`,
      credentials.refreshToken === undefined ? {} : { refresh_token: credentials.refreshToken },
      {
        ...(credentials.token === undefined
          ? {}
          : { Authorization: `Bearer ${credentials.token}` }),
        'X-Requested-With': 'XMLHttpRequest',
      },
    );
    return response.status >= 200 && response.status < 300;
  } catch {
    return false;
  }
}

export function tryOpenDeviceAuthorizationUrl(
  url: string,
  openExternal: DeviceAuthOpenExternal = (target) =>
    vscode.env.openExternal(vscode.Uri.parse(target)),
  timeoutMs = BROWSER_OPEN_CONFIRM_TIMEOUT_MS,
): Promise<DeviceAuthBrowserOpenResult> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: DeviceAuthBrowserOpenResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    const timeout = setTimeout(() => finish('unconfirmed'), timeoutMs);
    void Promise.resolve(openExternal(url))
      .then((opened) => finish(opened ? 'opened' : 'rejected'))
      .catch(() => finish('rejected'));
  });
}

/// Resolves true once the editor holds a session. It does not announce the
/// sign-in: the caller says "Signed in." only when the agent can run as well.
///
/// `post` and `openExternal` are injectable for the same reason the lower-level
/// functions take them: the approved token has to be observed going into
/// SecretStorage and nowhere else, and that cannot be asserted through a real
/// network round trip.
export async function signInToAgiCloud(
  secrets: vscode.SecretStorage,
  post: DeviceAuthPost = postJson,
  openExternal: DeviceAuthOpenExternal = (target) =>
    vscode.env.openExternal(vscode.Uri.parse(target)),
): Promise<boolean> {
  const origin = getCloudWebOrigin();
  let authorization: DeviceAuthorizationRequest;
  try {
    authorization = await requestDeviceAuthorization(origin, post);
  } catch (error) {
    const offline = connectionFailureMessage(error);
    vscode.window.showErrorMessage(
      noticeText(
        offline !== undefined
          ? `Could not start AGI Cloud sign-in: ${offline}.`
          : error instanceof Error
            ? error.message
            : 'Could not start AGI Cloud sign-in.',
      ),
    );
    return false;
  }

  const whereTheBrowserOpens = describeDeviceAuthorizationBrowser(vscode.env.remoteName);
  const browserOpenResult = await tryOpenDeviceAuthorizationUrl(
    authorization.verificationUrl,
    openExternal,
    deviceAuthorizationOpenTimeoutMs(vscode.env.remoteName),
  );
  // A page that did not open (or could not be confirmed) keeps the device code
  // alive: the progress names the link and the code, and polling continues, so
  // opening the link by hand still completes this sign-in.
  const prompt = presentDeviceCode(
    authorization.userCode,
    authorization.verificationUrl,
    browserOpenResult === 'opened' ? 'opened' : 'not-opened',
    whereTheBrowserOpens,
  );
  try {
    return await vscode.window.withProgress<boolean>(
      {
        location: vscode.ProgressLocation.Notification,
        title: 'Signing in…',
        cancellable: true,
      },
      async (progress, cancelToken) => {
        progress.report({ message: prompt.message });
        const deadline = Date.now() + authorization.expiresInMs;
        let pollIntervalMs = authorization.pollIntervalMs;
        let consecutiveFaults = 0;

        while (Date.now() + pollIntervalMs <= deadline) {
          if (cancelToken.isCancellationRequested || prompt.isCancelled()) return false;
          await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
          if (cancelToken.isCancellationRequested || prompt.isCancelled()) return false;

          const result = await pollDeviceAuthorization(origin, authorization.deviceCode, post);
          if (result.kind === 'service-fault') {
            consecutiveFaults += 1;
            if (consecutiveFaults < MAX_CONSECUTIVE_POLL_FAULTS) continue;
            vscode.window.showErrorMessage(noticeText(result.message));
            return false;
          }
          consecutiveFaults = 0;
          if (result.kind === 'slow_down') {
            pollIntervalMs = slowedDevicePollIntervalMs(pollIntervalMs, result);
            continue;
          }
          if (result.kind === 'approved') {
            await setAccountToken(secrets, result.token, result.expiresAt, result.refreshToken);
            return true;
          }
          if (result.kind === 'denied') {
            vscode.window.showWarningMessage('Sign-in was denied.');
            return false;
          }
          if (result.kind === 'expired') {
            vscode.window.showWarningMessage('Sign-in expired. Start again.');
            return false;
          }
          if (result.kind === 'account-unavailable') {
            // A refusal, not a failed attempt: the sidebar names the account's state
            // and the page that resolves it, which a toast cannot.
            reportAccountStanding(
              accountStandingFromDeviceRefusal(result.message, result.recoveryUrl, result.reason),
            );
            void vscode.commands.executeCommand('agi-workforce.sidebar.focus');
            return false;
          }
          if (result.kind === 'rejected') {
            vscode.window.showErrorMessage(noticeText(result.message));
            return false;
          }
        }

        vscode.window.showWarningMessage('Sign-in timed out. Please try again.');
        return false;
      },
    );
  } finally {
    prompt.settle();
  }
}

export async function signOutOfAgiCloud(
  secrets: vscode.SecretStorage,
  post: DeviceAuthPost = postJson,
): Promise<boolean> {
  const token = await getAccountToken(secrets, { renew: false, includeShared: false });
  const refreshToken = await getAccountRefreshToken(secrets);
  const revoked =
    token === undefined && refreshToken === undefined
      ? true
      : await revokeDeviceAuthorization(
          getCloudWebOrigin(),
          {
            ...(token === undefined ? {} : { token }),
            ...(refreshToken === undefined ? {} : { refreshToken }),
          },
          post,
        );

  await clearAccountToken(secrets);

  if (revoked) {
    vscode.window.showInformationMessage('Signed out of AGI Cloud.');
  } else {
    vscode.window.showWarningMessage(
      'Signed out locally, but AGI Cloud could not confirm revocation. The session will expire automatically.',
    );
  }
  return revoked;
}
