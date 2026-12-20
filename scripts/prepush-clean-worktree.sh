#!/usr/bin/env bash
set -euo pipefail

unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
REPO_ROOT="$(git rev-parse --show-toplevel)"
CHAIN_CMD="${AGI_PREPUSH_CHAIN_CMD:-pnpm check:llm-operability}"
WORKTREE_PARENT="${AGI_PREPUSH_WORKTREE_PARENT:-${TMPDIR:-/tmp}/agi-prepush-worktree}"
STALE_MINUTES=120
EMPTY_TREE_SHA=4b825dc642cb6eb9a060e54bf8d69288fbee4904

mkdir -p "$WORKTREE_PARENT"
git -C "$REPO_ROOT" worktree prune >/dev/null 2>&1 || true
find "$WORKTREE_PARENT" -mindepth 1 -maxdepth 1 -type d -name 'run-*' -mmin "+$STALE_MINUTES" -exec rm -rf {} + 2>/dev/null || true
WORKTREE_DIR="$(mktemp -d "$WORKTREE_PARENT/run-XXXXXX")"

cleanup() {
  local status=$?
  git -C "$REPO_ROOT" worktree remove --force "$WORKTREE_DIR" >/dev/null 2>&1 || rm -rf "$WORKTREE_DIR"
  git -C "$REPO_ROOT" worktree prune >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT INT TERM

git -C "$REPO_ROOT" worktree add --quiet --detach "$WORKTREE_DIR" HEAD
if [ "$(git -C "$WORKTREE_DIR" rev-parse --is-bare-repository)" = "true" ]; then
  if [ "$(git -C "$REPO_ROOT" config --get extensions.worktreeConfig 2>/dev/null)" != "true" ]; then
    git -C "$REPO_ROOT" config extensions.worktreeConfig true
  fi
  git -C "$WORKTREE_DIR" config --worktree core.bare false
fi

node "$(dirname "${BASH_SOURCE[0]}")/lib/worktree-dependencies.mjs" "$REPO_ROOT" "$WORKTREE_DIR"

cd "$WORKTREE_DIR"
export CARGO_TARGET_DIR="$(pwd -P)/target"
unset NODE_PATH
eval "$CHAIN_CMD"

if [ -n "${AGI_PREPUSH_STATIC_CMD+set}" ]; then
  eval "$AGI_PREPUSH_STATIC_CMD"
else
  # The candidate is a fresh checkout with no task cache of its own, so the
  # cache lives beside the candidates and survives them.
  export TURBO_CACHE_DIR="${TURBO_CACHE_DIR:-$WORKTREE_PARENT/turbo-cache}"
  STATIC_SCOPE=""
  if git rev-parse --verify --quiet 'origin/main^{commit}' >/dev/null; then
    export TURBO_SCM_BASE=origin/main
    STATIC_SCOPE="--affected"
  fi
  NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=10240}" \
    pnpm exec turbo run lint typecheck $STATIC_SCOPE --concurrency=2
fi

if [ -n "${AGI_PREPUSH_DIFF_CMD:-}" ]; then
  eval "$AGI_PREPUSH_DIFF_CMD"
else
  if DIFF_RANGE="$(git -C "$REPO_ROOT" rev-parse --verify --quiet '@{upstream}' 2>/dev/null)"; then
    :
  elif DIFF_RANGE="$(git -C "$REPO_ROOT" rev-parse --verify --quiet HEAD~1 2>/dev/null)"; then
    :
  else
    DIFF_RANGE="$EMPTY_TREE_SHA"
  fi
  git diff --check "$DIFF_RANGE"
fi
