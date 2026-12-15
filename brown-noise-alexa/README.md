# My Brown Noise: a personal Alexa skill

A small Alexa skill that plays deep brown noise all night with **no gaps**,
until you say "Alexa, stop" or a routine turns it off. It comes in three tones
and remembers the one you last picked. It runs free as an **Alexa-hosted skill
in development mode**: you never publish it, and it works on every Echo signed
in to your Amazon account.

```
brown-noise-alexa/
├── audio/samples/                 # 1-minute previews of each tone
├── scripts/make-brown-noise.sh    # builds the 10-hour tracks with ffmpeg
├── lambda/                        # the skill's code (Node.js)
│   ├── index.js                   #   voice commands, playback, tone memory
│   ├── audio.js                   #   stream links (S3) + saved tone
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
   picks up where it left off with a fresh link. If you ever play past 10 hours,
   it queues the track again.

## The three tones

| Tone | Say | Sound |
|---|---|---|
| **Deep** (default) | "deep", "low", "rumble" | Brown noise rolled off above ~800 Hz. Steady low rumble covering the highway-traffic range (~50 Hz to 1 kHz). |
| **Extra deep** | "extra deep", "deepest", "lowest" | Rolled off above ~400 Hz. Like a distant waterfall. |
| **Standard** | "standard", "regular", "classic" | Classic, brighter brown noise (up to 8 kHz). |

- **"Alexa, open my brown noise"** plays the tone you last picked (deep at first).
- **"Alexa, ask my brown noise to play extra deep"** switches tone, and it's remembered.
- "Alexa, stop" / "pause" / "resume" work as usual.

## Setup (about 20 minutes, one time)

### 1. Create the skill
1. Go to <https://developer.amazon.com/alexa/console/ask> and sign in with the
   **same Amazon account your Echo uses** (create a developer account if asked; it's free).
2. Click **Create Skill**:
   - Name: `My Brown Noise`, locale **English (US)**
   - Type: **Other → Custom**
   - Hosting: **Alexa-hosted (Node.js)**
   - Template: **Start from Scratch**

### 2. Interaction model
1. **Build** tab → **Interaction Model → JSON Editor**.
2. Paste in the contents of `skill-package/interactionModels/custom/en-US.json`.
3. Click **Save**, then **Build skill**.
4. **Build** tab → **Interfaces** → turn on **Audio Player** → **Save**, then build again.

### 3. Code
1. **Code** tab. Replace `index.js` and `package.json` with the files in `lambda/`.
2. Create a new file `lambda/audio.js` and paste in `lambda/audio.js`.
   (You can leave the template's `util.js` there or delete it.)
3. Click **Deploy**.

### 4. Upload the audio
1. Still on the **Code** tab, click **Media storage: S3 [...]** at the bottom-left.
   It opens your skill's S3 bucket.
2. Open the `Media/` folder and upload all three tracks, keeping their names:
   `brown-noise-deep.mp3`, `brown-noise-extradeep.mp3`, `brown-noise-standard.mp3`.
   (They're 140 to 215 MB each, so use Wi-Fi. A computer is easiest.)

### 5. Turn on testing and try it
1. **Test** tab → set "Skill testing is enabled in" to **Development**.
2. On your Echo, say: **"Alexa, open my brown noise."**
   (The web simulator can't play long audio, so test on a real device.)

### 6. Hook it into your "goodnight" routine
In the Alexa app: **More → Routines** → edit your goodnight routine (or **+** to make one):
- **When this happens:** Voice → `goodnight`
- **Add action:** **Skills → Your Skills → My Brown Noise**. This plays your saved tone.
  - If it's not listed, use **Customized** and type `open my brown noise`, or
    `ask my brown noise to play extra deep` to pin a specific tone.
- Keep however you shut it off now (a timed routine with **Stop audio**, a sleep
  timer, and so on). Any of those will stop this skill.

## Customizing

- **Rebuild a track** (requires ffmpeg):
  ```
  ./scripts/make-brown-noise.sh deep          # -> audio/brown-noise-deep.mp3 (10 h)
  ./scripts/make-brown-noise.sh extradeep 12  # 12 hours long
  ```
  Edit the `case` block in the script to change the filter frequencies.
- **Host the audio elsewhere:** on the Code tab, set an environment variable
  `AUDIO_BASE_URL` to a public **HTTPS** folder containing the three files.
  S3 isn't used for audio then.

## Free-tier note

Alexa-hosted skills include roughly 15 GB a month of free S3 data transfer.
The Echo streams only the part you play: at 32 kbps (deep tones), 8 hours a
night is about 115 MB, or about 3.5 GB a month. Standard (48 kbps) is about
5 GB a month. Storage for all three files is about 500 MB of the free 5 GB.
