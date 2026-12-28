#!/usr/bin/env bash
# Một nguồn duy nhất cho mọi kiểm tra; máy bạn, hook và CI cùng gọi file này.
# Nhận một trong ba chế độ: install, quick, full (mặc định).
# Tự nhận Node (npm/pnpm/yarn/bun), Maven, Gradle ở gốc và ở thư mục con.
# Ngôn ngữ khác: thêm lệnh vào mục "Kiểm tra riêng của dự án" ở cuối file.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(dirname "$here")"
self="${here##*/}/${0##*/}" # tên file này, để in trong lời nhắc
cd "$root"

# Thư mục không cần kiểm tra, cách nhau bằng dấu |. Sẵn có android, ios vì đó thường là vỏ do React Native, Flutter sinh ra.
ignore='android|ios'

# Đổi thành 1 khi unit test đang xanh, xong trong khoảng 30 giây và không nối tới database hay dịch vụ nào:
# quick chạy luôn, nhờ đó hook bắt được cả lỗi tính sai.
quick_tests=0

mode="${1:-full}"
case "$mode" in install|quick|full) ;; *) echo "Dùng: $0 [install|quick|full]" >&2; exit 64 ;; esac
dir=. # dự án đang kiểm tra, tính từ gốc
ran=0
# Lệnh hỏng thì ghi lại rồi chạy tiếp, để một lần chạy thấy hết mọi chỗ hỏng. Ghi ra file vì run có thể nằm trong ( ).
# Hook lấy phần nằm giữa "==> tên" và "<== hỏng: tên" để so với lỗi có sẵn.
failures="$(mktemp)"
run() {
  local name="$*" code
  if [ "$dir" != . ]; then name="[$dir] $name"; fi
  echo "==> $name"; ran=1
  set +e; (set -e; "$@"); code=$?; set -e
  if [ "$code" != 0 ]; then echo "<== hỏng: $name"; printf '%s\n' "$name" >> "$failures"; fi
}
# Luôn chạy khi thoát: không xanh thì có ít nhất một dòng LỖI nói vì sao, và mã thoát khác 0. Hook đọc các dòng này.
finish() {
  local code=$? name
  if [ "$code" != 0 ]; then echo "$self dừng giữa chừng, mã $code" >> "$failures"; fi
  if [ -s "$failures" ]; then
    echo
    while IFS= read -r name; do echo "LỖI: $name"; done < "$failures"
    if [ "$code" = 0 ]; then code=1; fi
  fi
  rm -f "$failures"
  exit "$code"
}
trap finish EXIT
# Phần nào không kiểm tra được thì phải nói ra; hook tìm các dòng này để báo cho bạn.
skipped=0
skip() { echo "BỎ QUA: $*"; skipped=1; }

# --- Tìm các dự án trong repo ---
# Đường dẫn các file có tên này, trừ file git bỏ qua, thư mục ẩn và thư mục trong ignore
not_project="/(\.[^/]*${ignore:+|$ignore})/"
find_files() {
  local f patterns=()
  for f in "$@"; do patterns+=("$f" "*/$f"); done
  if git rev-parse --git-dir >/dev/null 2>&1; then
    git ls-files -co --exclude-standard -z -- "${patterns[@]}" | tr '\0' '\n'
  else
    printf '%s\n' "$@"
  fi | sort -u | while IFS= read -r f; do
    if [ -f "$f" ] && ! [[ "/$f" =~ $not_project ]]; then printf '%s\n' "$f"; fi
  done
}
dirs_with() { find_files "$@" | while IFS= read -r f; do dirname "$f"; done | sort -u; }
# Có thư mục cha nào cũng chứa một trong các file này không. Có thì cha lo luôn phần con (workspace, module).
inside_another() {
  local d="$1" f; shift
  while [ "$d" != . ]; do
    d="$(dirname "$d")"
    for f in "$@"; do if [ -f "$d/$f" ]; then return 0; fi; done
  done
  return 1
}
# Gọi hàm $1 trong từng thư mục của danh sách $2. Đọc qua fd 3 để lệnh bên trong không nuốt mất danh sách.
in_each() {
  while IFS= read -r dir <&3; do
    if [ -n "$dir" ]; then cd "$root/$dir"; "$1"; fi
  done 3<<<"$2"
  cd "$root"; dir=.
}

