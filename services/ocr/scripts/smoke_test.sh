#!/usr/bin/env bash
#
# Validate a deployed OCR module against a known receipt.
#
# This is the check that cannot run in CI: it needs the real PaddleOCR weights,
# so it is the first thing to run after deploying to the VPS.
#
#   ./scripts/smoke_test.sh https://ocr.yourdomain.com "$ALFRED_OCR_KEY"
#   ./scripts/smoke_test.sh https://ocr.yourdomain.com "$KEY" my-own-receipt.jpg
#
set -euo pipefail

BASE_URL="${1:-}"
API_KEY="${2:-}"
FILE="${3:-$(dirname "$0")/../tests/fixtures/sample_receipt.png}"

if [[ -z "$BASE_URL" || -z "$API_KEY" ]]; then
  echo "usage: $0 <base-url> <api-key> [image-or-pdf]" >&2
  exit 64
fi

BASE_URL="${BASE_URL%/}"
pass=0
fail=0

ok()   { printf '\033[1;32m  ok\033[0m %s\n' "$*"; pass=$((pass+1)); }
bad()  { printf '\033[1;31mFAIL\033[0m %s\n' "$*"; fail=$((fail+1)); }
section() { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }

command -v jq >/dev/null || { echo "jq is required (apt-get install jq)" >&2; exit 69; }
[[ -f "$FILE" ]] || { echo "No such file: $FILE" >&2; exit 66; }

# --- 1. Health ------------------------------------------------------------
section "Health"
health="$(curl -fsS --max-time 30 "$BASE_URL/health")" || { bad "/health unreachable"; exit 1; }
echo "$health" | jq -C .

[[ "$(echo "$health" | jq -r .status)" == "ok" ]] \
  && ok "service reports ok" \
  || bad "service is degraded - the model may still be downloading"

[[ "$(echo "$health" | jq -r .engine_ready)" == "true" ]] \
  && ok "inference engine is loaded" \
  || bad "engine not ready: $(echo "$health" | jq -r .engine_error)"

# --- 2. Auth --------------------------------------------------------------
section "Authentication"
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 \
  -X POST "$BASE_URL/v1/ocr/receipt" -F "file=@$FILE")"
[[ "$code" == "401" ]] && ok "unauthenticated request rejected (401)" || bad "expected 401, got $code"

code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 \
  -X POST "$BASE_URL/v1/ocr/receipt" -H "X-API-Key: definitely-wrong" -F "file=@$FILE")"
[[ "$code" == "403" ]] && ok "wrong key rejected (403)" || bad "expected 403, got $code"

# --- 3. Real inference ----------------------------------------------------
section "Receipt inference"
started=$(date +%s)
response="$(curl -fsS --max-time 300 -X POST "$BASE_URL/v1/ocr/receipt" \
  -H "X-API-Key: $API_KEY" -F "file=@$FILE")" || { bad "receipt request failed"; exit 1; }
elapsed=$(( $(date +%s) - started ))

echo "$response" | jq -C '.receipt | {merchant, date, total, subtotal, vat, tin, invoice_number, warnings}'
echo "$response" | jq -C '.meta'
echo "  round trip: ${elapsed}s"

merchant="$(echo "$response" | jq -r '.receipt.merchant // empty')"
total="$(echo "$response"    | jq -r '.receipt.total // empty')"
rdate="$(echo "$response"    | jq -r '.receipt.date // empty')"
items="$(echo "$response"    | jq -r '.receipt.line_items | length')"

[[ -n "$merchant" ]] && ok "merchant read: $merchant" || bad "no merchant read"
[[ -n "$total"    ]] && ok "total read: $total"       || bad "no total read"
[[ -n "$rdate"    ]] && ok "date read: $rdate"        || bad "no date read"
[[ "$items" -gt 0 ]] && ok "$items line items read"   || bad "no line items read"

# Assertions specific to the bundled fixture; skipped for a user-supplied file.
if [[ "$FILE" == *sample_receipt.png ]]; then
  section "Bundled fixture expectations"
  [[ "$total" == "570.5" || "$total" == "570.50" ]] \
    && ok "total is 570.50 (not the 1,000.00 cash tendered)" \
    || bad "expected total 570.50, got '$total'"
  [[ "$rdate" == "2026-08-14" ]] && ok "date is 2026-08-14" || bad "expected 2026-08-14, got '$rdate'"
  [[ "$merchant" == *"SUPERMARKET"* ]] \
    && ok "merchant contains SUPERMARKET" \
    || bad "unexpected merchant '$merchant'"
fi

# --- Summary --------------------------------------------------------------
printf '\n%s\n' "-----------------------------------------"
if [[ $fail -eq 0 ]]; then
  printf '\033[1;32mAll %d checks passed.\033[0m\n' "$pass"
  echo "The deployment reads real documents correctly."
else
  printf '\033[1;31m%d of %d checks failed.\033[0m\n' "$fail" "$((pass+fail))"
  echo "A wrong total or date usually means the parser needs tuning, not that OCR failed."
  echo "Re-run with your own receipt to see how it reads:"
  echo "  $0 $BASE_URL <key> your-receipt.jpg"
  exit 1
fi
