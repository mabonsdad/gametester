#!/usr/bin/env bash
# Build the online-rooms Lambda zip (Node.js 22, arm64): the room service
# (backend/rooms) plus the game engine it runs (static/js), unchanged.
#   deploy/aws/build_rooms.sh [output.zip]     (default: build/rooms.zip)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-$ROOT/build/rooms.zip}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$WORK/backend/rooms" "$WORK/static/js"
cp "$ROOT"/backend/rooms/*.mjs "$WORK/backend/rooms/"
cp "$ROOT"/static/js/*.js "$WORK/static/js/"
# (progress.js reads its words through i18n.js, which loads the dictionaries.)
cp -r "$ROOT"/static/js/locales "$WORK/static/js/"
printf '{ "type": "module" }\n' > "$WORK/package.json"
# The function's handler is index.handler (matches the CloudFormation placeholder).
printf "export { handler } from './backend/rooms/lambda.mjs';\n" > "$WORK/index.mjs"

mkdir -p "$(dirname "$OUT")"
OUT_ABS="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")"
rm -f "$OUT_ABS"
(cd "$WORK" && zip -qr9 "$OUT_ABS" .)
echo "Built $OUT_ABS ($(du -h "$OUT_ABS" | cut -f1))"
