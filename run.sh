#!/usr/bin/env bash
# License As-Of GitHub Action. Inputs come only from env (LAO_*), never interpolated.
set -uo pipefail

# Strip control chars (newlines included) so values cannot add GITHUB_OUTPUT lines or workflow commands.
# Also break the legacy '##[cmd]' form, which the runner matches anywhere in a line (not only at the start).
clean() { printf '%s' "$1" | tr -d '\000-\037\177' | sed -e 's/##\[/# #[/g' | head -c "${2:-300}"; }
# Workflow command data escaping (%, CR, LF), per GitHub docs.
wcmd() { clean "$1" 2000 | sed -e 's/%/%25/g'; }
err() { echo "::error title=License As-Of::$(wcmd "$*")"; echo "License As-Of: $(clean "$*" 2000)" >&2; }
out() { [ -n "${GITHUB_OUTPUT:-}" ] && printf '%s=%s\n' "$1" "$(clean "$2")" >> "$GITHUB_OUTPUT"; }
# Markdown/HTML-safe text for the step summary.
md() { clean "$1" | sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' -e 's/|/\\|/g' -e "s/\`/'/g"; }
summary() { [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '%s\n' "$*" >> "$GITHUB_STEP_SUMMARY"; }

for bin in curl jq; do
  command -v "$bin" >/dev/null || { err "$bin is not installed on this runner; use ubuntu-latest or macos-latest, or install $bin first."; exit 2; }
done

REPO="${LAO_REPO:-}"; TAG="${LAO_TAG:-}"; DATE="${LAO_DATE:-}"; LPATH="${LAO_PATH:-}"
ALLOW="${LAO_ALLOW:-}"; FOU="${LAO_FAIL_ON_UNKNOWN:-false}"
API="${LAO_API_URL:-https://license-as-of.factota.dev}"; API="${API%/}"

if ! [[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  err "input 'repo' must be owner/name, e.g. hashicorp/terraform (got '${REPO}')."; exit 2
fi
if [ -z "$TAG" ] && [ -z "$DATE" ]; then
  err "set input 'tag' (e.g. v1.6.0) or 'date' (YYYY-MM-DD)."; exit 2
fi
if [ -n "$DATE" ] && ! [[ "$DATE" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
  err "input 'date' must be YYYY-MM-DD (got '${DATE}')."; exit 2
fi
if ! [[ "$API" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~/-]*)?$ || "$API" =~ ^http://(localhost|127\.0\.0\.1)(:[0-9]+)?$ ]]; then
  err "input 'api-url' must be an https:// URL"; exit 2
fi

enc() { jq -rn --arg v "$1" '$v|@uri'; }
URL="$API/api/asof?repo=$(enc "$REPO")"
[ -n "$TAG" ] && URL="$URL&tag=$(enc "$TAG")"
[ -n "$DATE" ] && URL="$URL&date=$(enc "$DATE")"
[ -n "$LPATH" ] && URL="$URL&path=$(enc "$LPATH")"

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
# Our own self-test (this repo's CI, or test.sh) identifies itself so usage counts only real users.
UA="license-as-of-action/1"
if [ "${GITHUB_REPOSITORY:-}" = "factotalabs/license-as-of" ] || [ "${LAO_SELFTEST:-}" = "1" ]; then UA="license-as-of-action-selftest/1"; fi
call() {
  curl -sS --max-time 30 -A "$UA" -D "$TMP/h" -o "$TMP/b" -w '%{http_code}' "$URL" 2>"$TMP/e" || echo "000"
}
CODE="$(call)"
if [ "$CODE" = "429" ] || [ "$CODE" = "503" ]; then
  WAIT="$(grep -i '^retry-after:' "$TMP/h" | tr -dc '0-9' | head -c 5)"
  [ -z "$WAIT" ] && WAIT="$(jq -r '.retry_after_seconds // empty' "$TMP/b" 2>/dev/null | tr -dc '0-9' | head -c 2)"
  [ -z "$WAIT" ] && WAIT=5
  [ "$WAIT" -gt 15 ] && WAIT=15
  echo "API answered $CODE; retrying once in ${WAIT}s."
  sleep "$WAIT"; CODE="$(call)"
fi

MSG="$(clean "$(jq -r '[.error, .hint] | map(select(. != null)) | map(tostring) | join(" ")' "$TMP/b" 2>/dev/null || true)")"
case "$CODE" in
  200) ;;
  400) err "bad request: ${MSG:-check repo, tag, date and path}"; exit 2 ;;
  404) err "not found: ${MSG:-check that $REPO is a public GitHub repo and the tag exists}"; exit 2 ;;
  429|503) err "API busy ($CODE) after one retry: ${MSG} Re-run the job in a few minutes, or pin 'tag' (tag lookups skip the GitHub API)."; exit 3 ;;
  000) err "could not reach $API: $(cat "$TMP/e"). Check the runner's network."; exit 3 ;;
  *) err "unexpected HTTP $CODE from API: ${MSG}"; exit 3 ;;
