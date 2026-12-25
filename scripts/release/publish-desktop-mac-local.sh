#!/usr/bin/env bash
# Builds, signs, notarizes and verifies AGI Desktop on this Mac with
# build-desktop-mac-local.sh, then puts it on the downloads address. No key of
# this path is ever on GitHub: the certificate and the store's key are in the
# login keychain, the notarization key in a file only its owner can read.
#
# Usage: scripts/release/publish-desktop-mac-local.sh <version>
#        scripts/release/publish-desktop-mac-local.sh --save-keys
#
# The version must be tagged v-cloud-desktop-<version> on the checked-out
# commit, and that commit must be on origin/main.
set -euo pipefail

keychain_item="AGI downloads store"
saved() { security find-generic-password -s "$keychain_item" -a "$1" -w 2>/dev/null; }
save() {
  local value
  printf '%s: ' "$2" >/dev/tty
  IFS= read -rs value </dev/tty
  printf '\n' >/dev/tty
  if ! printf '%s' "$value" | grep -Eq '^[A-Za-z0-9:/._-]+$'; then
    echo "ERROR: that is not what Cloudflare shows; nothing was saved for it" >&2
    exit 1
  fi
  # Typed into the program, so the value is on no command line.
  printf 'add-generic-password -U -s "%s" -a "%s" -w "%s"\n' "$keychain_item" "$1" "$value" | security -i >/dev/null
  [ "$(saved "$1")" = "$value" ]
}

if [ "$#" -ne 1 ]; then
  sed -n '7,8p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
fi
if [ "$1" = "--save-keys" ]; then
  save endpoint "The store's address, https://....r2.cloudflarestorage.com"
  save bucket "The name of the downloads bucket"
  save access-key-id "Access Key ID"
  save secret-access-key "Secret Access Key"
  echo "Saved in the keychain as \"$keychain_item\"."
  exit 0
fi

version="$1"
tag="v-cloud-desktop-${version}"
commit="$(git rev-parse HEAD)"
if [ "$(git rev-parse --verify --quiet "refs/tags/${tag}^{commit}")" != "$commit" ]; then
  echo "ERROR: ${tag} does not name the checked-out commit ${commit}" >&2
  exit 1
fi
git fetch --quiet origin main
if ! git merge-base --is-ancestor "$commit" FETCH_HEAD; then
  echo "ERROR: ${commit} is not on origin/main, so its checks never counted" >&2
  exit 1
fi
for name in endpoint bucket access-key-id secret-access-key; do
  if [ -z "$(saved "$name")" ]; then
    echo "ERROR: the keychain has no ${name} for the store; run $0 --save-keys" >&2
    exit 1
  fi
done

pnpm install --frozen-lockfile
pnpm --filter @agiworkforce/desktop typecheck
pnpm --filter @agiworkforce/desktop typecheck:electron
pnpm --filter @agiworkforce/desktop lint
pnpm --filter @agiworkforce/desktop test
scripts/release/build-desktop-mac-local.sh "$version"

AGI_DOWNLOADS_ENDPOINT="$(saved endpoint)" \
  AGI_DOWNLOADS_BUCKET="$(saved bucket)" \
  AGI_DOWNLOADS_ACCESS_KEY_ID="$(saved access-key-id)" \
  AGI_DOWNLOADS_SECRET_ACCESS_KEY="$(saved secret-access-key)" \
  node scripts/release/publish-downloads.mjs --tag "$tag" --from apps/desktop/release