# --- Node ---
pm_by_lockfile() {
  if [ -f "$1/bun.lock" ] || [ -f "$1/bun.lockb" ]; then echo bun
  elif [ -f "$1/pnpm-lock.yaml" ]; then echo pnpm
  elif [ -f "$1/yarn.lock" ]; then echo yarn
  elif [ -f "$1/package-lock.json" ]; then echo npm; fi
}
node_dirs() {
  dirs_with package.json | while IFS= read -r d; do
    # Nằm trong dự án Node khác mà không có lockfile riêng: là package của workspace
    if inside_another "$d" package.json && [ -z "$(pm_by_lockfile "$d")" ]; then continue; fi
    printf '%s\n' "$d"
  done
}
# In: <trình quản lý gói hoặc -> <có dùng thư viện không: 1|0> <những script trong $1 mà dự án có>
node_info() {
  WANT="$1" node -p '
    const p = require("./package.json"), s = p.scripts || {}
    const libs = Object.keys({ ...p.dependencies, ...p.devDependencies }).length
    const exists = k => s[k] && !s[k].includes("no test specified") // mẫu của npm init
    ;[(p.packageManager || "-").split("@")[0], libs ? 1 : 0, ...process.env.WANT.split(" ").filter(exists)].join(" ")'
}
check_node() {
  local info pm libs scripts s want='lint typecheck'
  if [ "$quick_tests" = 1 ]; then want="$want test"; fi
  if [ "$mode" = full ]; then want='lint typecheck test build'; fi
  info="$(node_info "$want")"
  read -r pm libs scripts <<<"$info"
  if [ "$pm" = - ]; then pm="$(pm_by_lockfile .)"; pm="${pm:-npm}"; fi

  if [ "$mode" = install ]; then
    case "$pm" in
      npm) if [ -f package-lock.json ]; then run npm ci; else run npm install; fi ;;
      yarn) run yarn install ;;
      *) run "$pm" install --frozen-lockfile ;;
    esac
  elif [ -z "$scripts" ]; then
    skip "$dir/package.json không có script ${want// /, }"
  elif [ "$mode" = quick ] && [ "$libs" = 1 ] && [ ! -d node_modules ]; then
    skip "${dir/#./thư mục gốc} chưa có node_modules, chạy $self install"
  else
    for s in $scripts; do run "$pm" run "$s"; done
  fi
}
# package.json chưa có script lint, test hay build nào để gọi, nên ở đây chỉ dùng phần cài thư viện.
# Thêm script như vậy thì bỏ điều kiện này. "npm run dist" đóng gói .dmg rất nặng, đừng đưa vào đây.
if [ "$mode" = install ]; then in_each check_node "$(node_dirs)"; fi

# --- Java ---
# Dự án cần bản Java khác bản mặc định của máy: đặt JAVA_HOME ở đây, chỉ khi thư mục đó có thật (CI không có).
# java_home của macOS không thấy bản cài qua Homebrew. Tìm bằng: find -L /opt/homebrew/opt /opt/homebrew/Cellar/openjdk -maxdepth 3 -path '*/bin/javac'
gradle_files='build.gradle build.gradle.kts settings.gradle settings.gradle.kts'
java_dirs() {
  dirs_with pom.xml | while IFS= read -r d; do inside_another "$d" pom.xml || printf '%s\n' "$d"; done
  dirs_with $gradle_files | while IFS= read -r d; do
    if [ ! -f "$d/pom.xml" ] && ! inside_another "$d" $gradle_files; then printf '%s\n' "$d"; fi
  done
}
check_java() {
  local tool task
  if [ -f pom.xml ]; then
    tool=mvn; if [ -f mvnw ]; then tool="sh ./mvnw"; fi
    task=test-compile; if [ "$quick_tests" = 1 ]; then task=test; fi
    case "$mode" in quick) run $tool -q -B $task ;; full) run $tool -B verify ;; esac
  else
    tool=gradle; if [ -f gradlew ]; then tool="sh ./gradlew"; fi
    task=testClasses; if [ "$quick_tests" = 1 ]; then task=test; fi
    case "$mode" in quick) run $tool -q $task ;; full) run $tool build ;; esac
  fi
}
in_each check_java "$(java_dirs)"

auto=$ran; ran=0
# --- Kiểm tra riêng của dự án: thêm lệnh vào đây ---
if [ "$mode" != install ]; then
  run node scripts/static-check.mjs syntax  # cú pháp, và tên trùng giữa các script của trang
  run node scripts/static-check.mjs wiring  # preload khớp main process, file và thư viện có thật
  run node scripts/static-check.mjs english # không còn chữ tiếng Bồ Đào Nha
fi
if [ "$mode" = full ]; then
  if [ "$(uname)" = Darwin ]; then run bash .claude/skills/verify/verify.sh all # mở app thật, Claude giả
  else skip "không phải macOS nên chưa mở app thật"; fi
fi

# --- Hết phần riêng ---

if [ "$mode" = install ]; then exit 0; fi
if [ "$ran" = 0 ]; then
  other="$(find_files pyproject.toml requirements.txt go.mod Cargo.toml pubspec.yaml composer.json Gemfile Package.swift '*.csproj' | sed -n '1,3p' | tr '\n' ' ')"
  if [ -n "$other" ]; then skip "${other}chưa có lệnh kiểm tra"; fi
fi
if [ "$auto$ran" = 00 ]; then
  # CI xanh mà không kiểm tra gì thì tệ hơn CI đỏ.
  if [ "$mode" = full ]; then echo "không tìm thấy kiểm tra nào để chạy, thêm lệnh vào $self" >> "$failures"; fi
  if [ "$skipped" = 0 ]; then skip "chưa có kiểm tra nào cho dự án này"; fi
fi
if [ "$skipped" = 1 ]; then echo "Với phần bị bỏ qua: thêm lệnh kiểm tra, hoặc thêm thư mục đó vào ignore, trong $self."; fi
