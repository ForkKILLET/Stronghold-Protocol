#!/usr/bin/env bash
# Manual Linux regression: verify cleanup even when a child starts its own session.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
runner=
unit=
cleanup() {
  if [[ -n $runner ]]; then kill -TERM "$runner" 2>/dev/null || true; fi
  if [[ -n $unit ]]; then systemctl --user stop "$unit" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
for expected in 0 7 143; do
  rm -f "$tmp/ready"
  bash tools/local-check.sh --small bash -c '
    setsid sleep 60 </dev/null >/dev/null 2>&1 &
    child=$!
    group=$(awk -F: '\''$1 == "0" {print $3}'\'' /proc/self/cgroup)
    printf "%s %s\n" "$child" "${group##*/}" > "$1/ready"
    if [[ $2 == 143 ]]; then sleep 60; fi
    exit "$2"
  ' _ "$tmp" "$expected" > "$tmp/test.log" 2>&1 &
  runner=$!
  unit="sp-local-check-$runner.scope"
  for ((i=0; i<100; i++)); do
    [[ ! -s "$tmp/ready" ]] || break
    sleep 0.05
  done
  if [[ ! -s "$tmp/ready" ]]; then cat "$tmp/test.log"; exit 1; fi
  read -r child actual_unit < "$tmp/ready"
  [[ $actual_unit == "$unit" ]]
  if [[ $expected == 143 ]]; then kill -TERM "$runner"; fi
  if wait "$runner"; then status=0; else status=$?; fi
  runner=
  [[ $status == "$expected" ]]
  if systemctl --user is-active --quiet "$unit" || kill -0 "$child" 2>/dev/null; then
    printf 'Residual process or scope after exit %s: %s / %s\n' "$status" "$child" "$unit" >&2
    exit 1
  fi
  unit=
  printf 'Exit %s: scope and detached child cleaned up.\n' "$status"
done
