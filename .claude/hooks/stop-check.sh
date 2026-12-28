#!/usr/bin/env bash
# Khi Claude dừng: chạy check nhanh nếu code đã đổi. Lỗi thì trả về cho Claude sửa (exit 2).
# Mỗi trạng thái code chỉ kiểm tra một lần. Sau 3 lần sửa vẫn lỗi thì để Claude dừng và báo cho bạn.
# Phần chưa được kiểm tra, lỗi có sẵn, hạn soát khung: báo cho bạn một lần mỗi phiên.
#
# Repo đã đỏ sẵn từ trước: khi chưa sửa gì, chạy "bash <file này> baseline" để ghi mốc.
# Từ đó chỉ lỗi chưa có trong mốc mới bị trả về cho Claude.
set -u
input=""; if [ "${1:-}" != baseline ]; then input="$(cat)"; fi
cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}" || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0
check=.claude/check.local.sh # bản cá nhân, dùng trong repo của nhóm
[ -f "$check" ] || check=scripts/check.sh

state="$(git rev-parse --git-path review-kit-last-check)" # <dấu vết code> <mã kết quả> <số lần đã trả lại Claude trong lượt này>
told="$(git rev-parse --git-path review-kit-told)" # dòng đầu là phiên, các dòng sau là điều đã báo trong phiên đó
known="$(git rev-parse --git-common-dir)/review-kit-baseline" # mốc lỗi có sẵn, mọi worktree dùng chung
log="$(git rev-parse --git-path review-kit-output)" # toàn bộ đầu ra của lần kiểm tra gần nhất

# Chạy check quick, đặt $out và $code. Hook quá giờ thì Claude Code hủy nó mà không báo ai, nên tự dừng trước rồi nói ra.
limit=170 # giây, phải nhỏ hơn "timeout" của hook trong settings
too_slow="$check quick chạy quá $limit giây nên bị dừng, chưa kiểm tra được gì. Chuyển bớt lệnh chậm sang full, hoặc tăng limit trong hook và timeout trong settings."
run_quick() {
  SECONDS=0
  {
    set -m # mỗi lệnh nền là một nhóm tiến trình, để dừng được cả các lệnh con
    bash "$check" quick > "$log" 2>&1 < /dev/null & job=$!
    (sleep "$limit"; kill -- "-$job") > /dev/null 2>&1 < /dev/null & timer=$!
    set +m
  } 2>/dev/null # máy bận thì bash có lúc in "child setpgid ... not permitted", dù nhóm vẫn được tạo
  trap 'kill -- "-$job" "-$timer" 2>/dev/null' EXIT
  wait "$job" 2>/dev/null; code=$?
  if [ "$SECONDS" -ge "$limit" ]; then code=124; fi
  out="$(cat "$log")"
}

