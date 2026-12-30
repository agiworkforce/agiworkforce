#!/usr/bin/env bash
# Signs a CLI release on this Mac and puts it on the downloads address. GitHub builds the six
# archives from the tag and holds no key; nothing is published there.
#
# Usage: scripts/release/publish-cli-local.sh <version>
#
# The version must be tagged v-cli-<version> on the checked-out commit, that commit must be on
# origin/main, and the tag's run of release-cli.yml must have passed. A stopped run goes on where
# it stopped: the signed files stay in dist/cli-release/<version>, because signing them again would
# make different files under the same names.
set -euo pipefail
[ "$#" -eq 1 ] || { sed -n '5p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
# shellcheck source=scripts/release/lib/mac-release.sh
. scripts/release/lib/mac-release.sh

version="$1"
tag="v-cli-${version}"
workflow="release-cli.yml"
archives=(
  agiworkforce-darwin-arm64.tar.gz agiworkforce-darwin-x64.tar.gz
  agiworkforce-linux-arm64.tar.gz agiworkforce-linux-x64.tar.gz
  agiworkforce-windows-arm64.zip agiworkforce-windows-x64.zip
)
folder="dist/cli-release/${version}"

[ -z "${AGI_CLI_REHEARSAL_IDENTITY:-}" ] ||
  release_fail "AGI_CLI_REHEARSAL_IDENTITY is set, so the Mac programs would not be signed for release"
require_clean_tree
require_released_commit "$tag"
require_own_downloads_address
require_release_identity
load_notary_credentials
load_store_keys
load_cli_key
commit="$(git rev-parse HEAD)"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [ "$(cat "${folder}/commit" 2>/dev/null)" != "$commit" ]; then
  run="$(gh run list --repo "$RELEASE_REPOSITORY" --workflow "$workflow" --event push \
    --branch "$tag" --commit "$commit" --status success --limit 1 \
    --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$run" ] || release_fail "${workflow} has no finished build of ${tag} on ${commit}"
  gh run download "$run" --repo "$RELEASE_REPOSITORY" --pattern 'archive-*' --dir "${work}/builds"
  mkdir "${work}/signed"
  for archive in "${archives[@]}"; do
    mv "${work}/builds"/archive-*/"$archive" "${work}/signed/" ||
      release_fail "the build of ${tag} lacks ${archive}"
  done
  scripts/release/sign-cli-mac.sh "${work}/signed"/agiworkforce-darwin-*.tar.gz

  # The signature allows less than an unsigned program may do, so the signed one is tried.
  mkdir "${work}/try"
  tar -xzf "${work}/signed/agiworkforce-darwin-arm64.tar.gz" -C "${work}/try"
  AGI_CLI_SMOKE_BINARY="${work}/try/agi" AGI_CLI_SMOKE_REQUIRE_ALIAS=1 \
    node apps/cli/scripts/cli-smoke.mjs
  node scripts/release/verify-cli-protocol-handshake.mjs "${work}/try/agi"
  node scripts/release/scan-release-artifact.mjs "${work}/try/agi"

  (cd "${work}/signed" && shasum -a 256 "${archives[@]}" >SHA256SUMS)
  with_cli_key node scripts/release/sign-release-manifest.mjs "${work}/signed/SHA256SUMS"
  rm -rf "$folder"
  mkdir -p "$folder"
  mv "${work}/signed"/* "$folder/"
  echo "$commit" >"${folder}/commit"
fi

if [ ! -f "${folder}/SHA256SUMS.sigstore.json" ]; then
  # install.sh also asks Sigstore, where only this repository's workflow at this tag can sign.
  started="$(gh workflow run "$workflow" --repo "$RELEASE_REPOSITORY" --ref "$tag" \
    -f "manifest=$(base64 <"${folder}/SHA256SUMS" | tr -d '\n')" \
    -f "signature=$(base64 <"${folder}/SHA256SUMS.sig" | tr -d '\n')")"
  run="$(grep -oE 'actions/runs/[0-9]+' <<<"$started" | grep -oE '[0-9]+$')" ||
    release_fail "GitHub did not name the run it started: ${started}"
  gh run watch "$run" --repo "$RELEASE_REPOSITORY" --exit-status --interval 10
  gh run download "$run" --repo "$RELEASE_REPOSITORY" --name sigstore-bundle --dir "${work}/bundle"
  cosign verify-blob --bundle "${work}/bundle/SHA256SUMS.sigstore.json" \
    --certificate-identity "https://github.com/${RELEASE_REPOSITORY}/.github/workflows/${workflow}@refs/tags/${tag}" \
    --certificate-oidc-issuer "https://token.actions.githubusercontent.com" \
    "${folder}/SHA256SUMS"
  mv "${work}/bundle/SHA256SUMS.sigstore.json" "$folder/"
fi

with_store_keys node scripts/release/publish-downloads.mjs --tag "$tag" --from "$folder"
