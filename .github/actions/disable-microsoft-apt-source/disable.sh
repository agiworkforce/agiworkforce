#!/usr/bin/env bash
# Disables the apt source entries whose host is exactly packages.microsoft.com
# on a GitHub-hosted Linux runner, so that `apt-get update` (ours and the one
# `playwright install --with-deps` runs) no longer depends on that host. The
# runner image ships it for PowerShell; none of our jobs installs from it, and
# when it answers 403 the update fails with "no longer signed" and exit 100.
#
# Entries are matched by host, in one-line .list files and deb822 .sources
# files under the apt directory (AGI_APT_DIR, default /etc/apt, for tests) and
# in its sources.list. A one-line entry is commented out; a deb822 stanza gets
# `Enabled: no`, which is what sources.list(5) recommends. Nothing else is
# touched, and signature checking is not weakened. sudo (AGI_APT_SUDO, default
# `sudo -n`) is used only for a file the caller cannot write.
#
# Every problem is a warning: this script exits 0 so it can never fail a job.
set -euo pipefail

if [[ "${RUNNER_OS:-}" != Linux || "${RUNNER_ENVIRONMENT:-}" != github-hosted ]]; then
  echo 'Not a GitHub-hosted Linux runner; the apt sources are left as they are.'
  exit 0
fi

apt_dir="${AGI_APT_DIR:-/etc/apt}"
apt_sudo="${AGI_APT_SUDO:-sudo -n}"

work=$(mktemp -d "${TMPDIR:-/tmp}/disable-microsoft-apt-source.XXXXXX") || {
  echo '::warning::No scratch directory; the apt sources are left as they are.'
  exit 0
}
trap 'rm -rf "$work"' EXIT

# One awk program for both formats. It writes the new file content to `out`
# and one line per decision to stdout: "D<TAB>url" for an entry disabled and
# "M<TAB>urls" for a deb822 stanza that mixes Microsoft with other hosts,
# which is left alone.
filter='
function host_of(uri,   h) {
  h = uri
  sub(/^[A-Za-z][A-Za-z0-9+.-]*:\/\//, "", h)
  sub(/\/.*$/, "", h)
  sub(/^.*@/, "", h)
  sub(/:[0-9]+$/, "", h)
  return tolower(h)
}
function flush(   i, l, name, val, cur, uris, en, enidx, n, parts, k, ms, other, msurls, done) {
  if (n_lines == 0) return
  cur = ""; uris = ""; en = ""; enidx = 0
  for (i = 1; i <= n_lines; i++) {
    l = buf[i]
    if (l ~ /^#/) continue
    if (l ~ /^[ \t]/) { if (cur == "uris") uris = uris " " l; continue }
    cur = ""
    name = l; sub(/:.*$/, "", name); name = tolower(name)
    val = l; sub(/^[^:]*:[ \t]*/, "", val)
    if (name == "uris") { cur = "uris"; uris = uris " " val }
    else if (name == "enabled") { en = tolower(val); gsub(/[ \t]+/, "", en); enidx = i }
  }
  ms = 0; other = 0; msurls = ""
  n = split(uris, parts, /[ \t]+/)
  for (k = 1; k <= n; k++) {
    if (parts[k] == "") continue
    if (host_of(parts[k]) == "packages.microsoft.com") { ms++; msurls = msurls (msurls == "" ? "" : " ") parts[k] }
    else other++
  }
  done = 0
  if (ms > 0 && en !~ /^(no|false|off|0|disable|disabled|without)$/) {
    if (other > 0) print "M\t" msurls
    else {
      n = split(msurls, parts, " ")
      for (k = 1; k <= n; k++) print "D\t" parts[k]
      done = 1
    }
  }
  for (i = 1; i <= n_lines; i++) {
    if (done && i == enidx) print "Enabled: no" > out
    else print buf[i] > out
  }
  if (done && enidx == 0) print "Enabled: no" > out
  n_lines = 0
}
fmt == "sources" {
  if ($0 ~ /^[ \t]*$/) { flush(); print $0 > out }
  else buf[++n_lines] = $0
  next
}
{
  line = $0
  sub(/#.*$/, "", line)
  if (match(line, /^[ \t]*deb(-src)?/)) {
    rest = substr(line, RLENGTH + 1)
    c = substr(rest, 1, 1)
    if (c == " " || c == "\t" || c == "[") {
      sub(/^[ \t]+/, "", rest)
      if (substr(rest, 1, 1) == "[") {
        i = index(rest, "]")
        rest = (i > 0) ? substr(rest, i + 1) : ""
        sub(/^[ \t]+/, "", rest)
      }
      split(rest, t, /[ \t]+/)
      if (host_of(t[1]) == "packages.microsoft.com") {
        print "D\t" t[1]
        print "# " $0 > out
        next
      }
    }
  }
  print $0 > out
}
END { if (fmt == "sources") flush() }
'

disabled=0
for file in "$apt_dir/sources.list" "$apt_dir"/sources.list.d/*.list "$apt_dir"/sources.list.d/*.sources; do
  [[ -f $file ]] || continue
  if [[ ! -r $file ]]; then
    echo "::warning::Cannot read $file; it is left as it is."
    continue
  fi
  format=list
  [[ $file == *.sources ]] && format=sources
  : >"$work/new"
  if ! awk -v fmt="$format" -v out="$work/new" "$filter" "$file" >"$work/report" 2>"$work/error"; then
    # The reason is printed without characters a workflow command could use.
    reason=$(head -c 300 "$work/error" | tr -c 'A-Za-z0-9 ._/-' ' ' || true)
    echo "::warning::Cannot parse $file; it is left as it is. awk said: $reason"
    continue
  fi
  grep -q '^D' "$work/report" || {
    while IFS=$'\t' read -r kind urls; do
      [[ $kind == M ]] && echo "::warning::$file lists $urls beside other hosts in one entry; it is left as it is."
    done <"$work/report"
    continue
  }
  # Disabling an entry never removes a line, so a shorter result is a broken
  # one and must not replace a file apt reads.
  if (($(wc -l <"$work/new") < $(wc -l <"$file"))); then
    echo "::warning::The rewritten $file lost lines; it is left as it is."
    continue
  fi
  if [[ -w $file ]]; then
    cat "$work/new" >"$file" || {
      echo "::warning::Cannot write $file; it is left as it is."
      continue
    }
  # shellcheck disable=SC2086 # the sudo command is a word list on purpose
  elif ! $apt_sudo tee "$file" <"$work/new" >/dev/null 2>&1; then
    echo "::warning::Cannot write $file; it is left as it is."
    continue
  fi
  while IFS=$'\t' read -r kind urls; do
    case $kind in
      D)
        echo "Disabled apt source in $file: $urls"
        disabled=$((disabled + 1))
        ;;
      M) echo "::warning::$file lists $urls beside other hosts in one entry; it is left as it is." ;;
    esac
  done <"$work/report"
done

if ((disabled == 0)); then
  echo 'No packages.microsoft.com apt source to disable.'
fi
