#!/usr/bin/env bash
# One iteration of the quiron loop: measure, audit, record, say whether it converged.
#
# Convergence is deliberately not "one clean run". A single pass can be clean
# because a check silently failed to fire, or because the last edit happened to
# land well. Two consecutive clean passes, with the judgement items ruled on in
# both, is the bar. Any FAIL resets the counter to zero.
#
#   check.sh FILE                       run an iteration
#   check.sh FILE --ruled "note"        same, and record that you read and ruled
#                                       on every READ and TELL item this pass
#   check.sh FILE --source ORIGINAL     also list what the rewrite states that the
#                                       original does not (new numbers and links fail);
#                                       repeat it for the writer's notes
#   check.sh FILE --sample PATH         the writer's own texts: their habits are not TELLs
#   check.sh FILE --status              print the state without running
#   check.sh FILE --reset               start the count again
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
# dotagents: Git Bash on Windows ships `python`, not `python3`; prefer python, as githooks/pre-push does (the python3 Store stub can exist but fail).
PY="${PYTHON:-$(command -v python || command -v python3)}"
[ -n "$PY" ] || { echo "python not found on PATH"; exit 2; }
FILE="${1:?usage: check.sh FILE [--ruled \"note\"] [--status] [--reset]}"; shift || true
[ -f "$FILE" ] || { echo "no such file: $FILE"; exit 2; }
# dotagents: state lives under the OS temp dir, keyed by the text's absolute path, so a
# client repo never picks up a stray dotfile next to the text.
STATE_DIR="${TMPDIR:-/tmp}/stop-slop"; mkdir -p "$STATE_DIR"
STATE="$STATE_DIR/$(printf %s "$(cd "$(dirname "$FILE")" && pwd)/$(basename "$FILE")" | "$PY" -c "import hashlib,sys;print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest()[:16])").json"

case "${1:-}" in
  --status) [ -f "$STATE" ] && cat "$STATE" || echo "no state yet"; exit 0 ;;
  --reset)  rm -f "$STATE"; echo "count reset"; exit 0 ;;
esac
RULED=""; SOURCE=(); SAMPLE=()
while [ $# -gt 0 ]; do
  case "$1" in
    --ruled)  RULED="${2:-yes}"; shift 2 || shift ;;
    --source) SOURCE+=("${2:?--source needs the original file}"); shift 2 ;;
    --sample) SAMPLE+=(--sample "${2:?--sample needs a file or folder}"); shift 2 ;;
    *) shift ;;
  esac
done

echo "=== rates"
"$PY" "$HERE/aimeter.py" "${SAMPLE[@]}" "$FILE" | sed -n '3,/features inside/p'
echo
echo "=== checklist"
"$PY" "$HERE/audit.py" --brief "${SAMPLE[@]}" "$FILE"
FAILS=$?
if [ ${#SOURCE[@]} -gt 0 ]; then
  echo
  echo "=== against the source (new numbers or links fail; the rest need a ruling)"
  "$PY" "$HERE/factdiff.py" "${SOURCE[@]}" "$FILE"
  FAILS=$(( FAILS + $? ))
fi
echo
echo "=== guard (residue always; new commitments, quotes and length against the source)"
GUARD_SRC=(); for s in "${SOURCE[@]}"; do GUARD_SRC+=(--source "$s"); done
"$PY" "$HERE/guard.py" "$FILE" ${GUARD_SRC[@]+"${GUARD_SRC[@]}"}
FAILS=$(( FAILS + $? ))

"$PY" - "$STATE" "$FILE" "$FAILS" "$RULED" <<'PY'
import hashlib, json, os, sys
state_path, file_path, fails, ruled = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
digest = hashlib.sha256(open(file_path, "rb").read()).hexdigest()[:12]
st = json.load(open(state_path)) if os.path.exists(state_path) else {"clean_streak": 0, "runs": []}
clean = fails == 0
st["clean_streak"] = st["clean_streak"] + 1 if clean else 0
st["runs"].append({"sha": digest, "fails": fails, "ruled": ruled or None})
st["runs"] = st["runs"][-12:]
json.dump(st, open(state_path, "w"), indent=1)

recent = st["runs"][-2:]
ruled_twice = len(recent) == 2 and all(r["ruled"] for r in recent)
changed = len({r["sha"] for r in recent}) > 1 if len(recent) == 2 else True

print()
if not clean:
    print(f"NOT CONVERGED: {fails} fail(s) above. Fix them and run again. Streak reset to 0.")
elif st["clean_streak"] < 2:
    if ruled:
        print(f"CLEAN PASS 1 of 2, ruled. Re-read the text, revisit the rulings, and run again with"
              f" --ruled.")
    else:
        print(f"CLEAN PASS 1 of 2, not ruled. Rule on every READ and TELL item and run again with"
              f" --ruled \"your rulings\"; both of the last two runs must be ruled.")
elif not ruled_twice:
    print(f"CLEAN PASS {st['clean_streak']}, but the READ and TELL items were not recorded as ruled on "
          f"in both passes. Re-run with --ruled \"what you decided\".")
else:
    print(f"CONVERGED after {len(st['runs'])} run(s): {st['clean_streak']} consecutive clean "
          f"passes, judgement items ruled on in both"
          f"{', text unchanged between them' if not changed else ''}.")
print(f"state: {state_path}")
PY
