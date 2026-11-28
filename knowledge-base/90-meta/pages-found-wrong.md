---
id: "META-pages-found-wrong"
type: "meta"
title: "Knowledge-base pages found wrong while testing"
basis: "hands-on testing"
last_reviewed: "2026-11-25"
revision: "deb9293924"
---
# Knowledge-base pages found wrong while testing

Statements in this knowledge base that a hands-on run contradicted. Each names the page, what it says, what was seen and where. A requirement is not rewritten here to match a bug; only statements about how things are.

## `70-qa/setup/web.md` (What runs: Database)

- **Says:** the local PostgreSQL on 5432 is "already running on this computer", and the commands below build and test main against it.
- **Seen 2026-11-25:** the shared database `agiworkforce_dev` was 33 migrations behind main (392 applied, 0393 to 0425 pending) with drift at 0392 (applied as `0392_managed_usage_plan_finishes_crossing_turn.sql`, now `0392_video_cancellation_wins_settlement.sql` on main). Main's code then fails on missing tables, for example `relation "public.connector_permission_generations" does not exist` in the server log. The Web run used a separate local database built from main's full chain (`pnpm db:migrate -- status`, then `apply --target local`), and seeded its accounts with `pnpm dev:accounts seed <name>`.
- **Where:** `pnpm db:migrate -- status` against `agiworkforce_dev`; `~/.cache/agi-audit/web-lane/logs/server-current.log`.

## `70-qa/start-here/controlling-apps-on-macos.md` (Web row, marked confirm)

- **Says:** Web is driven "with a browser tool that can read the page and click by element".
- **Seen 2026-11-25:** the desktop app's built-in browser refuses `http://localhost:3000` (navigation denied), and Claude in Chrome was not connected. Screen control grants Chrome at view-only tier. The run used `playwright-cli` from `setup/web-local-kit/RUNKIT.md` in a headed browser, with screenshots read from disk.
