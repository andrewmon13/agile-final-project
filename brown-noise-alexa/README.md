# My Brown Noise: a personal Alexa skill

A small Alexa skill that plays deep brown noise all night with **no gaps**,
until you say "Alexa, stop" or a routine turns it off. It comes in three tones
and remembers the one you last picked. It runs in your own AWS account for about
a cent a month, in **development mode**: you never publish it, and it works on
every Echo signed in to your Amazon account.

```
brown-noise-alexa/
├── audio/samples/                 # 1-minute previews of each tone
├── scripts/make-brown-noise.sh    # builds the 10-hour tracks with ffmpeg
├── scripts/package-lambda.sh      # builds dist/brown-noise-lambda.zip for AWS Lambda
├── aws/lambda-s3-policy.json      # permission that lets the skill save your tone
├── AWS-SETUP.md                   # step-by-step setup
├── lambda/                        # the skill's code (Node.js)
│   ├── index.js                   #   voice commands, playback, tone memory
│   ├── audio.js                   #   stream links (CloudFront/S3) + saved tone
│   └── package.json
└── skill-package/
    ├── skill.json                 # manifest (AudioPlayer interface on)
    └── interactionModels/custom/en-US.json
```

The three 10-hour tracks (`brown-noise-deep.mp3`, `brown-noise-extradeep.mp3`,
`brown-noise-standard.mp3`) are too big for git. Build them with the script, or
use the copies Claude sent you.

## Why there are no gaps

Alexa can't crossfade between two tracks, and a short gap can happen whenever
an Echo switches from one track to the next. So the skill never switches:

1. **Each tone is one continuous 10-hour track**, longer than a night.
   Your routine stops it long before it ends.
2. Inside the track, a 30-minute block of noise repeats. The block's last
   5 seconds are crossfaded into its first 5 seconds, and the whole 10 hours is
   encoded in **one pass**, so the repeats have no file boundaries, silence or
   clicks. (Measured: the jump between samples at each join is smaller than
   between ordinary neighboring samples.)
3. **One fixed volume** for the whole file, with no compressor or auto-leveling.
   Measured over the full length, the level varies by about 0.4 dB, which you
   can't hear.
4. Safety nets: if the stream hiccups (for example, Wi-Fi drops), the skill
   picks up where it left off. If you ever play past 10 hours, it queues the
   track again.

## The three tones

| Tone | Say | Sound |
|---|---|---|
| **Deep** (default) | "deep", "low", "rumble" | Brown noise rolled off above ~800 Hz. Steady low rumble covering the highway-traffic range (~50 Hz to 1 kHz). |
| **Extra deep** | "extra deep", "deepest", "lowest" | Rolled off above ~400 Hz. Like a distant waterfall. |
| **Standard** | "standard", "regular", "classic" | Classic, brighter brown noise (up to 8 kHz). |

- **"Alexa, open my brown noise"** plays the tone you last picked (deep at first).
- **"Alexa, ask my brown noise to play extra deep"** switches tone, and it's remembered.
- "Alexa, stop" / "pause" / "resume" work as usual.

## Setup

Alexa-hosted skills can no longer be created, so the skill runs in your own AWS
account (about $0.01 a month). Follow **[AWS-SETUP.md](AWS-SETUP.md)** step by step.

## Customizing

- **Rebuild a track** (requires ffmpeg):
  ```
  ./scripts/make-brown-noise.sh deep          # -> audio/brown-noise-deep.mp3 (10 h)
  ./scripts/make-brown-noise.sh extradeep 12  # 12 hours long
  ```
  Edit the `case` block in the script to change the filter frequencies.
- **Host the audio elsewhere:** set the Lambda environment variable
  `AUDIO_BASE_URL` to any permanent **HTTPS** folder containing the three files.
- **Update the code:** run `scripts/package-lambda.sh` and upload the new
  `dist/brown-noise-lambda.zip` in the Lambda console.

## Cost

About $0.01 a month: S3 storage of about 480 MB. Streaming through CloudFront
(about 3.5 to 5 GB a month) and Lambda stay within AWS free tiers.
