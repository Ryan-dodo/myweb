#!/usr/bin/env bash
set -euo pipefail
umask 077
test "$EUID" != 0
script=$(realpath "$0")
root="$HOME/myweb"
state="$HOME/.local/share/myweb-api"
unit="$HOME/.config/systemd/user"
mkdir -p "$state" "$unit"
cd "$root/backend"
exec 8>"$state/lock"
flock -n 8 || exit 1
py="$PWD/.venv/bin/python"
test -x "$py"
test -f myweb.db
test -d ../frontend/src/photos
export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=12'
health() {
  for i in {1..20}; do
    if systemctl --user is-active --quiet myweb-api.service &&
       curl -fs --max-time 2 http://127.0.0.1:8000/ | grep -q 'MyWeb backend is running' &&
       curl -fs --max-time 2 -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:8000/api/login | grep -q '账号不能为空'; then return 0; fi
    sleep 1
  done
  return 1
}
link_release() {
  ln -sfn "$1" "$state/next"
  mv -Tf "$state/next" "$state/current"
}
if [[ ${1:-} == rollback ]]; then
  test -d "$state/previous"
  touch "$state/paused"
  link_release "$(readlink -f "$state/previous")"
  systemctl --user restart myweb-api
  health
  exit
fi
[[ ! -f "$state/paused" ]] || { echo 'Backend updates paused'; exit 0; }
ref=refs/remotes/origin/production-frontend
flock -w 60 "$HOME/.local/share/myweb-release/lock" git fetch --no-tags origin "refs/heads/production-frontend:$ref" "refs/heads/main:refs/remotes/origin/main"
rev=$(git rev-parse "$ref")
test "$rev" = "$(git rev-parse refs/remotes/origin/main)"
tree=$(git rev-parse "$rev:backend")
target="$state/$tree"
if [[ ${1:-} != install && $(readlink "$state/current") == "$target" ]]; then exit 0; fi
if [[ ! -d "$target" ]]; then
  tmp=$(mktemp -d "$state/stage.XXXXXXXX")
  git -C .. archive "$rev" backend | tar -x -C "$tmp"
  cmp requirements.txt "$tmp/backend/requirements.txt" || { echo 'Dependency change requires manual review'; exit 1; }
  find "$tmp/backend" -maxdepth 1 -name '.env*' -type f -delete
  ln -s "$root/frontend" "$tmp/frontend"
  mv "$tmp" "$target"
fi
if [[ ${1:-} == install ]]; then
  test ! -e "$state/current"
  test ! -e "$unit/myweb-api.service"
  cmp main.py "$target/backend/main.py"
  cmp database.py "$target/backend/database.py"
  pid=$(ss -H -ltnp 'sport = :8000' | sed -n 's/.*pid=\([0-9]*\),.*/\1/p')
  [[ $pid =~ ^[0-9]+$ ]] || { echo 'Cannot identify port 8000 owner'; exit 1; }
  test "$(readlink "/proc/$pid/cwd")" = "$PWD"
  test "$(cat "/proc/$pid/comm")" = fastapi
  if grep -zqx 'APP_ENV=production' "/proc/$pid/environ"; then echo APP_ENV=production; else echo APP_ENV=; fi > "$state/mode"
fi
export "$(cat "$state/mode")"
"$py" -m compileall -q "$target/backend"
(
  check=$(mktemp -d "$state/check.XXXXXXXX")
  trap 'rm -rf -- "$check"' EXIT
  for file in .env .env.production; do
    if [[ -f "$file" ]]; then ln -s "$PWD/$file" "$check/$file"; fi
  done
  cd "$check"
  "$py" -I -c 'import sys; sys.path.insert(0,sys.argv[1]); import main; assert main.app' "$target/backend"
)
if [[ ${1:-} == install ]]; then
  install -m 700 "$script" "$state/deploy"
  cat > "$unit/myweb-api.service" <<'UNIT'
[Unit]
Description=Myweb FastAPI
[Service]
WorkingDirectory=%h/myweb/backend
EnvironmentFile=%h/.local/share/myweb-api/mode
ExecStart=%h/myweb/backend/.venv/bin/python -m uvicorn main:app --app-dir %h/.local/share/myweb-api/current/backend --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=4
NoNewPrivileges=yes
[Install]
WantedBy=default.target
UNIT
  cat > "$unit/myweb-api-update.service" <<'UNIT'
[Service]
Type=oneshot
ExecStart=%h/.local/share/myweb-api/deploy
NoNewPrivileges=yes
UNIT
  cat > "$unit/myweb-api-update.timer" <<'UNIT'
[Timer]
OnStartupSec=90s
OnUnitInactiveSec=3min
[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable myweb-api.service
  link_release "$target"
  test "$(readlink "/proc/$pid/cwd")" = "$PWD"
  test "$(cat "/proc/$pid/comm")" = fastapi
  kill -TERM "$pid"
  for i in {1..20}; do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  if ! systemctl --user start myweb-api || ! health; then
    systemctl --user disable --now myweb-api
    if ! ss -H -ltn 'sport = :8000' | grep -q .; then
      nohup .venv/bin/fastapi run >>backend.log 2>&1 8>&- </dev/null &
    fi
    echo 'Startup failed. Check journalctl --user -u myweb-api'
    exit 1
  fi
  exec 8>&-
  systemctl --user enable --now myweb-api-update.timer
else
  old=$(readlink -e "$state/current")
  ln -sfn "$old" "$state/previous"
  link_release "$target"
  if ! systemctl --user restart myweb-api || ! health; then
    touch "$state/paused"
    link_release "$old"
    systemctl --user restart myweb-api
    health
    echo 'Rolled back. Automatic backend updates paused.'
    exit 1
  fi
fi
echo "Backend ready: $rev"
