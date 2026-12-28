#!/usr/bin/env bash
# Mở app thật với hồ sơ tạm, thư mục home tạm và một Claude Code giả. Không gọi mạng tới Claude, không tốn hạn mức.
# Dùng: verify.sh up | smoke | eval "<biểu thức JS>" | shot <file.png> | logs [số dòng] | down | all
set -euo pipefail
cd "$(dirname "$0")/../../.."
here="$PWD/.claude/skills/verify"
# Mỗi worktree một thư mục riêng, để phiên này không tắt nhầm app của phiên khác
tmp="${TMPDIR:-/tmp}"
work="${tmp%/}/claudinho-verify-$(printf '%s' "$PWD" | cksum | cut -d' ' -f1)"
home="$work/home"
profile="$home/Library/Application Support/claudinho-verify"
node="$(command -v node)"

# Chỉ các tiến trình mở bằng đúng hồ sơ tạm này; app thật của bạn không khớp
pids() { pgrep -f -- "--verify-dir=$work( |$)" || true; }
down() {
  local p; p="$(pids)"
  if [ -n "$p" ]; then kill $p 2>/dev/null || true; fi
  for _ in $(seq 25); do [ -z "$(pids)" ] && break; sleep 0.2; done
  p="$(pids)"; if [ -n "$p" ]; then kill -KILL $p 2>/dev/null || true; fi
  case "$work" in */claudinho-verify-*) rm -rf "$work" ;; esac
}

up() {
  down
  if [ ! -x node_modules/.bin/electron ]; then echo "Chưa có Electron trong node_modules. Chạy: bash scripts/check.sh install" >&2; exit 1; fi
  mkdir -p "$home/.local/bin" "$work/project" "$work/claude" "$profile"
  # Claude giả nằm đúng chỗ app tìm bản thật: ~/.local/bin/claude
  printf '#!/bin/sh\nexec "%s" "%s/claude-gia.mjs" "$@"\n' "$node" "$here" > "$home/.local/bin/claude"
  chmod +x "$home/.local/bin/claude"
  : > "$work/claude.log"
  "$node" "$here/seed.mjs" "$work"
  # - env -i: khóa API và cấu hình trong shell của bạn không lọt vào app
  # - CFFIXED_USER_HOME: macOS lấy Application Support từ đây chứ không từ HOME
  # - use-mock-keychain: không đụng Keychain thật
  # - disable-*background*: cửa sổ bị che thì app thử vẫn chạy đủ tốc độ
  # - ANTHROPIC_BASE_URL về cổng chết: lỡ app chạy Claude thật thì cũng không gửi được gì
  (exec nohup env -i PATH="$home/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$(dirname "$node")" HOME="$home" CFFIXED_USER_HOME="$home" \
    USER="${USER:-verify}" TMPDIR="${TMPDIR:-/tmp}" SHELL=/bin/sh LANG=en_US.UTF-8 CLAUDE_CONFIG_DIR="$work/claude" VERIFY_LOG="$work/claude.log" \
    ANTHROPIC_BASE_URL=http://127.0.0.1:1 VIVO_PERFIL=claudinho-verify VIVO_PASTA="$work/project" VIVO_TAMANHO=1280x820 \
    "$node" node_modules/electron/cli.js . --use-mock-keychain --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --remote-debugging-port=0 "--verify-dir=$work"
  ) > "$work/app.log" 2>&1 < /dev/null &
  for _ in $(seq 60); do
    sleep 0.5
    if grep -q '^\[janela\] carregada' "$work/app.log" && [ -s "$profile/DevToolsActivePort" ]; then
      echo "App đang chạy (log: $work/app.log)"; return
    fi
    [ -n "$(pids)" ] || break
  done
  echo "App không mở được. Cuối log:" >&2; tail -n 25 "$work/app.log" >&2
  down; exit 1
}
need_app() { if [ -z "$(pids)" ]; then echo "App chưa chạy. Chạy: verify.sh up" >&2; exit 1; fi; }

case "${1:-}" in
  up) up ;;
  smoke) need_app; "$node" "$here/smoke.mjs" "$work" smoke ;;
  eval) need_app; "$node" "$here/smoke.mjs" "$work" eval "${2:?thiếu biểu thức}" ;;
  shot) need_app; "$node" "$here/smoke.mjs" "$work" shot "${2:?thiếu tên file}" ;;
  logs) tail -n "${2:-40}" "$work/app.log" "$work/claude.log" ;;
  down) down ;;
  all) up; code=0; "$node" "$here/smoke.mjs" "$work" smoke || code=$?; down; exit "$code" ;;
  *) echo "Dùng: $0 up | smoke | eval \"<js>\" | shot <file.png> | logs [số dòng] | down | all" >&2; exit 64 ;;
esac
