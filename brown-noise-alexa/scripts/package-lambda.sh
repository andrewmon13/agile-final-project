#!/usr/bin/env bash
# Builds dist/brown-noise-lambda.zip, ready to upload in the AWS Lambda console
# (Code -> Upload from -> .zip file). Runtime: Node.js 22.x, handler: index.handler.
set -euo pipefail
cd "$(dirname "$0")/.."
BUILD="$(mktemp -d)"; trap 'rm -rf "$BUILD"' EXIT
cp lambda/index.js lambda/audio.js lambda/package.json "$BUILD/"
(cd "$BUILD" && npm install --omit=dev --no-audit --no-fund --silent)
mkdir -p dist
rm -f dist/brown-noise-lambda.zip
(cd "$BUILD" && zip -qr -X "$OLDPWD/dist/brown-noise-lambda.zip" .)
echo "Wrote dist/brown-noise-lambda.zip ($(du -h dist/brown-noise-lambda.zip | cut -f1))"
