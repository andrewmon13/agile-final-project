#!/usr/bin/env bash
# Generates one long, gap-free, constant-level brown noise MP3 with ffmpeg.
#
# Usage: ./scripts/make-brown-noise.sh [tone] [hours] [output]
#   tone:   deep (default) | extradeep | standard
#   hours:  total length, default 10 (longer than a night, so the Echo never
#           has to switch tracks, which is where gaps come from)
#   output: default audio/brown-noise-<tone>.mp3
#
# Tones (all start from true brown noise, which already falls off 6 dB/octave):
#   standard   lowpass 8 kHz  - classic brown noise, a little "whooshy"
#   deep       lowpass 800 Hz - low, rumbly; covers the traffic band (~50 Hz-1 kHz)
#   extradeep  lowpass 400 Hz - very low "distant waterfall" rumble
#
# How the length is built with no seams:
#   1. Make a 30-minute block of noise whose end is crossfaded into its own start,
#      so the block repeats with no click or level dip.
#   2. Repeat that block in memory and encode the whole night as ONE MP3 in a
#      single pass, so there are no file or track boundaries inside it at all.
set -euo pipefail
TONE="${1:-deep}"
HOURS="${2:-10}"
OUT="${3:-audio/brown-noise-${TONE}.mp3}"
BLOCK_MIN=30                              # length of the repeating block
FADE=5                                    # seconds of crossfade inside the block
RAW_SECS=$(( BLOCK_MIN * 60 + FADE ))
TOTAL_SECS=$(awk -v h="$HOURS" 'BEGIN { printf "%d", h * 3600 }')

case "$TONE" in
  standard)  EQ="highpass=f=30,lowpass=f=8000";                  BITRATE=48k ;;
  deep)      EQ="highpass=f=30,lowpass=f=800,lowpass=f=800";     BITRATE=32k ;;  # 24 dB/oct
  extradeep) EQ="highpass=f=30,lowpass=f=400,lowpass=f=400";     BITRATE=32k ;;
  *) echo "Unknown tone: $TONE (use deep | extradeep | standard)" >&2; exit 1 ;;
esac
# Bitrate: deep tones have nothing above ~1 kHz, so 32 kbps is transparent for
# them and keeps a 10-hour file ~140 MB. Standard has more highs, so 48 kbps.

TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# 1a. Raw brown noise, shaped by the tone's EQ (32-bit float, so nothing clips yet).
ffmpeg -y -hide_banner -loglevel error \
  -f lavfi -i "anoisesrc=color=brown:amplitude=0.5:duration=${RAW_SECS}:sample_rate=44100:seed=42" \
  -af "$EQ" -c:a pcm_f32le "$TMP/raw.wav"

# 1b. Crossfade the tail into the first FADE seconds (equal-power, no dip) and
#     drop those seconds: the block's last sample flows into its first.
ffmpeg -y -hide_banner -loglevel error \
  -ss "$FADE" -i "$TMP/raw.wav" -t "$FADE" -i "$TMP/raw.wav" \
  -filter_complex "[0:a][1:a]acrossfade=d=${FADE}:c1=qsin:c2=qsin" \
  -c:a pcm_f32le "$TMP/block.wav"

# 1c. One fixed gain (no compressor / auto-leveling, so the level never drifts):
#     loudest peak -> -1 dBFS.
PEAK=$(ffmpeg -hide_banner -i "$TMP/block.wav" -af volumedetect -f null - 2>&1 \
        | sed -n 's/.*max_volume: \(-\?[0-9.]*\) dB.*/\1/p')
GAIN=$(awk -v p="$PEAK" 'BEGIN { printf "%.2f", -1 - p }')

# 2. Repeat the block in memory (aloop) and encode the whole length in one pass.
BLOCK_SAMPLES=$(( BLOCK_MIN * 60 * 44100 ))
ffmpeg -y -hide_banner -loglevel error -i "$TMP/block.wav" \
  -af "aloop=loop=-1:size=${BLOCK_SAMPLES},atrim=duration=${TOTAL_SECS},volume=${GAIN}dB" \
  -ar 44100 -ac 1 -c:a libmp3lame -b:a "$BITRATE" "$OUT"

echo "Wrote $OUT  tone=$TONE  ${HOURS}h  ${BITRATE}  gain=${GAIN}dB  ($(du -h "$OUT" | cut -f1))"
