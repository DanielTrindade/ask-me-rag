#!/usr/bin/env bash
# Health-check the ask-me-rag Cloud Run deployment end to end.
# Usage: bash scripts/check-deploy.sh
# Validates secret VALUES (not just their existence), the service status,
# and smoke-tests the live endpoints. Never prints secret material.
set -uo pipefail

GCLOUD="${GCLOUD:-gcloud}"
PROJECT="${PROJECT:-$($GCLOUD config get-value project 2>/dev/null)}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-ask-me-rag}"
FAILURES=0

ok()   { echo "  [ok]   $1"; }
fail() { echo "  [FAIL] $1"; FAILURES=$((FAILURES + 1)); }
warn() { echo "  [warn] $1"; }

echo "== Checking secrets in project $PROJECT =="

if $GCLOUD secrets versions access latest --secret=database-url --project="$PROJECT" 2>/dev/null \
  | grep -qE '^postgresql://[^:]+:[^@]+@[0-9.]+:5432/'; then
  ok "database-url has a valid PostgreSQL URL"
else
  fail "database-url is missing or malformed (run scripts/provision-database.sh)"
fi

# Groq key: live test, report status only.
groq_key=$($GCLOUD secrets versions access latest --secret=groq-api-key \
  --project="$PROJECT" 2>/dev/null)
if [ -z "$groq_key" ]; then
  fail "groq-api-key has no accessible version"
else
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 \
    -H "Authorization: Bearer $groq_key" \
    "https://api.groq.com/openai/v1/models" || echo "000")
  if [ "$code" = "200" ]; then
    ok "Groq API key accepted (HTTP 200)"
  else
    fail "Groq API rejected the key (HTTP $code) — run scripts/fill-secrets.sh with a fresh key"
  fi
fi

echo
echo "== Checking Cloud Run service $SERVICE ($REGION) =="
url=$($GCLOUD run services describe "$SERVICE" --region="$REGION" \
  --project="$PROJECT" --format="value(status.url)" 2>/dev/null)
ready=$($GCLOUD run services describe "$SERVICE" --region="$REGION" \
  --project="$PROJECT" --format="value(status.conditions[0].status)" 2>/dev/null)
if [ "$ready" = "True" ] && [ -n "$url" ]; then
  ok "service Ready at $url"
else
  fail "service not Ready (status=${ready:-unknown})"
fi

if [ -n "$url" ]; then
  echo
  echo "== Smoke-testing live endpoints =="
  home=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$url/")
  [ "$home" = "200" ] && ok "GET / -> 200" || fail "GET / -> $home"

  chat_uuid="$(cat /proc/sys/kernel/random/uuid 2>/dev/null || printf '%s' '019f5cf7-7cc8-7d02-b252-4920e3c0861b')"
  chat=$(curl -s --max-time 60 -X POST "$url/api/chat" \
    -H "Content-Type: application/json" \
    -H "Accept-Language: pt-BR" \
    -d "{\"conversationId\":\"$chat_uuid\",\"messages\":[{\"id\":\"smoke-msg\",\"role\":\"user\",\"parts\":[{\"type\":\"text\",\"text\":\"ping\"}]}]}" \
    -w '\n%{http_code}')
  chat_code=$(echo "$chat" | tail -1)
  if [ "$chat_code" = "200" ]; then
    ok "POST /api/chat -> 200 (RAG pipeline responding)"
  else
    fail "POST /api/chat -> $chat_code: $(echo "$chat" | head -1 | head -c 200)"
  fi
fi

echo
if [ "$FAILURES" -eq 0 ]; then
  echo "All checks passed."
else
  echo "$FAILURES check(s) failed."
  exit 1
fi
