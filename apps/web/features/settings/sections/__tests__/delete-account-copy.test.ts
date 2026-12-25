import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const WEB_ROOT = join(__dirname, '..', '..', '..', '..');
const read = (p: string) => readFileSync(join(WEB_ROOT, p), 'utf-8');

/**
 * Account deletion now has a real self-serve cancel path
 * (`POST /api/user/delete-account/cancel`, nulling
 * `profiles.deletion_requested_at` / `deletion_scheduled_for` while the grace
 * window is open). This suite used to pin the opposite invariant, that no
 * cancel path existed and the dialog said so, and its own comment predicted
 * this exact change: "If a real cancel endpoint is ever added, this test
 * should fail and the dialog copy should be revisited in the same change."
 * This is that revisit: it now pins that the copy and the code agree that
 * cancellation is self-serve, and that the endpoint actually honours the
 * grace window rather than clearing the schedule unconditionally.
 */
describe('delete-account dialog matches what deletion actually does', () => {
  const dialog = read('features/settings/sections/AccountSection.tsx');
  const privacy = read('app/privacy/page.tsx');
  const cancelRoute = read('app/api/user/delete-account/cancel/route.ts');
  const cancelScheduleRoute = read('app/api/user/delete-account/cancel-schedule/route.ts');
  const cancelHandler = read('lib/server/account-deletion-cancellation.ts');

  it('does not promise a grace window it cannot honour', () => {
    expect(dialog).not.toMatch(/grace window/i);
  });

  it('no longer tells the user cancellation requires contacting support', () => {
    expect(dialog).not.toMatch(/no self-serve way to cancel/i);
  });

  it('tells the user how to cancel: sign back in and use Settings > Account', () => {
    expect(dialog).toMatch(
      /sign\s+back\s+in\s+and\s+cancel\s+from\s+settings\s*(?:>|&gt;)\s*account/i,
    );
  });

  it('labels the action as scheduling rather than immediate deletion', () => {
    expect(dialog).toMatch(/Schedule permanent account deletion/i);
    expect(dialog).toMatch(/Cloud chats, projects, memory and artifacts for\s+permanent deletion/);
    expect(dialog).toMatch(/Cancellation deadline:/);
    expect(dialog).toMatch(/Erasure is processed after the deadline and may take longer/);
    expect(dialog).not.toMatch(
      /permanently erased on|erasure runs 24 hours|before erasure begins|next daily run/i,
    );
    expect(dialog).toMatch(/Schedule deletion/);
    expect(dialog).toMatch(/Scheduling…/);
    expect(dialog).not.toMatch(/hint="This cannot be undone\."/);
  });

  it('names the files, shared links and published pages that go with the account', () => {
    expect(dialog).toMatch(/Uploaded files, shared links\s+and published pages are deleted too\./);
  });

  it('privacy policy agrees that cancellation is self-serve, not a support request', () => {
    expect(privacy).not.toMatch(/no self-serve way to cancel a scheduled deletion/i);
    expect(privacy).toMatch(/cancellation is self-serve/i);
  });

  it('the cancel endpoint actually nulls both deletion-schedule columns', () => {
    expect(cancelHandler).toMatch(/deletion_requested_at\s*=\s*null/i);
    expect(cancelHandler).toMatch(/deletion_scheduled_for\s*=\s*null/i);
  });

  it('the cancel endpoint only clears the schedule while it is still in the future', () => {
    // Cancelling after the grace window closes must not be able to resurrect
    // data the purge cron has already started erasing, the UPDATE has to be
    // conditioned on the schedule still being ahead of the fresh database clock.
    expect(cancelHandler).toMatch(
      /update profiles[\s\S]*?where id = \$1[\s\S]*?deletion_scheduled_for\s*>\s*clock_timestamp\(\)[\s\S]*?returning id/i,
    );
  });

  it('keeps both route modes server-selected and delegated to the shared handler', () => {
    expect(cancelRoute).toContain("from '@/lib/server/account-deletion-cancellation'");
    expect(cancelScheduleRoute).toContain("from '@/lib/server/account-deletion-cancellation'");
    expect(cancelScheduleRoute).not.toMatch(/export (?:async function|const|\{)[^\n]*POST/);
    expect(cancelRoute).not.toMatch(/export (?:async function|const|\{)[^\n]*PUT/);
    expect(cancelRoute).toMatch(
      /export async function POST\(request: NextRequest\) \{\s*return handleAccountDeletionCancellation\(request, \{ kind: 'legacy' \}\);\s*\}/,
    );
    expect(cancelScheduleRoute).toContain('MANAGED_CLOUD_ACCOUNT_DELETION_CANCEL_SCHEDULE_PATH');
    expect(cancelScheduleRoute).toMatch(
      /export async function PUT\(request: NextRequest\) \{[\s\S]*?return handleAccountDeletionCancellation\(request, \{ kind: 'required-pair' \}\);\s*\}/,
    );
  });
});
