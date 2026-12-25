# Models leave two months before their provider shuts them down

Status: Current
Owner: Founder, recorded by the model catalog lane
Last updated: 2026-12-22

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
left and why. Two dated rows stayed that day because each was the only holder of a routing slot that
the contracts could not leave empty.

**Second application (2026-12-22).** The founder asked for the catalog to hold no discontinued or
soon-to-close model and for January price changes to be handled at once. A routing slot can now
declare `unavailable` with a reason; the compiler takes it out of the served slots and the plan
lists, and `findRoutingSlotModel` answers null so each surface shows the capability as unavailable or
falls back. The last Google preview video model, OpenAI's mini speech model and its unused mini transcription model left, and
discovered marketplace rows that the marketplace no longer lists, dates inside the window, or lists
beside a newer catalog model of the same line left with them. `retired-models.json` records each one
under that day, and the verification log entry says why. The founder declined live test spend the same day, so no successor took a slot.