dirty() { [ -n "$(git status --porcelain 2>/dev/null)" ]; }
pushed() { [ -n "$(git branch -r --contains HEAD 2>/dev/null)" ]; }
# Đầu ra của riêng các lệnh hỏng: phần đang xanh thêm bớt gì cũng không tính. Bỏ những thứ mỗi lần chạy một khác: số,
# thời gian (Vitest còn đổi thứ tự trong dòng Duration), mã ngẫu nhiên (UUID, Object@1a2b3c4d, 0x...), đường dẫn tới repo.
# Rồi xếp lại, để lỗi cũ bị đẩy xuống vài dòng vẫn khớp với mốc. check.sh không đánh dấu lệnh hỏng thì lấy hết.
failing_lines() {
  printf '%s\n' "$out" | root="$PWD" LC_ALL=C awk '
    BEGIN { root = ENVIRON["root"] }
    {
      s = $0; line[NR] = ""
      while (i = index(s, root)) { line[NR] = line[NR] substr(s, 1, i - 1) "."; s = substr(s, i + length(root)) }
      line[NR] = line[NR] s
    }
    /^==> / { from[substr($0, 5)] = NR }
    sub(/^<== hỏng: /, "") { n++; for (i = from[$0] + 0; i < NR; i++) keep[i] = 1 }
    END { for (i = 1; i <= NR; i++) if (line[i] != "" && (!n || i in keep || line[i] ~ /^LỖI: /)) print line[i] }
  ' | LC_ALL=C sed -E 's/[0-9A-Fa-f]{8}(-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}/#/g; s/@[0-9a-f]{5,8}([^0-9A-Za-z]|$)/@#\1/g; s/0x[0-9A-Fa-f]+/#/g
      s/^( *Duration +[0-9.]+m?s) \(.*/\1/; s/[0-9]+([.,:][0-9]+)*/#/g; s/# ?(ms|min|s|m|h)([^A-Za-z]|$)/#\2/g; s/#( #)+/#/g; s/(# [a-z]+)s([^a-z]|$)/\1\2/g' | LC_ALL=C sort
}
lines_after() { printf '%s\n' "$out" | LC_ALL=C sed -n "s/^$1: //p"; }

if [ "${1:-}" = baseline ]; then
  # Chỉ ghi khi chưa sửa gì, để lỗi của mình không lẫn vào lỗi có sẵn
  why=""
  if dirty; then why=" Đang có thay đổi chưa commit: chạy git stash -u, ghi mốc, rồi git stash pop."; fi
  if ! pushed; then why="$why Commit hiện tại chưa có trên remote: ghi mốc ở nhánh gốc, vừa pull xong."; fi
  if [ -n "$why" ]; then echo "Chưa ghi mốc.$why" >&2; exit 1; fi
  run_quick
  if [ "$code" = 0 ]; then rm -f "$known"; echo "$check quick đang xanh, không cần mốc."; exit 0; fi
  if [ "$code" = 124 ]; then echo "Chưa ghi mốc: $too_slow" >&2; exit 1; fi
  failing_lines > "$known"
  if [ ! -s "$known" ]; then rm -f "$known"; echo "Chưa ghi mốc: $check quick hỏng nhưng không lấy được danh sách lỗi." >&2; exit 1; fi
  rm -f "$state" # lần dừng sau phải kiểm tra lại, dù code chưa đổi
  echo "Đã ghi mốc. Từ giờ hook chỉ trả về cho Claude lỗi chưa có trong mốc. Đang đỏ sẵn:"
  lines_after LỖI | sed 's/^/  /'
  exit 0
fi

# Không có gì mới so với remote: phần còn lại CI lo.
if ! dirty && pushed; then exit 0; fi

untracked() {
  git ls-files -o --exclude-standard -z | while IFS= read -r -d '' f; do
    if [ -f "$f" ]; then printf '%s\0' "$f"; fi
  done
}
fingerprint() {
  {
    cat "$check"
    git rev-parse HEAD
    git diff HEAD --binary || git diff --cached --binary
    untracked
    untracked | xargs -0 git hash-object --
  } 2>/dev/null | git hash-object --stdin
}
tell_user() { printf '{"systemMessage": "%s"}\n' "$(printf '%s' "$1" | LC_ALL=C tr -d '"\\' | LC_ALL=C tr '\n\t' '  ')"; exit 0; }
# Thêm một câu (một dòng) vào lời báo cho người dùng, nếu phiên này chưa báo câu đó
session="$(printf '%s' "$input" | sed -n 's/.*"session_id" *: *"\([^"]*\)".*/\1/p')"
notes=""
note() {
  if [ "$(head -n 1 "$told" 2>/dev/null)" != "$session" ]; then printf '%s\n' "$session" > "$told"; fi
  if ! grep -qxF -- "$1" "$told" 2>/dev/null; then printf '%s\n' "$1" >> "$told"; notes="$notes$1 "; fi
}

last="" last_code=0 tries=0
read -r last last_code tries 2>/dev/null < "$state"
case "$input" in *'"stop_hook_active":true'* | *'"stop_hook_active": true'*) ;; *) tries=0 ;; esac

if [ "$(fingerprint)" = "$last" ]; then
  [ "$last_code" = 0 ] && exit 0
  tell_user "$check quick chưa đạt ở lần kiểm tra trước, và code chưa đổi từ đó."
fi

run_quick
if [ "$code" = 124 ]; then echo "$(fingerprint) 124 0" > "$state"; tell_user "$too_slow"; fi
only_known=0 fresh=""
if [ "$code" != 0 ] && [ -s "$known" ]; then
  failing="$(failing_lines)" # rỗng nghĩa là không so được, không phải là hết lỗi
  if fresh="$(printf '%s\n' "$failing" | LC_ALL=C comm -13 "$known" -)" && [ -n "$failing" ] && [ -z "$fresh" ]; then only_known=1; fi
fi

if [ "$code" = 0 ] || [ "$only_known" = 1 ]; then
  echo "$(fingerprint) 0 0" > "$state"
  skipped="$(lines_after 'BỎ QUA' | sed 's/$/./' | tr '\n' ' ')"
  if [ -n "$skipped" ]; then
    note "Có phần chưa được kiểm tra: ${skipped}Thêm lệnh kiểm tra, hoặc thêm thư mục đó vào ignore, trong $check."
  elif [ "$code" = 0 ]; then
    rm -f "$known" # mọi thứ đã xanh: lỗi cũ mà quay lại thì là lỗi mới
  fi
  if [ "$only_known" = 1 ]; then
    note "Lỗi có sẵn từ trước vẫn còn, không phải do thay đổi lần này: $(lines_after LỖI | tr '\n' ';' | sed 's/;$//; s/;/; /g')."
  fi
  due="$(sed -n 's/^Soát lần tới: \([0-9]\{4\}-[0-9][0-9]-[0-9][0-9]\).*/\1/p' LESSONS.md 2>/dev/null | head -n 1)"
  if [ -n "$due" ] && ! [[ "$(date +%F)" < "$due" ]]; then note "Đã đến hạn soát khung ($due). Nói với Claude: soát khung."; fi
  if [ -n "$notes" ]; then tell_user "$notes"; fi
  exit 0
fi

tries=$((tries + 1))
echo "$(fingerprint) $code $tries" > "$state"
if [ "$tries" -gt 3 ]; then
  tell_user "$check quick vẫn lỗi sau 3 lần Claude sửa. Cần bạn xem."
fi

{
  echo "$check quick thất bại. Sửa lỗi do thay đổi của bạn gây ra; lỗi do môi trường thì báo người dùng. Đừng sửa lan hay nới lỏng kiểm tra."
  if [ -n "$fresh" ]; then
    echo "Chưa có trong mốc lỗi có sẵn (số đã thay bằng #):"
    printf '%s\n' "$fresh" | head -n 20
  fi
  echo "Lỗi có sẵn từ trước thì để nguyên, báo người dùng và đề nghị ghi mốc bằng: bash ${0#"$PWD"/} baseline"
  echo "Đầu ra (60 dòng cuối, đầy đủ ở $log):"
  printf '%s\n' "$out" | tail -n 60
} >&2
exit 2
