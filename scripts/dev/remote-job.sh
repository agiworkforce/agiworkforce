#!/bin/bash
# usage: scripts/dev/remote-job.sh [--dry-run] [--timeout-minutes N] [--] <cmd...>
# Runs one heavy job (build, full suite, typecheck:all, cargo test or clippy, the guard chain) in an
# E2B sandbox holding this worktree's HEAD plus its uncommitted changes to tracked files, so the
# laptop stays free. At most two at once, refused (not queued) past a cap; key from E2B_DEV_API_KEY.
# The git pre-push hook always runs locally. Details: docs/development/remote-jobs.md.
exec node "$(cd "$(dirname "$0")" && pwd)/remote-job.mjs" "$@"
