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

/**
 * A sign-out keeps the phone's row only when a session of the same account
 * whose lifetime on this phone opened after the releasing session's wrote it.
 * A row an older session wrote (one that ended without a release reaching the
 * server) and a row written before 0474 are deleted. The releasing session's
 * own lifetime row exists here: the statement before this one wrote it.
 */
const RELEASE_SESSION_DEVICE_SQL = `delete from public.mobile_devices as device
   where device.id = $1 and device.user_id = $2
     and not exists (
       select 1
         from public.mobile_push_session_lifetimes as writer
         join public.mobile_push_session_lifetimes as releasing
           on releasing.device_id = writer.device_id
          and releasing.user_id = writer.user_id
          and releasing.identity_session_id = $3
        where writer.device_id = device.id
          and writer.user_id = device.user_id
          and writer.identity_session_id = device.registration_session_id
          and writer.identity_session_id <> $3
          and writer.created_at > releasing.created_at
     )`;

/**
 * An ended lifetime refuses late registrations only while a credential of its
 * session can still be presented, so it is kept for ENDED_LIFETIME_RETENTION_DAYS,
 * far beyond the identity provider's session-token lifetime. An open lifetime
 * untouched for IDLE_LIFETIME_RETENTION_DAYS is dropped too: its session's
 * next registration opens it again. Scoped to one account, which the index on
 * user_id serves.
 */
export const ENDED_LIFETIME_RETENTION_DAYS = 1;
export const IDLE_LIFETIME_RETENTION_DAYS = 90;

const PRUNE_SESSION_LIFETIMES_SQL = `delete from public.mobile_push_session_lifetimes
   where user_id = $1
     and identity_session_id <> $2
     and (
       (ended_at is not null and ended_at < now() - make_interval(days => $3))
       or (ended_at is null and updated_at < now() - make_interval(days => $4))
     )`;

async function pruneSessionLifetimes(
  tx: DatabaseAdapter,
  userId: string,
  identitySessionId: string,
): Promise<void> {
  await tx.execute(PRUNE_SESSION_LIFETIMES_SQL, [
    userId,
    identitySessionId,
    ENDED_LIFETIME_RETENTION_DAYS,
    IDLE_LIFETIME_RETENTION_DAYS,
  ]);
}

/**
 * Registers a phone's push token for one account and session. The device id
 * comes from the client and the row that holds it may belong to another
 * account, so `ownerDb` is the schema owner. Every statement is constrained by
 * the caller's id except the takeover probe, which reads the row by device id
 * to find another account's holder, and the delete of that holder's row, which
 * names the holder and this phone token. Everything runs in one transaction that first takes this session's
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
    await pruneSessionLifetimes(tx, userId, identitySessionId);
    return 'registered';
  });
}

/**
 * token clears the push token and keeps the row; device gives the phone back
 * when an account leaves it but its session stays (an account switch);
 * session also ends the session's registration lifetime on this phone, which
 * waits for a registration holding it and then deletes, in a later statement,
 * whatever that registration committed. Only a row a newer session of the same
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
      await pruneSessionLifetimes(tx, userId, identitySessionId);
    });
    return;
  }
  await db.execute(release.kind === 'device' ? RELEASE_DEVICE_SQL : CLEAR_PUSH_TOKEN_SQL, [
    deviceId,
    userId,
  ]);
}
