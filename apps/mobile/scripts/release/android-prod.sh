#!/usr/bin/env bash
# Build an Android Play Store production release (AAB).
# Usage: pnpm --filter @agiworkforce/mobile release:android:prod [--local] [--auto-submit]

set -euo pipefail
# shellcheck source=_lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"

AUTO_SUBMIT=0
LOCAL=0
PROFILE="production"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --auto-submit) AUTO_SUBMIT=1; shift ;;
    --local) LOCAL=1; shift ;;
    --help|-h)
      cat <<EOF
Usage: $0 [--local] [--auto-submit]
  --auto-submit    Upload AAB to Google Play (internal track, draft) via eas submit.
  --local          Build on this machine, signed with the EAS upload key, instead of
                   on Expo's, whose Free plan cancels a build after 45 minutes.

Production releases require:
  - Clean git working tree (eas.json requireCommit: true)
  - Google Play upload keystore configured in EAS credentials
  - Play Console service account JSON at apps/mobile/secrets/google-play-service-account.json
EOF
      exit 0
      ;;
    *) die "unknown arg: $1 (try --help)" ;;
  esac
done

bash "$(dirname "${BASH_SOURCE[0]}")/preflight.sh" "${PROFILE}" "${AUTO_SUBMIT}" android 1

if [[ "${LOCAL}" == "1" ]]; then
  # A new directory each time, so the file handed to Play can only be this build.
  BUNDLE="$(mktemp -d)/agi-${PROFILE}.aab"
  log "starting Android PRODUCTION build on this machine"
  eas_build android "${PROFILE}" --local --output "${BUNDLE}"
  require_file "${BUNDLE}"
  log_ok "Android production build finished: ${BUNDLE}"
  if [[ "${AUTO_SUBMIT}" == "1" ]]; then
    bash "$(dirname "${BASH_SOURCE[0]}")/submit-android.sh" --profile "${PROFILE}" --path "${BUNDLE}"
    log "Promote tracks (internal → closed → production) via Play Console."
  else
    log "submit it later with that file:"
    log "  pnpm --filter @agiworkforce/mobile release:android:prod:submit --path ${BUNDLE}"
  fi
elif [[ "${AUTO_SUBMIT}" == "1" ]]; then
  log "starting Android PRODUCTION build with submission bound to this exact build"
  eas_build android "${PROFILE}" --auto-submit
  log_ok "Android production build and paired Play submission queued as a draft."
  log "Promote tracks (internal → closed → production) via Play Console."
else
  log "starting Android PRODUCTION build (AAB for Play Store)"
  eas_build android "${PROFILE}"
  log_ok "Android production build queued."
  log "submit it later with the exact build id:"
  log "  pnpm --filter @agiworkforce/mobile release:android:prod:submit --build-id <id>"
fi
