# How the Chrome extension works inside cross-origin frames

Status: Current
Owner: Chrome surface
Last updated: 2026-12-13

Until this record the browser agent could not read or act inside a cross-origin iframe, so an
embedded form (a permit or job application served from another site) was handed to the person. This
record extends the site rules of D-2026-12-09 (`2026-12-09-extension-all-sites-at-install.md`) and
the approval classes of D-2026-12-12-02 to frames. The engineering decision was taken by the
readiness team lead on 2026-12-13 after three independent security review passes.

## Decisions

- **D-2026-12-13-06.** A frame is held to the same rules as a top-level page: the account site, the
  person's blocked sites, the organization's policy, private-address and sensitive sites. A frame
  origin that needs its own approval gets a card before it is read; any other frame origin gets a
  card at its first action. Every distinct origin gets its own card; no two names are treated as one
  site. Payment-provider card frames and human-verification frames are never read or acted on.
- **D-2026-12-13-07.** A yes on a frame card lasts for that task only. It is kept on the task's own
  lease and never written to the shared one-time grant store, so no other task, the in-page
  assistant, autofill, shortcuts or schedules can use it. A decline is remembered for the task.
- **D-2026-12-13-08.** A step in a frame is judged by the stricter of the frame's and the page's
  requirement, and a purchase is never softened to an approvable card. Drags into frames are refused.
  Keys and text are sent only after focus is re-checked in the admitted frame, right before each one.
- **D-2026-12-13-09.** A frame whose text looks like instructions is withheld from the read and
  refused for the rest of the task; a match in the page's own text still stops the task. A frame's
  origin is never part of the scanned text.
- **D-2026-12-13-10.** An upload into a frame names the frame's origin, and the page it sits in, as
  the recipient on the card; the approval is bound to that address and compared at upload time.
  Uploads still need the site on the approved-sites list.

## Not covered

Out-of-process frames nested in out-of-process frames, drag within frames, coordinate targets into
frames and frames in the side panel's first page read (EXT-FRAME-SUPPORT-REMAINDER-01).