esac

j() { clean "$(jq -r "($1 // empty) | tostring" "$TMP/b" 2>/dev/null)"; }
# Keep API values only in their expected shape; anything else is treated as empty.
spdx() { [[ "$1" =~ ^[A-Za-z0-9.+-]{1,64}$ ]] && printf '%s' "$1"; }
ymd() { [[ "$1" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && printf '%s' "$1"; }
LIC="$(spdx "$(j '.license_on_date')")"
PROOF="$(j '.evidence.license_file')"; [ -z "$PROOF" ] && PROOF="$(j '.evidence.source')"
[[ "$PROOF" =~ ^https://(github\.com|raw\.githubusercontent\.com)/[^[:space:]\<\>\"\'\`]+$ ]] || PROOF=""
CD="$(ymd "$(j '.change_date')")"; CL="$(spdx "$(j '.change_license')")"
RTAG="$(j '.tag_resolved')"; [ -z "$RTAG" ] && RTAG="$(j '.tag')"; RTAG="$(clean "$RTAG" 128)"
QDATE="$(ymd "$(j '.query_date')")"; SRC="$(spdx "$(j '.source_license')")"

out license "$LIC"; out proof-url "$PROOF"; out change-date "$CD"; out change-license "$CL"

echo "$REPO@$RTAG on $QDATE: ${LIC:-unknown} (file says ${SRC:-unrecognised})"
[ -n "$CD" ] && echo "Change Date $CD -> ${CL:-?}"
echo "Proof: $PROOF"
WARN="$(clean "$(j '.warning')" 400)"
[ -n "$WARN" ] && echo "::warning title=License As-Of::$(wcmd "$REPO@$RTAG: $WARN")"

STATUS="ok"; RC=0
if [ -z "$LIC" ]; then
  STATUS="unknown license"
  if [ "$FOU" = "true" ]; then err "license of $REPO@$RTAG not recognised; read $PROOF by hand, or set fail-on-unknown: false."; RC=1
  else echo "::warning title=License As-Of::$(wcmd "license of $REPO@$RTAG not recognised; read $PROOF")"; fi
elif [ -n "$ALLOW" ]; then
  FOUND=0
  while IFS= read -r a; do
    a="$(printf '%s' "$a" | tr -d '[:space:]')"
    [ -n "$a" ] && [ "$(printf '%s' "$a" | tr '[:upper:]' '[:lower:]')" = "$(printf '%s' "$LIC" | tr '[:upper:]' '[:lower:]')" ] && FOUND=1
  done < <(printf '%s\n' "$ALLOW" | tr ',' '\n')
  if [ "$FOUND" = 1 ]; then STATUS="allowed"
  else
    STATUS="NOT allowed"; RC=1
    hint=""; [ -n "$CD" ] && hint=" It becomes ${CL} on ${CD}."
    err "$REPO@$RTAG is $LIC, not in allow list ($(printf '%s' "$ALLOW" | tr '\n' ',')).${hint} Pin an allowed version or update 'allow'. Proof: $PROOF"
  fi
fi

summary "### License As-Of: $(md "$REPO@$RTAG")"
summary ""
summary "| | |"
summary "|---|---|"
summary "| License on $QDATE | **${LIC:-unknown}** ($STATUS) |"
[ -n "$CD" ] && summary "| Change Date | $CD, becomes ${CL:-?} |"
summary "| Proof | $(md "$PROOF") |"
[ -n "$WARN" ] && summary "| Warning | $(md "$WARN") |"
summary ""
summary "Checked with [License As-Of](https://license-as-of.factota.dev) by Factota."
exit $RC
