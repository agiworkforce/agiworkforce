import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

export interface MobilePushRegistration {
  deviceId: string;
  userId: string;
  identitySessionId: string;
  pushToken: string;
  platform: string | null;
  name: string | null;
  preferencesJson: string | null;
}

/** registered: the phone's row now holds this token. foreign: another account's phone token holds the row. ended: this session signed out on this phone. */
export type MobilePushRegistrationOutcome = 'registered' | 'foreign' | 'ended';

export type MobilePushReleaseTarget = { deviceId: string; userId: string } & (
  { kind: 'token' | 'device' } | { kind: 'session'; identitySessionId: string }
);

/**
 * Opens, or re-enters, this session's registration lifetime on this phone and
 * locks it for the transaction. Returns no row once a sign-out ended it.
 */
const OPEN_SESSION_LIFETIME_SQL = `insert into public.mobile_push_session_lifetimes
     (device_id, user_id, identity_session_id)
   values ($1, $2, $3)
   on conflict (device_id, user_id, identity_session_id) do update
     set updated_at = now()
   where public.mobile_push_session_lifetimes.ended_at is null
   returning device_id`;

const END_SESSION_LIFETIME_SQL = `insert into public.mobile_push_session_lifetimes
     (device_id, user_id, identity_session_id, ended_at)
   values ($1, $2, $3, now())
   on conflict (device_id, user_id, identity_session_id) do update
     set ended_at = coalesce(public.mobile_push_session_lifetimes.ended_at, now())`;

const CLEAR_PUSH_TOKEN_SQL = `update public.mobile_devices
     set push_token = null, updated_at = now()
   where id = $1 and user_id = $2`;

const RELEASE_DEVICE_SQL = `delete from public.mobile_devices
   where id = $1 and user_id = $2`;

const RELEASE_SESSION_DEVICE_SQL = `delete from public.mobile_devices
   where id = $1 and user_id = $2
     and (registration_session_id is null or registration_session_id = $3)`;

/**
 * Registers a phone's push token for one account and session. The device id
 * comes from the client and the row that holds it may belong to another
 * account, so `ownerDb` is the schema owner and every statement names the
 * caller. Everything runs in one transaction that first takes this session's
 * lifetime row: a sign-out release ends that row before it deletes the phone's
 * row, so a registration admitted before the sign-out either commits first and
 * is then deleted, or finds the lifetime ended and writes nothing, including
 * the hand-over of another account's row below.
 */
export function registerMobilePushDevice(
  ownerDb: DatabaseAdapter,
  registration: MobilePushRegistration,
): Promise<MobilePushRegistrationOutcome> {
  const { deviceId, userId, identitySessionId, pushToken } = registration;
  return ownerDb.transaction(async (tx) => {
    const live = await tx.query<{ device_id: string }>(OPEN_SESSION_LIFETIME_SQL, [
      deviceId,
      userId,
      identitySessionId,
    ]);
    if (!live[0]) return 'ended';

    const existing = await tx.query<{ user_id: string; push_token: string | null }>(
      `select user_id, push_token from public.mobile_devices where id = $1 limit 1 for update`,
      [deviceId],
    );
    const previous = existing[0];
    if (previous && previous.user_id !== userId) {
      // Another account's row for this id may be replaced only when it is that
      // account's registration on this same phone: it holds the token this
      // caller now presents, or no token because that account signed out. A
      // sign-out whose clean-up never reached the server must not lock the next
      // account on the phone out of push for good.
      if (previous.push_token !== null && previous.push_token !== pushToken) return 'foreign';
      await tx.execute(
        `delete from public.mobile_devices
          where id = $1 and user_id = $2 and (push_token is null or push_token = $3)`,
        [deviceId, previous.user_id, pushToken],
      );
    }
    // A phone's push token reaches one account: the one that registered it last.
    await tx.execute(
      `update public.mobile_devices set push_token = null, updated_at = now()
        where push_token = $1 and user_id <> $2`,
      [pushToken, userId],
    );
    await tx.execute(
      `insert into public.mobile_devices
         (id, user_id, platform, name, push_token, push_preferences, registration_session_id,
          updated_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
       on conflict (id) do update set
         push_token          = excluded.push_token,
         platform            = coalesce(excluded.platform, public.mobile_devices.platform),
         name                = coalesce(excluded.name, public.mobile_devices.name),
         push_preferences    = coalesce(
           excluded.push_preferences,
           public.mobile_devices.push_preferences
         ),
         registration_session_id = excluded.registration_session_id,
         updated_at          = now()
       where public.mobile_devices.user_id = excluded.user_id`,
      [
        deviceId,
        userId,
        registration.platform,
        registration.name,
        pushToken,
        registration.preferencesJson,
        identitySessionId,
      ],
    );
    return 'registered';
  });
}

/**
 * token clears the push token and keeps the row; device gives the phone back
 * when an account leaves it but its session stays (an account switch);
 * session also ends the session's registration lifetime on this phone, which
 * waits for a registration holding it and then deletes, in a later statement,
 * whatever that registration committed. A row a newer session of the same
 * account wrote is left alone.
 */
export async function releaseMobilePushDevice(
  db: DatabaseAdapter,
  release: MobilePushReleaseTarget,
): Promise<void> {
  const { deviceId, userId } = release;
  if (release.kind === 'session') {
    const { identitySessionId } = release;
    await db.transaction(async (tx) => {
      await tx.execute(END_SESSION_LIFETIME_SQL, [deviceId, userId, identitySessionId]);
      await tx.execute(RELEASE_SESSION_DEVICE_SQL, [deviceId, userId, identitySessionId]);
    });
    return;
  }
  await db.execute(release.kind === 'device' ? RELEASE_DEVICE_SQL : CLEAR_PUSH_TOKEN_SQL, [
    deviceId,
    userId,
  ]);
}
