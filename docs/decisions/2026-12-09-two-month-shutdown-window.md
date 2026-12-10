# Models leave two months before their provider shuts them down

Status: Current
Owner: Founder, recorded by the model catalog lane
Last updated: 2026-12-09

## D-2026-12-09-01 Two-month shutdown window (2026-12-09)

The founder's words: "if anything(model) gets removed after 2 months we remove it now itself in
our app".

**Rule.** A model whose provider has published a shutdown or retirement date on or before two
calendar months from today, or that is already shut down, leaves the app now, on every surface. It
leaves through `packages/ai/model-registry/catalog/retired-models.json` with `replacedBy` naming a
successor row wherever one exists, and its routes, probes, family slot, tier entries and free pools
leave with it. This applies even when the successor has not passed the model gate.

**What it changes in D-2026-11-30-12.** D-2026-11-30-12
(`2026-11-30-recorded-founder-instructions.md`) retires an older version only once its successor
has passed the model gate. For a model with a published shutdown date inside the window, that
condition no longer applies: the dated model goes now.

**What stays.** A model with no published shutdown date keeps D-2026-11-30-12 unchanged: it is
retired only after its successor passes the gate. The gate itself is not weakened: an uncertified
model never takes a stable family slot because its predecessor left. When a retirement leaves a
routing slot with no certified holder, the work moves to a slot that already has one, or the
capability is shown as unavailable until a holder qualifies.

**Where the dates live.** The provider's published date is carried on the catalog row as
`deprecation_date` (synced marketplace rows carry their own). `pnpm --filter
@agiworkforce/model-registry check:shutdown-window` lists every reachable row dated inside the
window and runs weekly in `.github/workflows/model-probe.yml`, never on pull requests, because its
answer changes with the calendar rather than with the change under review. A row kept on purpose is
declared in `packages/ai/model-registry/catalog/shutdown-window-exceptions.json` against its
known-flaws row and the deadline that row sets, once it is inside the window; the check prints
declared rows and fails on an undeclared row, on a declaration past its deadline and on a stale
declaration (including one whose register row is gone), so a red run always needs action. Pull-request tests check the catalog against
a fixed review day, not today. A date announced on a provider page but never copied onto the row is
invisible to it.

**First application (2026-12-09).** The catalog's verification log entry of 2026-12-09 lists what
left and why. Two dated rows could not leave that day because each is the only holder of a typed
routing slot that the contracts give no way to leave empty (the video and read-aloud slots); they
are tracked in `audit/registers/known-flaws.md` until that changes.
