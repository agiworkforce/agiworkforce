import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { modelRegistry } from '@agiworkforce/model-registry';

import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';

/**
 * Inference restrictions a deploy rollback cannot reopen (policy finding W16).
 *
 * A route held for a legal, privacy, security or qualification reason used to
 * be held only by the compiled catalog, so a rollback to an older catalog
 * served it again. The effective set is now the running catalog's own
 * restrictions plus every active row of `mandatory_inference_restrictions`
 * (migration 0453), and every catalog restriction is promoted into that table
 * the first time an instance runs the catalog that holds it. An older catalog
 * can only add restrictions, never remove one.
 *
 * Lifting is an audited admin action that writes a new revision; rows are
 * never deleted (the table's trigger refuses it). The store's revision only
 * grows, so a reader that has seen revision N refuses an answer below N (a
 * restored or stale replica) and keeps its last set. An unreadable store keeps
 * the last set; a cold instance that has never read refuses.
 *
 * Applies to managed traffic everywhere admission reads the kill switches. A
 * rollback to a build from before this module is not covered: that build does
 * not read the table.
 */

export type MandatorySubjectKind = 'route' | 'model' | 'developer' | 'operator' | 'gateway';

export interface MandatorySubject {
  kind: MandatorySubjectKind;
  id: string;
  reason: string;
}

export interface MandatoryRestrictionSet {
  revision: number;
  subjects: readonly MandatorySubject[];
}

export interface MandatoryRestrictionStore {
  /** Records each subject that has no active row; never lifts or deletes. */
  promote(subjects: readonly MandatorySubject[]): Promise<void>;
  readActive(): Promise<MandatoryRestrictionSet>;
  /** An operator's own restriction; a subject already restricted keeps its row. */
  impose(input: {
    kind: MandatorySubjectKind;
    id: string;
    actorUserId: string;
    reason: string;
  }): Promise<{ imposed: boolean; revision: number | null }>;
  lift(input: {
    kind: MandatorySubjectKind;
    id: string;
    actorUserId: string;
    reason: string;
  }): Promise<{ lifted: boolean; revision: number | null }>;
}

export type MandatoryRestrictionRead =
  { status: 'read'; set: MandatoryRestrictionSet } | { status: 'unverifiable' };

interface RouteReachView {
  developer?: string;
  operator?: string;
  gateway?: string;
  downstream?: { mode: string; operators?: readonly string[] };
}

/** Every id routing compares a hold against, by kind. A hold on any other id stops nothing. */
export function restrictableSubjects(): Readonly<Record<MandatorySubjectKind, readonly string[]>> {
  const developers = new Set<string>();
  const operators = new Set<string>();
  const gateways = new Set<string>();
  const routes = modelRegistry.routes as unknown as Readonly<Record<string, RouteReachView>>;
  for (const { developer, operator, gateway, downstream } of Object.values(routes)) {
    if (developer) developers.add(developer);
    if (gateway) gateways.add(gateway);
    const reached = gateway
      ? downstream?.mode === 'pinned'
        ? (downstream.operators ?? [])
        : []
      : operator
        ? [operator]
        : [];
    for (const id of reached) operators.add(id);
  }
  return {
    route: Object.keys(modelRegistry.routes).sort(),
    model: Object.keys(modelRegistry.models).sort(),
    developer: [...developers].sort(),
    operator: [...operators].sort(),
    gateway: [...gateways].sort(),
  };
}

interface CatalogRouteView {
  commercialStatus?: string;
  qualification?: { status: string; reasons: readonly string[] };
}

const QUALIFIED = 'qualified';
const BLOCKED_COMMERCIAL_STATUS = 'blocked';

/** What a catalog restricts, as store subjects: every unqualified or blocked route. */
export function catalogMandatorySubjects(
  routes: Readonly<Record<string, CatalogRouteView>>,
): MandatorySubject[] {
  const subjects: MandatorySubject[] = [];
  for (const [routeId, route] of Object.entries(routes)) {
    const qualification = route.qualification;
    if (qualification && qualification.status !== QUALIFIED) {
      subjects.push({
        kind: 'route',
        id: routeId,
        reason: `catalog qualification ${qualification.status} (${qualification.reasons.join(', ') || 'no reason recorded'})`,
      });
    } else if (route.commercialStatus === BLOCKED_COMMERCIAL_STATUS) {
      subjects.push({ kind: 'route', id: routeId, reason: 'catalog commercial status blocked' });
    }
  }
  return subjects.sort((a, b) => a.id.localeCompare(b.id));
}

interface ActiveRow {
  subject_kind: MandatorySubjectKind;
  subject_id: string;
  reason: string;
}

