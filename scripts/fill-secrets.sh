#!/usr/bin/env bash
# Fill Secret Manager values for ask-me-rag with validation + confirmation.
# Usage: bash scripts/fill-secrets.sh
#
# Safety nets (each of these caught a real production mistake):
#   - Values are masked everywhere; the full secret is never echoed.
#   - The Groq key is live-tested against its API before publishing.
#   - Secrets are created automatically if they don't exist yet.
set -euo pipefail

GCLOUD="${GCLOUD:-gcloud}"
PROJECT="${PROJECT:-$($GCLOUD config get-value project 2>/dev/null)}"

if [ -z "$PROJECT" ]; then
  echo "No GCP project set. Run: gcloud config set project <PROJECT_ID>" >&2
  exit 1
fi

# ---- helpers ----

mask() {
  # Masked preview: first 6 and last 4 chars visible, middle replaced by dots.
  local v="$1"
  local len=${#v}
  if [ "$len" -le 10 ]; then
    printf '%.0s*' $(seq 1 "$len")
    return
  fi
  printf '%s...%s' "${v:0:6}" "${v: -4}"
}

validate_groq_key() {
  # Live-test the key against Groq's OpenAI-compatible models endpoint.
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 \
    -H "Authorization: Bearer $1" \
    "https://api.groq.com/openai/v1/models" || echo "000")
  if [ "$code" = "200" ]; then
    echo "  [ok]   key accepted by api.groq.com"
    return 0
  fi
  echo "  [FAIL] Groq API rejected the key (HTTP $code)." >&2
  echo "         Generate an API key at https://console.groq.com/keys" >&2
  return 1
}

validate_typesafe_key() {
  # Live-test the key against TypeSafe's models endpoint (no tokens consumed).
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 \
    -H "Authorization: Bearer $1" \
    "https://api.typesafe.ai/v1/models" || echo "000")
  if [ "$code" = "200" ]; then
    echo "  [ok]   key accepted by api.typesafe.ai"
    return 0
  fi
  echo "  [FAIL] TypeSafe API rejected the key (HTTP $code)." >&2
  echo "         Generate an API key at https://console.typesafe.ai" >&2
  return 1
}

ensure_secret_exists() {
  local name="$1"
  if ! "$GCLOUD" secrets describe "$name" --project="$PROJECT" >/dev/null 2>&1; then
    echo "  [new]  creating secret $name"
    "$GCLOUD" secrets create "$name" --replication-policy=automatic \
      --project="$PROJECT" --quiet
  fi
}

confirm_publish() {
  local name="$1" masked="$2"
  echo
  echo "  Secret:  $name"
  echo "  Preview: $masked"
  printf '  Publish this value? [y/N]: '
  local reply
  read -r reply
  [ "${reply:-N}" = "y" ] || [ "${reply:-N}" = "Y" ]
}

fill() {
  # Args: name, prompt, validator (optional function name)
  local name="$1" prompt="$2" validator="${3:-}"
  printf '%s' "$prompt"
  read -rs value; echo
  if [ -z "$value" ]; then
    echo "  [skip] empty value for $name"
    return
  fi

  if [ -n "$validator" ]; then
    local rc=0
    "$validator" "$value" || rc=$?
    if [ "$rc" -eq 1 ]; then
      echo "  [skip] $name not published — fix the key and rerun."
      return
    fi
  fi

  if confirm_publish "$name" "$(mask "$value")"; then
    ensure_secret_exists "$name"
    printf '%s' "$value" | "$GCLOUD" secrets versions add "$name" \
      --data-file=- --project="$PROJECT" --quiet
    echo "  [ok]   published new version of $name"
  else
    echo "  [skip] not published — value discarded"
  fi
}

# ---- main ----

echo "Filling secrets for project $PROJECT."
echo "Input is hidden while typing; only a masked preview is ever shown."
echo "Press Enter without typing to skip a secret. Ctrl-C to abort."
echo

fill groq-api-key                 "Groq API key (REQUIRED, used for chat): " validate_groq_key
fill admin-password              "Admin password for /admin (REQUIRED): "
fill typesafe-api-key            "TypeSafe API key (optional, Jev guardrails): " validate_typesafe_key

echo
echo "Done. Verify with: gcloud secrets list --project=$PROJECT"
echo "Then redeploy (or restart) so Cloud Run picks up the ':latest' versions:"
echo "  gcloud builds submit --config cloudbuild.yaml"
