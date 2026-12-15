# My Brown Noise: a personal Alexa skill

A small Alexa skill that plays brown noise on an endless loop until you say
"Alexa, stop" or a routine turns it off. It runs free as an **Alexa-hosted
skill in development mode**: you never publish it, and it works on every Echo
signed in to your Amazon account.

```
brown-noise-alexa/
├── audio/brown-noise.mp3          # 30-min, seamlessly looping brown noise (64 kbps mono)
├── scripts/make-brown-noise.sh    # regenerates the MP3 with ffmpeg (change length/tone)
├── lambda/                        # the skill's code (Node.js)
│   ├── index.js                   #   request handlers: play / loop / stop / resume
│   ├── audio.js                   #   works out the stream URL (S3 or AUDIO_URL)
│   └── package.json
└── skill-package/
    ├── skill.json                 # manifest (AudioPlayer interface on)
    └── interactionModels/custom/en-US.json
```

## How it works

1. Opening the skill sends an `AudioPlayer.Play` directive with `REPLACE_ALL`.
2. Near the end of the 30-minute track, Alexa sends `PlaybackNearlyFinished`.
   The skill then queues the same track again (`ENQUEUE`), so it loops all night.
3. The track's end is crossfaded into its start, so the loop point doesn't click.
4. "Alexa, stop", "Alexa, pause" or a routine's stop action ends playback.
   "Alexa, resume" picks up where it left off.

## Setup (about 15 minutes, one time)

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
2. Open the `Media/` folder and upload `audio/brown-noise.mp3`.
   The file must end up at `Media/brown-noise.mp3`.

### 5. Turn on testing and try it
1. **Test** tab → set "Skill testing is enabled in" to **Development**.
2. On your Echo, say: **"Alexa, open my brown noise."**
   (The web simulator can't play long audio, so test on a real device.)

### 6. Hook it into your "goodnight" routine
In the Alexa app: **More → Routines** → edit your goodnight routine (or **+** to make one):
- **When this happens:** Voice → `goodnight`
- **Add action:** **Skills → Your Skills → My Brown Noise**
  - If it's not listed, use **Customized** and type `open my brown noise` instead.
- Keep however you shut it off now (a timed routine with **Stop audio**, a sleep
  timer, and so on). Any of those will stop this skill.

Then cancel the paid skill. 🎉

## Customizing

- **Different sound / length:** edit `scripts/make-brown-noise.sh`. For example,
  change `lowpass=f=8000` to `lowpass=f=1000` for a deeper rumble, or
  `color=brown` to `color=pink` or `color=white`. Then run
  `./scripts/make-brown-noise.sh 30` (requires ffmpeg) and re-upload the file.
- **Host the audio elsewhere:** on the Code tab, set an environment variable
  `AUDIO_URL` to any public **HTTPS** MP3 link. S3 isn't used then.
- **Change what you say:** change `invocationName` in the interaction model
  (it must be 2+ words and can't include "Alexa").

## Free-tier note

Alexa-hosted skills include roughly 15 GB a month of free S3 data transfer.
At 64 kbps, 8 hours a night streams about 230 MB, or about 7 GB a month, which is
well under the limit. Avoid raising the bitrate a lot.
