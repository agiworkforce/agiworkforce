#!/usr/bin/env bash
# Builds, signs, notarizes and verifies the AGI Desktop macOS release on this
# Mac, with the Developer ID certificate from the login keychain and the App
# Store Connect key from a local file. Nothing is uploaded or published: the
# verified installers are left in apps/desktop/release for a person to release.
#
# Usage: scripts/release/build-desktop-mac-local.sh <version>
#
# Notarization credentials come from AGI_RELEASE_ENV_FILE (default
# ~/.agi-release/notary.env), which sets APPLE_API_KEY (path to the .p8),
# APPLE_API_KEY_ID and APPLE_API_ISSUER. Keep that file outside the repository. It may also set
# AGI_CLI_SENTRY_DSN, the address the CLI inside the app sends crash reports to.
#
# AGI_CODE_ARCHIVE_DIR, when set, names a folder with the signed AGI Code
# archives for arm64 and x64, and the apps then carry the AGI Code window.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage: $0 <version>" >&2
  exit 2
fi
version="$1"
if ! printf '%s' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'; then
  echo "ERROR: ${version} is not a SemVer version" >&2
  exit 2
fi
if [ "$(uname -s)" != "Darwin" ] || [ "$(uname -m)" != "arm64" ]; then
  echo "ERROR: the local release needs an Apple silicon Mac" >&2
  exit 1
fi

repo="$(git rev-parse --show-toplevel)"
cd "$repo"
if [ -n "$(git status --porcelain)" ]; then
  echo "ERROR: the working tree has uncommitted changes; release from a clean commit" >&2
  exit 1
fi

given=false
if [ -n "${AGI_CODE_ARCHIVE_DIR:-}" ]; then given=true; fi
in_release=$(node -p 'require("./apps/desktop/electron/agiCodeSource.json").inRelease')
if [ "$given" != "$in_release" ]; then
  echo "ERROR: AGI_CODE_ARCHIVE_DIR is set: ${given}, but the released apps carry AGI Code: ${in_release} (agiCodeSource.json)" >&2
  exit 1
fi

# shellcheck source=scripts/release/lib/mac-release.sh
. scripts/release/lib/mac-release.sh
require_release_identity
load_notary_credentials
if [ -z "${AGI_CLI_SENTRY_DSN:-}" ]; then
  echo "WARNING: AGI_CLI_SENTRY_DSN is not set, so the CLI inside this app sends no crash reports" >&2
fi

release_dir="apps/desktop/release"
rm -rf "$release_dir"

node apps/desktop/electron/build-main.mjs

(
  cd apps/desktop
  CSC_NAME="${RELEASE_IDENTITY#Developer ID Application: }" \
    CSC_IDENTITY_AUTO_DISCOVERY=true \
    pnpm exec electron-builder --mac --arm64 --x64 \
    --config electron-builder.yml \
    --config.extraMetadata.version="$version" \
    --publish never
)

node apps/desktop/electron/notarizeInstallers.mjs "$release_dir"/*.dmg

scripts/release/verify-desktop-mac-release.sh "$release_dir" "$version"

echo "Verified AGI Desktop ${version} for macOS at ${release_dir}; nothing was published."
