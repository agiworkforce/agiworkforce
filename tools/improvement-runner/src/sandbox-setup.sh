# Runs as the first process of new user, network, process and mount namespaces, started by
# sandbox.ts, and hands over to one check with this view of the machine:
#   - the task's copy of the repository and an empty /tmp and home folder can be written
#   - everything else is read-only; the home folder, the clone and every socket are gone
#   - no network but the machine's own loopback, and no process but the check's
# The check then runs in one more user namespace, where it has no power over these mounts.
#
# usage: sandbox-setup.sh <stage> <tree> <scratch> <home> <clone> <uid> <gid> <cwd> <count> [kept...] <command...>
set -eu
trap 'echo "agi-sandbox: the sandbox could not be set up" >&2; exit 97' EXIT

stage=$1 tree=$2 scratch=$3 home=$4 clone=$5 uid=$6 gid=$7 cwd=$8 kept=$9
shift 9

mount --make-rprivate /
mount -t tmpfs -o mode=755 agi-sandbox "$stage"
mkdir "$stage/tree" "$stage/tmp" "$stage/home" "$stage/empty"
mount --bind "$tree" "$stage/tree"
mount --bind "$scratch/tmp" "$stage/tmp"
mount --bind "$scratch/home" "$stage/home"
index=0
while [ "$index" -lt "$kept" ]; do
  mkdir "$stage/kept$index"
  mount --bind "$1" "$stage/kept$index"
  eval "kept_path_$index=\$1"
  shift
  index=$((index + 1))
done

# A flag the machine set on a mount is locked here and has to be repeated.
while read -r _ _ _ _ target options _; do
  case $target in
    "$stage" | "$stage"/* | /proc | /proc/* | /sys | /sys/* | /dev | /dev/*) continue ;;
  esac
  flags=
  for flag in nosuid nodev noexec noatime nodiratime relatime; do
    # Over several lines, because the code scan of CI cannot read it on one.
    case ",$options," in
      *",$flag,"*) flags="$flags,$flag" ;;
    esac
  done
  mount -o "remount,bind,ro$flags" "$(printf '%b' "$target")"
done </proc/self/mountinfo

mount --bind "$stage/tmp" /tmp
[ ! -d "$home" ] || mount --bind "$stage/home" "$home"
for hidden in /run /dev/shm; do
  [ ! -d "$hidden" ] || mount -t tmpfs -o mode=1777 agi-sandbox "$hidden"
done
[ ! -d "$clone" ] || mount --bind "$stage/empty" "$clone"

mkdir -p "$tree"
mount --bind "$stage/tree" "$tree"
index=0
while [ "$index" -lt "$kept" ]; do
  eval "path=\$kept_path_$index"
  mkdir -p "$path"
  mount --bind "$stage/kept$index" "$path"
  mount -o remount,bind,ro "$path"
  index=$((index + 1))
done
# These files are hard links into the package store that every other copy uses too.
if [ -d "$tree/node_modules/.pnpm" ]; then
  mount --bind "$tree/node_modules/.pnpm" "$tree/node_modules/.pnpm"
  mount -o remount,bind,ro "$tree/node_modules/.pnpm"
fi
umount -R "$stage"

# Tests that start a server of their own need loopback, which a new network has switched off.
ip link set lo up 2>/dev/null ||
  ifconfig lo up 2>/dev/null ||
  python3 -I -c 'import fcntl, socket, struct
fcntl.ioctl(socket.socket(), 0x8914, struct.pack("16sh", b"lo", 0x41))' 2>/dev/null || true

cd "$cwd"
trap - EXIT
exec unshare --user --map-user="$uid" --map-group="$gid" -- \
  sh -c ': >/tmp/.agi-sandbox-ready && exec "$@"' sh "$@"
