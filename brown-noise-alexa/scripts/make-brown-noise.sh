#!/usr/bin/env bash
# Generates a seamlessly-looping brown noise MP3 with ffmpeg.
# Usage: ./scripts/make-brown-noise.sh [minutes] [output]
set -euo pipefail
MINUTES="${1:-30}"
OUT="${2:-audio/brown-noise.mp3}"
FADE=5                                   # seconds of crossfade at the loop seam
TOTAL=$(( MINUTES * 60 + FADE ))

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# 1. Raw brown noise, rumble below 20 Hz removed, gentle top-end roll-off.
ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "anoisesrc=color=brown:amplitude=0.6:duration=${TOTAL}:sample_rate=44100:seed=42" \
  -af "highpass=f=20,lowpass=f=8000" "$TMP/raw.wav"

# 2. Loop trick: crossfade the tail of the clip into its own first FADE seconds,
#    and drop those first seconds, so the end flows straight back into the start.
ffmpeg -y -hide_banner -loglevel error \
  -ss "$FADE" -i "$TMP/raw.wav" -t "$FADE" -i "$TMP/raw.wav" \
  -filter_complex "[0:a][1:a]acrossfade=d=${FADE}:c1=qsin:c2=qsin,loudnorm=I=-20:TP=-2:LRA=7[out]" \
  -map "[out]" -ar 44100 -ac 1 -c:a libmp3lame -b:a 64k "$OUT"

echo "Wrote $OUT ($(du -h "$OUT" | cut -f1))"
