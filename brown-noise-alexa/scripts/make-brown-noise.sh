#!/usr/bin/env bash
# Generates a seamlessly-looping, constant-level brown noise MP3 with ffmpeg.
#
# Usage: ./scripts/make-brown-noise.sh [tone] [minutes] [output]
#   tone:  deep (default) | extradeep | standard
#
# Tones (all start from true brown noise, which already falls off 6 dB/octave):
#   standard   lowpass 8 kHz  - classic brown noise, a little "whooshy"
#   deep       lowpass 800 Hz - low, rumbly; covers the traffic band (~50 Hz-1 kHz)
#   extradeep  lowpass 400 Hz - very low "distant waterfall" rumble
set -euo pipefail
TONE="${1:-deep}"
MINUTES="${2:-30}"
OUT="${3:-audio/brown-noise.mp3}"
FADE=5                                   # seconds of crossfade at the loop seam
TOTAL=$(( MINUTES * 60 + FADE ))

case "$TONE" in
  standard)  EQ="highpass=f=30,lowpass=f=8000" ;;
  deep)      EQ="highpass=f=30,lowpass=f=800,lowpass=f=800" ;;      # 24 dB/oct roll-off
  extradeep) EQ="highpass=f=30,lowpass=f=400,lowpass=f=400" ;;
  *) echo "Unknown tone: $TONE (use deep | extradeep | standard)" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# 1. Raw brown noise, shaped by the tone's EQ. 32-bit float so nothing clips yet.
ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "anoisesrc=color=brown:amplitude=0.5:duration=${TOTAL}:sample_rate=44100:seed=42" \
  -af "$EQ" -c:a pcm_f32le "$TMP/raw.wav"

# 2. Loop trick: crossfade the tail of the clip into its own first FADE seconds
#    (equal-power curve, so no volume dip) and drop those first seconds, so the
#    end flows straight back into the start.
ffmpeg -y -hide_banner -loglevel error \
  -ss "$FADE" -i "$TMP/raw.wav" -t "$FADE" -i "$TMP/raw.wav" \
  -filter_complex "[0:a][1:a]acrossfade=d=${FADE}:c1=qsin:c2=qsin" \
  -c:a pcm_f32le "$TMP/loop.wav"

# 3. One fixed gain for the whole file (no compressor/auto-leveling, so the
#    level never drifts): bring the loudest peak to -1 dBFS.
PEAK=$(ffmpeg -hide_banner -i "$TMP/loop.wav" -af volumedetect -f null - 2>&1 \
        | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB.*/\1/p')
GAIN=$(awk -v p="$PEAK" 'BEGIN { printf "%.2f", -1 - p }')

ffmpeg -y -hide_banner -loglevel error -i "$TMP/loop.wav" \
  -af "volume=${GAIN}dB" -ar 44100 -ac 1 -c:a libmp3lame -b:a 64k "$OUT"

echo "Wrote $OUT  tone=$TONE  ${MINUTES}min  gain=${GAIN}dB  ($(du -h "$OUT" | cut -f1))"
