#!/usr/bin/env bash
# Codex에 리뷰를 맡기고 마지막 답변을 결과 파일로 저장한다.
# 사용법: codex-review.sh <지침.md> <결과.md>   (저장소 안에서 실행)
# CODEX_EFFORT로 추론 강도를 바꿀 수 있다 (기본 high)
set -euo pipefail

fail() { echo "실패: $*" >&2; exit 1; }

[ $# -eq 2 ] || fail "사용법: codex-review.sh <지침.md> <결과.md>"
guide=$1
out=$2
root=$(git rev-parse --show-toplevel) || fail "깃 저장소 안에서 실행하세요."
cd "$root"
[ -f "$guide" ] || fail "지침 파일이 없습니다: $guide"
[ "$(basename "$guide")" != "$(basename "$out")" ] || fail "지침과 결과의 파일 이름을 다르게 하세요."
[ -d "$(dirname "$out")" ] || fail "결과 폴더가 없습니다: $(dirname "$out")"
case "$out" in *.md) ;; *) fail "결과 파일은 .md여야 합니다: $out" ;; esac
command -v codex >/dev/null || fail "Codex CLI가 없습니다. npm install -g @openai/codex"
codex login status >/dev/null 2>&1 || fail "Codex에 로그인되어 있지 않습니다. codex login을 실행하세요."

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
answer="$work/answer.md"
log="$work/log.txt"
answer_arg=$answer

args=(exec --ephemeral -s workspace-write -c 'approval_policy="never"' --effort "${CODEX_EFFORT:-high}")
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    # 설정이 없으면 workspace-write가 read-only로 낮아진다
    args+=(-c 'windows.sandbox="unelevated"')
    answer_arg=$(cygpath -m "$answer")
    ;;
esac

# 추적 파일과 새 파일의 내용을 기록해 Codex가 바꾼 파일을 찾는다
snapshot() {
  git ls-files -z -co --exclude-standard | sort -zu | while IFS= read -r -d '' file; do
    if [ -f "$file" ]; then sha256sum -- "$file"; else echo "없음 $file"; fi
  done
}
snapshot > "$work/before"

status=0
codex "${args[@]}" -o "$answer_arg" \
  "$guide 파일을 UTF-8로 읽고 그 지침대로 리뷰해줘. 저장소 파일은 만들거나 고치지 말고, 리뷰 문서 전문을 마지막 답변으로 출력해줘." \
  < /dev/null > "$log" 2>&1 || status=$?
snapshot > "$work/after"

if ! cmp -s "$work/before" "$work/after"; then
  diff "$work/before" "$work/after" >&2 || true
  fail "Codex가 저장소 파일을 바꿨습니다. 위 목록을 확인하세요. 자동으로 되돌리지 않았습니다."
fi
if [ "$status" -ne 0 ]; then
  tail -20 "$log" >&2
  fail "Codex가 오류로 끝났습니다 (종료 코드 $status)."
fi
grep -q '^sandbox: workspace-write' "$log" || {
  grep '^sandbox:' "$log" >&2 || true
  fail "샌드박스가 workspace-write로 실행되지 않았습니다."
}
touch "$answer"
LC_ALL=C sed $'1s/^\xEF\xBB\xBF//' "$answer" > "$work/clean.md" # BOM 제거
if ! grep -q '^# ' "$work/clean.md"; then
  tail -20 "$log" >&2
  fail "리뷰 문서가 나오지 않았습니다."
fi

cp "$work/clean.md" "$out"
echo "저장: $out ($(grep -c '' "$out")줄)"
