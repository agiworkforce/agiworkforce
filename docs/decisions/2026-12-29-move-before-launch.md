# The product moves to our own machine before the public launch

Status: Superseded by [2027-01-01-vercel-first-private-repository](2027-01-01-vercel-first-private-repository.md)
Owner: Founder
Last updated: 2026-12-29

- **D-2026-12-29-01 The move to the Mac Studio comes first, and the public Free launch follows two calm
  weeks after it.** The founder was asked where the product should run at launch and chose the move first,
  over a launch on Vercel and Neon with a move later, and over deciding later.

## What follows

- The order is: the production database answers again, the move with the version of `main` that is chosen
  for it and every waiting migration, two calm weeks, the Free launch
  (`docs/runbooks/public-launch.md`, "Dates and what they mean").
- `main` is not deployed to Vercel. Its policy pages describe our own server, and a production build
  there stops while they do (`apps/web/scripts/check-hosting-disclosure.mjs`).
- The launch has no date of its own any more. It is the day of the switch plus two calm weeks. "Calm"
  means that in those weeks `live.sh check` named no problem that stayed, each night had its backup, and
  nobody had to go back to Vercel.
- The day of the switch depends on business customers. Section 05 of the DPA names 30 days, and
  `docs/compliance/server-operator-checklist.md` ("Do we have to tell customers first?") reads it
  strictly: without a business among the accounts the move may happen as soon as the database answers;
  with one, 30 days after the notice is posted, or earlier if each of them agrees in writing.

## Not decided here

When sales start, and when the repository becomes private
(`audit/decisions/open-questions.md`, 43).
