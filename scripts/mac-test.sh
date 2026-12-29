#!/bin/bash
# Tests the Mac app in a separate copy with its own name and its own data.
#   npm run test:mac [backup.travelvault made elsewhere with the passphrase in mac/test.js]
set -euo pipefail
cd "$(dirname "$0")/.."
BACKUP="${1:-}"
export TEST_FOLDER="${TEST_FOLDER:-$(mktemp -d)}" TEST_SCRIPT="$PWD/mac/test.js"
MAC_APP_ID=io.github.feimma-111.travel-hub.test MAC_APP_NAME="Travel Hub Test" MAC_APP_DIR="$TEST_FOLDER" \
  MAC_APP_EXTRA="-DTESTING mac/Test.swift" scripts/mac-app.sh | tail -1
RUN="$TEST_FOLDER/Travel Hub Test.app/Contents/MacOS/TravelHub"

TEST_STEP=first "$RUN"
[ -s "$TEST_FOLDER/printed.pdf" ] || { echo "The packet did not print." >&2; exit 1; }
TEST_STEP=again "$RUN"
cp "${BACKUP:-$(ls "$TEST_FOLDER"/travel-hub-*.travelvault | head -1)}" "$TEST_FOLDER/in.travelvault"
TEST_STEP=restore "$RUN"
node mac/fake-ollama.mjs "$TEST_FOLDER/ollama.log" &
FAKE=$!
trap 'kill $FAKE' EXIT
sleep 1
TEST_STEP=ai "$RUN"
[ "$(sort "$TEST_FOLDER/ollama.log" | tr '\n' ' ')" = "asked stopped " ] || { echo "Unexpected traffic:" >&2; cat "$TEST_FOLDER/ollama.log" >&2; exit 1; }
echo "Pictures of each step: $TEST_FOLDER"
