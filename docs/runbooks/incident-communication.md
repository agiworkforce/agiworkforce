# Incident communication

Status: Current
Owner: Platform lead
Last updated: 2026-12-26

How an incident reaches responders and customers when the thing that is down is
this application. The response procedure itself is
`docs/runbooks/incident-response.md`; this runbook covers only the paths a
message travels and which of them share a dependency with the outage.

None of these paths is confirmed as working in production. The last recorded
reading of the production settings (names only, 2026-09-16) found no email key
and no pager address. On 2026-12-26 the public `/api/health` still reported email as
"not configured", and answered 503 because the database was unavailable. That page
does not say whether a pager is set. The outside monitor is still a founder step: F12 in
`audit/decisions/founder-actions.md`, and
`audit/blockers/32-incident-response-open-gaps.md`.

## The paths, and what each one depends on

Four paths are sent by this app. Two do not need it to run.

| Path             | Where it is                                                             | Depends on                                                              |
| ---------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Responder email  | `sendSupportEmail`, Resend                                              | Resend, and this app to send it                                         |
| Pager webhook    | `PAGER_WEBHOOK_URL`                                                     | this app reaching the webhook                                           |
| Incident channel | `INCIDENT_CHANNEL_WEBHOOK_URL`                                          | this app reaching the webhook                                           |
| Out of band      | `INCIDENT_OUT_OF_BAND_WEBHOOK_URL`                                      | this app to send it, but not Resend                                     |
| Heartbeat        | Better Stack, fed by `AGI_UPTIME_HEARTBEAT_URL` after each health probe | nothing here: it alarms when the probe goes silent or reports a failure |
| Page monitor     | Better Stack, set up in that account, no code                           | nothing here: it opens a public page from outside                       |

The setup and the drill for the last two are in
`docs/runbooks/incident-response.md`, External monitoring. They are the only paths
that still speak when the whole deployment, or the machine it runs on, is down.

The first three all run inside `notifyIncident`, which the cron in this
deployment invokes. An outage that stops the cron stops all four at once. The
fourth is tried only when none of the first three reported delivery, and it
exists so that a single failed vendor is not a communications blackout.

**The out-of-band endpoint must satisfy both rules or it is not a fallback:**

1. It is not served by this deployment or by any project that shares its build.
2. It does not route through the email vendor.

A webhook at a second provider (an SMS gateway, a phone-vendor webhook, a
serverless function at a different host) satisfies both. A second Resend
template does not. A route in `apps/web` does not.

`INCIDENT_OUT_OF_BAND_TOKEN` is sent as a bearer token when set. The endpoint
should reject unauthenticated posts: anyone who can reach it can page the team.

## Customer-facing status

`/status` is served by the deployment it reports on. A platform-wide outage
takes it down with the thing it would report, which is the one moment it is
worth reading.

Set `AGI_STATUS_MIRROR_WRITE_URL` (and `AGI_STATUS_MIRROR_TOKEN`) to an origin
this deployment does not serve, such as an object-storage bucket behind its own
CDN. An alert of the health probe that reaches the out-of-band path also PUTs a
snapshot there; other alerts do not (`publishStatus` in
`apps/web/lib/server/incident/dispatch.ts`). Set it up only after the next web
deployment: the build in production writes an alert's own words there, not a fixed
sentence. Set `AGI_STATUS_MIRROR_URL` to the public address of the same object;
`/status` links to it under "Where to read this when this page is down", and it
is the address to publish in support replies and release notes.

With neither set, the status page says so rather than implying a mirror exists.
That is the accepted-risk position, and it is only acceptable while no customer
contract promises status during an outage.

**The banner in the app.** The app shows it by itself, and nobody can write other text into it. While a check that
blocks chat fails it says that some requests may fail, and for an hour after the check passes again it says that the part
is working again. `AGI_MAINTENANCE_WINDOW` announces planned work up to 72 hours ahead. Source:
`apps/web/lib/server/service-notices.ts`.

**What to write, and when.** The live checks on `/status` are the notice while an
incident runs; the page has no place for a written post and keeps no archive. A
written account goes out once the impact is known, from the template in
`docs/runbooks/incident-response.md`, Customer notice. Whoever leads the incident
writes it, and the founder approves it before it is published.

- Say what does not work and for whom, before any cause.
- Give times in UTC, with the date.
- Say when the next update comes, and keep that time even when nothing changed.
- Use the word "resolved" only after the check that failed has passed again.
- A model provider that is slow or refuses work is not our outage. Say which
  models are affected and that others work (`docs/runbooks/provider-outage.md`).

Support uses the same words as the published text and adds nothing of its own.

## Telling affected customers and people

The paths above reach responders. Telling customers and affected people
that their data was involved is a different job with a different recipient list:
the DPA customer notice goes to account contacts within 72 hours, and individual
notice goes to every affected person. The mail primitive for that exists but no
operator entry point or public notice route does, and neither has been
exercised. `docs/runbooks/personal-data-breach.md` §5 states what is available
and §7 is the drill that exercises it, with a dated log.

## Audit continuity

`auditStreamContinuity` (`apps/web/lib/services/audit-streaming-service.ts`)
reports, per workspace, how many audit events are held and how far behind the
receiver is. Events are never dropped when a SIEM is unreachable: a failed
delivery holds the cursor rather than advancing it, so the backlog stays in
`public.enterprise_audit_events` and is redelivered when the receiver returns. A
receiver may see repeats after an outage and deduplicates on the event id.

A destination more than `AUDIT_STREAM_CONTINUITY_ALERT_MINUTES` behind reports
`alerting: true`. That is a receiver that stopped reading, not data loss, so it
is a warning rather than a critical page.

After `AUDIT_STREAM_FAILURE_CEILING` consecutive failures the destination is
skipped for the run so one dead endpoint cannot starve the drain. It is skipped,
never disabled, and the backlog is untouched.

## Verifying the paths

Do this after any change to the alerting code or to either webhook.

1. Point `INCIDENT_OUT_OF_BAND_WEBHOOK_URL` at a request bin you control.
2. Unset the Resend API key in a preview environment so email reports
   undeliverable.
3. Remove the database address and fire the health probe twice, as in
   `docs/runbooks/incident-response.md`, "Verifying the alert path (drill)". Expect
   `"delivery":"delivered"` in the second answer, one POST at the bin, and no
   "no human has been told" error in the logs.
4. With `AGI_STATUS_MIRROR_WRITE_URL` set, expect a PUT carrying
   `status: 'disrupted'` for a critical alert.
5. Restore the key and the database address, and set `AGI_ALLOW_NON_PRODUCTION_EMAIL=1`,
   without which a Vercel preview sends no mail. Let one healthy run pass, then remove
   the address and fire the probe twice again. Without the healthy run an unchanged
   alert is held back, so silence would prove nothing
   (`docs/runbooks/incident-response.md`, "Escalation"). Confirm that the mail comes
   and the fallback stays quiet: it must not send on an incident that email delivered.

`apps/web/lib/server/incident/__tests__/dispatch.test.ts` covers each of these
at unit level. Step 1 through 5 is what proves the endpoint on the other side is
real.
