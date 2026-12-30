#!/usr/bin/env bash
# Builds, signs, notarizes and verifies AGI Desktop on this Mac with build-desktop-mac-local.sh,
# then puts it on the downloads address, where installed copies find it as their update.
#
# Usage: scripts/release/publish-desktop-mac-local.sh <version>
#
# The version must be tagged v-cloud-desktop-<version> on the checked-out commit, and that commit
# must be on origin/main. After a stopped upload the same build is checked and sent again: a second
# build would make different files under the same names.
set -euo pipefail
[ "$#" -eq 1 ] || { sed -n '5p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
# shellcheck source=scripts/release/lib/mac-release.sh
. scripts/release/lib/mac-release.sh

version="$1"
tag="v-cloud-desktop-${version}"
folder="apps/desktop/release"

require_clean_tree
require_released_commit "$tag"
require_own_downloads_address
require_release_identity
load_notary_credentials
load_store_keys
build="${version} $(git rev-parse HEAD)"

if [ "$(cat "${folder}/build" 2>/dev/null)" = "$build" ]; then
  # The verification below writes this list anew, so the files are compared with it first.
  (cd "$folder" && shasum -a 256 -c SHA256SUMS) ||
    release_fail "a file of the finished build has changed since; delete ${folder}/build and run this again"
  scripts/release/verify-desktop-mac-release.sh "$folder" "$version"
else
  pnpm install --frozen-lockfile
  pnpm --filter @agiworkforce/desktop typecheck
  pnpm --filter @agiworkforce/desktop typecheck:electron
  pnpm --filter @agiworkforce/desktop lint
  pnpm --filter @agiworkforce/desktop test
  scripts/release/build-desktop-mac-local.sh "$version"
  echo "$build" >"${folder}/build"
fi

with_store_keys node scripts/release/publish-downloads.mjs --tag "$tag" --from "$folder"
