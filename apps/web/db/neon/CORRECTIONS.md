# Corrections to applied migrations

A migration that has run against production is immutable. Its checksum is in
the deployment ledger, and `pnpm db:migrate -- verify` refuses to promote a
build when a file no longer matches what was applied — which is the gate that
stands between a deploy and a schema nobody has verified.

That makes even a comment edit expensive. Corrections to the prose inside an
applied migration belong here instead.

## 0087_enterprise_audit_event_writes.sql

Its header says the Enterprise audit trail had a read endpoint at
`services/api-gateway/src/routes/enterprise.ts`. That service was removed in the
2026-07 restructure; `services/` then held only `signaling-server`; `upload-scanner` was added later.

Writes land through `recordAuditEvent` (`apps/web/lib/security-audit.ts`)
whenever an event carries an organizationId. The read and export path shipped on
2026-08-23 as `/api/settings/organization/audit` and `/audit/export`, gated on
the `audit_export` policy resource.

This correction was originally made by editing the migration itself (#418,
`cad8f65e4`). That edit changed no SQL — comments only — but it changed the
file's checksum, and production had already applied the original. The result was
a drift the deploy gate refused to promote past, discovered on 2026-08-24 with
nine migrations queued behind it. The file has been restored to the bytes that
ran; do not edit it again.

## Draft headers on applied migrations

143 migrations numbered up to 0425, `0182_managed_usage_microusd_ledger.sql`
among them, still open with "NOT YET APPLIED : draft only, pending explicit
approval before running." The header was written when each file was drafted and
was never removed after it ran. Production has applied every migration through
`appliedThrough` in `scripts/config/production-migrations-applied.json` (0425
on 2026-11-21), with each file's checksum in
`scripts/config/applied-migration-checksums.json`. For any numbered file at or
below that value the header is stale and the schema it describes exists. Leave
the files as they are.