export function sqlMandatoryRestrictionStore(db: DatabaseAdapter): MandatoryRestrictionStore {
  return {
    async promote(subjects) {
      if (subjects.length === 0) return;
      await db.query(
        `insert into public.mandatory_inference_restrictions (subject_kind, subject_id, reason, source)
         select s.kind, s.id, s.reason, 'catalog'
           from unnest($1::text[], $2::text[], $3::text[]) as s(kind, id, reason)
          where not exists (
            select 1 from public.mandatory_inference_restrictions m
             where m.subject_kind = s.kind and m.subject_id = s.id and m.lifted_revision is null)
         on conflict (subject_kind, subject_id) where lifted_revision is null do nothing`,
        [
          subjects.map((subject) => subject.kind),
          subjects.map((subject) => subject.id),
          subjects.map((subject) => subject.reason),
        ],
      );
    },
    async readActive() {
      const [rows, [revision]] = await Promise.all([
        db.query<ActiveRow>(
          `select subject_kind, subject_id, reason
             from public.mandatory_inference_restrictions
            where lifted_revision is null`,
        ),
        db.query<{ revision: string | number | null }>(
          `select greatest(max(imposed_revision), max(lifted_revision)) as revision
             from public.mandatory_inference_restrictions`,
        ),
      ]);
      return {
        revision: Number(revision?.revision ?? 0),
        subjects: rows.map((row) => ({
          kind: row.subject_kind,
          id: row.subject_id,
          reason: row.reason,
        })),
      };
    },
    async impose({ kind, id, actorUserId, reason }) {
      const [row] = await db.query<{ imposed_revision: string | number }>(
        `insert into public.mandatory_inference_restrictions
           (subject_kind, subject_id, reason, source, imposed_by)
         values ($1, $2, $3, 'operator', $4)
         on conflict (subject_kind, subject_id) where lifted_revision is null do nothing
         returning imposed_revision`,
        [kind, id, reason, actorUserId],
      );
      return { imposed: Boolean(row), revision: row ? Number(row.imposed_revision) : null };
    },
    async lift({ kind, id, actorUserId, reason }) {
      const [row] = await db.query<{ lifted_revision: string | number }>(
        `update public.mandatory_inference_restrictions
            set lifted_revision = nextval('public.mandatory_inference_restriction_revision'),
                lifted_at = now(),
                lifted_by = $3,
                lift_reason = $4
          where subject_kind = $1 and subject_id = $2 and lifted_revision is null
          returning lifted_revision`,
        [kind, id, actorUserId, reason],
      );
      return { lifted: Boolean(row), revision: row ? Number(row.lifted_revision) : null };
    },
  };
}

export interface MandatoryRestrictionReader {
  read(): Promise<MandatoryRestrictionRead>;
}

/**
 * The reader one instance holds. It promotes the running catalog's
 * restrictions until that succeeds once, then reads the active set, keeping
 * the highest revision it has seen.
 */
export function createMandatoryRestrictionReader(
  store: () => MandatoryRestrictionStore,
  catalogSubjects: readonly MandatorySubject[],
): MandatoryRestrictionReader {
  let promoted = false;
  let lastKnown: MandatoryRestrictionSet | null = null;
  return {
    async read() {
      try {
        const target = store();
        if (!promoted) {
          await target.promote(catalogSubjects);
          promoted = true;
        }
        const fresh = await target.readActive();
        if (lastKnown && fresh.revision < lastKnown.revision) {
          logger.error(
            { revision: fresh.revision, lastKnownRevision: lastKnown.revision },
            '[mandatory-restrictions] the store answered an older revision; keeping the newer set',
          );
          return { status: 'read', set: lastKnown };
        }
        lastKnown = fresh;
        return { status: 'read', set: fresh };
      } catch (error) {
        if (lastKnown) {
          logger.error(
            { error, revision: lastKnown.revision },
            '[mandatory-restrictions] store unreadable; keeping the last set',
          );
          return { status: 'read', set: lastKnown };
        }
        logger.error(
          { error },
          '[mandatory-restrictions] store unreadable on a cold instance; the call is refused',
        );
        return { status: 'unverifiable' };
      }
    },
  };
}

const productionReader = createMandatoryRestrictionReader(
  () => sqlMandatoryRestrictionStore(getNeonDb()),
  catalogMandatorySubjects(
    modelRegistry.routes as unknown as Readonly<Record<string, CatalogRouteView>>,
  ),
);

export function readMandatoryRestrictions(): Promise<MandatoryRestrictionRead> {
  return productionReader.read();
}

export interface MandatoryRestrictionChange {
  kind: MandatorySubjectKind;
  id: string;
  actorUserId: string;
  reason: string;
  db?: DatabaseAdapter;
}

/** An operator's mandatory restriction, recorded and audited under a new revision. */
export async function imposeMandatoryRestriction(
  input: MandatoryRestrictionChange,
): Promise<{ imposed: boolean; revision: number | null }> {
  const result = await sqlMandatoryRestrictionStore(input.db ?? getNeonDb()).impose(input);
  if (result.imposed) {
    await recordAuditEvent({
      eventType: 'admin_policy_changed',
      userId: input.actorUserId,
      severity: 'warning',
      detail: {
        resourceType: 'mandatory_inference_restriction',
        resourceId: `${input.kind}:${input.id}`,
        status: `imposed at revision ${result.revision}`,
        reason: input.reason,
      },
    });
  }
  return result;
}

/**
 * The audited unset: lifts one active restriction under a new revision. The
 * running catalog's own restriction, if it still has one, keeps applying, so a
 * subject reopens only when both the catalog and an administrator agree.
 */
export async function liftMandatoryRestriction(
  input: MandatoryRestrictionChange,
): Promise<{ lifted: boolean; revision: number | null }> {
  const result = await sqlMandatoryRestrictionStore(input.db ?? getNeonDb()).lift(input);
  if (result.lifted) {
    await recordAuditEvent({
      eventType: 'admin_policy_changed',
      userId: input.actorUserId,
      severity: 'warning',
      detail: {
        resourceType: 'mandatory_inference_restriction',
        resourceId: `${input.kind}:${input.id}`,
        status: `lifted at revision ${result.revision}`,
        reason: input.reason,
      },
    });
  }
  return result;
}
