#!/usr/bin/env bash
# Runs run.sh against the live API with temp GITHUB_OUTPUT / GITHUB_STEP_SUMMARY.
set -u
DIR="$(cd "$(dirname "$0")" && pwd)"
PASS=0; FAIL=0
t() { # name expected_rc expected_outputs(k=v;k=v) env...
  local name="$1" want="$2" exp="$3"; shift 3
  local o s; o="$(mktemp)"; s="$(mktemp)"
  env -i PATH="$PATH" HOME="$HOME" LAO_SELFTEST=1 GITHUB_OUTPUT="$o" GITHUB_STEP_SUMMARY="$s" "$@" bash "$DIR/run.sh" >/dev/null 2>&1
  local rc=$? ok=1
  [ "$rc" = "$want" ] || ok=0
  local kv=(); [ -n "$exp" ] && IFS=";" read -ra kv <<< "$exp"
  for p in ${kv[@]+"${kv[@]}"}; do [ -z "$p" ] && continue; grep -qxF "$p" "$o" || ok=0; done
  if [ "$want" = 0 ] || [ "$want" = 1 ]; then grep -q "License As-Of" "$s" || ok=0; fi
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "ok   $name (rc=$rc)"; else FAIL=$((FAIL+1)); echo "FAIL $name (rc=$rc, want $want)"; cat "$o"; fi
  rm -f "$o" "$s"
}
t "v1.5.7 allowed MPL-2.0" 0 "license=MPL-2.0;change-date=" LAO_REPO=hashicorp/terraform LAO_TAG=v1.5.7 LAO_ALLOW="MPL-2.0, Apache-2.0"
t "v1.6.0 not allowed" 1 "license=BUSL-1.1;change-date=2027-10-04;change-license=MPL-2.0" LAO_REPO=hashicorp/terraform LAO_TAG=v1.6.0 LAO_ALLOW="MPL-2.0"
t "v1.6.0 report only" 0 "license=BUSL-1.1;proof-url=https://raw.githubusercontent.com/hashicorp/terraform/refs/tags/v1.6.0/LICENSE" LAO_REPO=hashicorp/terraform LAO_TAG=v1.6.0
t "allow list by lines, lowercase" 0 "license=BUSL-1.1" LAO_REPO=hashicorp/terraform LAO_TAG=v1.6.0 LAO_ALLOW=$'mpl-2.0\nbusl-1.1'
t "repo 404" 2 "" LAO_REPO=nope-xx/nope-yyy-zz LAO_TAG=v1
t "bad repo input (injection)" 2 "" LAO_REPO='a/b;$(touch /tmp/pwned)' LAO_TAG=v1
t "no tag no date" 2 "" LAO_REPO=hashicorp/terraform
t "bad date" 2 "" LAO_REPO=hashicorp/terraform LAO_TAG=v1.6.0 LAO_DATE=2023/01/01
t "tag with special chars is url-encoded" 2 "" LAO_REPO=hashicorp/terraform 'LAO_TAG=v1&x=1 #'
# Hostile API (local mock): values must not add GITHUB_OUTPUT lines, workflow commands or HTML; retry wait is capped.
if command -v python3 >/dev/null; then
  MOCK="$(mktemp)"; cat > "$MOCK" <<'PY'
import http.server, json, sys
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if "sleep" in self.path:
            code, b = 429, {"retry_after_seconds": 1.5e300}
        else:
            code, b = 200, {"license_on_date": "MIT\nlicense=MPL-2.0\n::warning::x", "evidence": {"license_file": "https://evil.example/\n::error::x"},
                 "change_date": "2027-01-01\nchange-license=EVIL", "tag_resolved": "v1|<img src=x>\n::error::y ##[set-output name=license;]MIT ##[error]z", "query_date": "2026-01-01", "warning": "w1\n::error::w2\r%0A::warning::w3 <img src=x> | `c`"}
        self.send_response(code); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(json.dumps(b).encode())
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
PY
  python3 -I "$MOCK" 8719 & MP=$!; sleep 1
  o="$(mktemp)"; s="$(mktemp)"
  so="$(env -i PATH="$PATH" GITHUB_OUTPUT="$o" GITHUB_STEP_SUMMARY="$s" LAO_REPO=a/b LAO_TAG=v1 LAO_API_URL=http://127.0.0.1:8719 bash "$DIR/run.sh" 2>&1)"
  ok=1
  [ "$(wc -l < "$o" | tr -d ' ')" = 4 ] || ok=0
  grep -qx 'license=' "$o" || ok=0; grep -qx 'proof-url=' "$o" || ok=0; grep -qx 'change-date=' "$o" || ok=0
  printf '%s\n' "$so" | grep -q '^::error::' && ok=0
  printf '%s\n' "$so" | grep -q '^::warning::' && ok=0
  grep -q '<img' "$s" && ok=0
  grep -q '##\[' <<<"$so" && ok=0; grep -q '##\[' "$s" && ok=0
  grep -q '%0A' <<<"$so" && ok=0; grep -q '%250A' <<<"$so" || ok=0; grep -q '| Warning | w1::error::w2%0A::warning::w3 &lt;img src=x&gt; \\| .c. |' "$s" || ok=0
  if [ $ok = 1 ]; then PASS=$((PASS+1)); echo "ok   hostile API values are neutralised"; else FAIL=$((FAIL+1)); echo "FAIL hostile API values"; cat "$o"; echo "$so"; fi
  start=$(date +%s)
  env -i PATH="$PATH" LAO_REPO=a/b LAO_TAG=sleep LAO_API_URL=http://127.0.0.1:8719 bash "$DIR/run.sh" >/dev/null 2>&1; rc=$?
  if [ $rc = 3 ] && [ $(( $(date +%s) - start )) -le 20 ]; then PASS=$((PASS+1)); echo "ok   huge retry_after is capped"; else FAIL=$((FAIL+1)); echo "FAIL retry cap (rc=$rc)"; fi
  kill $MP; rm -f "$MOCK" "$o" "$s"
fi
t "api-url localhost lookalike rejected" 2 "" LAO_REPO=a/b LAO_TAG=v1 LAO_API_URL=http://localhost.evil.example
t "api-url with query rejected" 2 "" LAO_REPO=a/b LAO_TAG=v1 'LAO_API_URL=https://x.example/?a=b'
# branch instead of tag: passes but warns (log + summary)
o="$(mktemp)"; s="$(mktemp)"
log="$(env -i PATH="$PATH" HOME="$HOME" LAO_SELFTEST=1 GITHUB_OUTPUT="$o" GITHUB_STEP_SUMMARY="$s" LAO_REPO=hashicorp/terraform LAO_TAG=main bash "$DIR/run.sh" 2>&1)"; rc=$?
if [ $rc = 0 ] && printf '%s' "$log" | grep -q '^::warning title=License As-Of::hashicorp/terraform@main: not a tag' && grep -q '| Warning |' "$s"; then PASS=$((PASS+1)); echo "ok   branch ref warns (rc=$rc)"; else FAIL=$((FAIL+1)); echo "FAIL branch ref warns (rc=$rc)"; printf '%s\n' "$log"; fi
rm -f "$o" "$s"
echo "pass=$PASS fail=$FAIL"
[ $FAIL = 0 ]
