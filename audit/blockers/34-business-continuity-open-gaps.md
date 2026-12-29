# Business continuity: open gaps

Lifted on 2026-09-27, rechecked 2026-12-12 against origin/main `241fadb64b` (the runbook's RPO and RTO table still reads "not stated") from "Known gaps, stated rather than covered" in `docs/runbooks/business-continuity.md`. The runbook keeps a one-line statement that these limits exist. Delete a bullet when it is closed, and this file when none is left.

- **No declared RPO or RTO commitment.** The reasons are in the runbook's "Recovery point and recovery time" section and in `31-database-backup-restore-open-gaps.md`.
- **An in-place restore of production was never run or timed.** Neon point-in-time recovery was drilled once, on 2026-09-19, on a disposable branch (`docs/runbooks/database-backup-restore.md`, "Restore drill log"). No test of it is scheduled; the scheduled one is the host-neutral drill against a fresh container.
- **Putting a stored backup straight into Neon was never rehearsed.** `copy-to-neon` does it when the machine is dead and there is no other one (`docs/runbooks/self-host.md`, "Going back to Vercel"); it has run only against a stand-in.
- **No second region and no second provider for serving.** A provider-wide outage is an outage, and the trust ledger says so.
- **No 24/7 on-call rotation.** Response is best effort during working hours, as `/status` states. See `32-incident-response-open-gaps.md`.
- **File copies are bounded per run.** The job copies from a queue for 200 seconds, daily until launch and hourly after, and does nothing until the backup bucket is configured.
