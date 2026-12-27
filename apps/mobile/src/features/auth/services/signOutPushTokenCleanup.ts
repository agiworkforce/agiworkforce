import { SURFACE_TOKEN_HEADER } from '@agiworkforce/types';
import { API_URL, TIMEOUTS } from '@/lib/constants';
import { getDeviceId } from '@/lib/deviceId';
import { secureFetch } from '@/services/secureFetch';

const PUSH_TOKEN_PATH = '/api/mobile/push-token';
const RELEASE_PARAM = 'release';
const CREDENTIAL_REJECTED_STATUS = 401;

export class PushTokenCleanupCredentialRejectedError extends Error {
  constructor(readonly status: number) {
    super(`Push-token sign-out cleanup credential was rejected with HTTP ${status}`);
    this.name = 'PushTokenCleanupCredentialRejectedError';
  }
}

/**
 * `device`: the account leaves this phone but its session stays signed in (a
 * switch or an added account). `session`: the session signs out, and the
 * server also refuses any registration that session made which lands later.
 */
export type PushDeviceRelease = 'device' | 'session';

/**
 * Gives this phone back when an account leaves it, by sign-out or a switch.
 * A proof captured beside the token goes with it, because none can be made once the session is over.
 * Clearing only the token left the device row owned by the account that left,
 * and the server then refused the next account's registration on this phone.
 */
export async function releasePushDeviceRegistration(
  capturedClerkToken: string,
  release: PushDeviceRelease = 'device',
  surfaceProof: string | null = null,
): Promise<void> {
  const token = capturedClerkToken.trim();
  if (!token) return;

  const configuredApi = new URL(API_URL);
  if (
    configuredApi.protocol !== 'https:' ||
    configuredApi.username !== '' ||
    configuredApi.password !== ''
  ) {
    throw new Error('Push-token sign-out cleanup requires a credential-free HTTPS API origin');
  }

  const endpoint = new URL(PUSH_TOKEN_PATH, configuredApi);
  if (endpoint.origin !== configuredApi.origin || endpoint.pathname !== PUSH_TOKEN_PATH) {
    throw new Error('Push-token sign-out cleanup endpoint failed its exact-path guard');
  }

  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new Error('Push-token sign-out cleanup timed out'));
    }, TIMEOUTS.SIGN_OUT_CLEANUP);
  });

  try {
    await Promise.race([
      (async () => {
        endpoint.searchParams.set('deviceId', await getDeviceId());
        endpoint.searchParams.set(RELEASE_PARAM, release);
        if (controller.signal.aborted) return;

        const response = await secureFetch(endpoint.toString(), {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
            ...(surfaceProof ? { [SURFACE_TOKEN_HEADER]: surfaceProof } : {}),
            'X-Requested-With': 'XMLHttpRequest',
          },
          signal: controller.signal,
        });
        if (response.status === CREDENTIAL_REJECTED_STATUS) {
          throw new PushTokenCleanupCredentialRejectedError(response.status);
        }
        if (!response.ok) {
          throw new Error(`Push-token sign-out cleanup failed with HTTP ${response.status}`);
        }
      })(),
      timeout,
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
