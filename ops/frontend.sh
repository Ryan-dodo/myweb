#!/usr/bin/env bash
# Run as the website owner, never as root.
set -euo pipefail
umask 022
test "$EUID" != 0
site="$HOME/myweb/frontend"
state="$HOME/.local/share/myweb-release"
mkdir -p "$state"
chmod 700 "$state"
script=$(realpath "$0")
cd "$site"
test -s dist/index.html
test ! -L dist
exec 9>"$state/lock"
if ! flock -n 9; then
  echo "Deployment lock busy, waiting up to 90s" >&2
  flock -w 90 9 || { echo "Deployment lock timeout" >&2; exit 1; }
fi

exchange() {
  python3 - "$1" "$2" <<'PY'
import ctypes, os, sys
libc = ctypes.CDLL(None, use_errno=True)
if libc.renameat2(-100,os.fsencode(sys.argv[1]),-100,os.fsencode(sys.argv[2]),2):
    raise OSError(ctypes.get_errno(), "atomic directory exchange failed")
PY
}

if [[ ${1:-} == rollback ]]; then
  test -s "$state/previous/index.html"
  touch "$state/paused"
  exchange dist "$state/previous"
  echo "Rolled back. Automatic updates paused."
  exit
fi
if [[ ${1:-} == install ]]; then
  for app in node npm git python3 curl flock; do command -v "$app" >/dev/null; done
  unit="$HOME/.config/systemd/user"
  mkdir -p "$unit"
  install -m 700 "$script" "$state/deploy"
  cat > "$unit/myweb-frontend.service" <<UNIT
[Unit]
Description=Publish verified myweb frontend
[Service]
Type=oneshot
NoNewPrivileges=yes
Environment="PATH=$(dirname "$(command -v node)"):$(dirname "$(command -v npm)"):/usr/local/bin:/usr/bin:/bin"
ExecStart=%h/.local/share/myweb-release/deploy
TimeoutStartSec=15min
UNIT
  cat > "$unit/myweb-frontend.timer" <<'UNIT'
[Unit]
Description=Check for verified myweb frontend releases
[Timer]
OnStartupSec=30s
OnUnitInactiveSec=3min
AccuracySec=10s
[Install]
WantedBy=timers.target
UNIT
  sudo loginctl enable-linger "$(id -un)"
  systemctl --user daemon-reload
  exec 9>&-
  systemctl --user enable --now myweb-frontend.timer
  systemctl --user start myweb-frontend.service || {
    journalctl --user -u myweb-frontend.service -n 25 --no-pager
    exit 1
  }
  cat dist/release.txt
  exit
fi
[[ ! -f "$state/paused" ]] || { echo "Paused"; exit 0; }
export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=12'
ref=refs/remotes/origin/production-frontend
git fetch --no-tags origin "refs/heads/production-frontend:$ref" "refs/heads/main:refs/remotes/origin/main"
rev=$(git rev-parse "$ref")
test "$rev" = "$(git rev-parse refs/remotes/origin/main)" || { echo 'Waiting for verification'; exit 0; }
if [[ -f dist/release.txt ]] && [[ $(cat dist/release.txt) == "$rev" ]]; then
  echo "Already deployed $rev"
  exit 0
fi
tmp=$(mktemp -d "$state/build.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
git -C .. archive "$rev" frontend | tar -x -C "$tmp"
build="$tmp/frontend"
test -d src/photos
cp -a src/photos/. "$build/src/photos/"
if cmp -s package-lock.json "$build/package-lock.json" && cmp -s package.json "$build/package.json" && [[ -x node_modules/.bin/vite ]]; then
  cp -a node_modules "$build/"
else
  (cd "$build" && npm ci --no-audit --no-fund)
fi
(cd "$build" && VITE_API_BASE_URL=/ npm run build)
test -s "$build/dist/index.html"
printf '%s\n' "$rev" > "$build/dist/release.txt"
exchange dist "$build/dist"
trap 'exchange dist "$build/dist"; echo "Health check failed, restored previous site" >&2' ERR
curl -fsS --max-time 12 --resolve siniandryan.top:443:127.0.0.1 https://siniandryan.top/release.txt | grep -Fx "$rev"
curl -fsS --max-time 12 --resolve siniandryan.top:443:127.0.0.1 https://siniandryan.top/photography | cmp - dist/index.html
trap - ERR
if [[ -d "$state/previous" ]]; then mv "$state/previous" "$tmp/older"; fi
mv "$build/dist" "$state/previous"
echo "Released $rev"
