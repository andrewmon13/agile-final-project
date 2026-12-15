'use strict';
/**
 * Audio sources and the user's saved tone.
 *
 * Audio: the three MP3s live in the skill's own S3 bucket (Alexa-hosted skills
 *   get one for free) at Media/brown-noise-<tone>.mp3. A fresh signed URL is
 *   made every time playback starts. Alternatively, set AUDIO_BASE_URL to a
 *   public HTTPS folder holding the same three file names.
 *
 * Saved tone: stored as a tiny JSON file in the same bucket under Prefs/.
 */
const crypto = require('crypto');
const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const TONES = {
  deep: 'deep brown noise',
  extradeep: 'extra deep brown noise',
  standard: 'standard brown noise',
};
const DEFAULT_TONE = 'deep';

const bucket = () => process.env.S3_PERSISTENCE_BUCKET; // set automatically by Alexa-hosted skills
let s3;
const client = () =>
  (s3 = s3 || new S3Client({ region: process.env.S3_PERSISTENCE_REGION || process.env.AWS_REGION }));

const fileName = (tone) => `brown-noise-${tone}.mp3`;

async function getAudioUrl(tone) {
  if (process.env.AUDIO_BASE_URL) {
    return `${process.env.AUDIO_BASE_URL.replace(/\/$/, '')}/${fileName(tone)}`;
  }
  if (!bucket()) {
    throw new Error('No audio source: set AUDIO_BASE_URL or use an Alexa-hosted skill.');
  }
  return getSignedUrl(client(), new GetObjectCommand({ Bucket: bucket(), Key: `Media/${fileName(tone)}` }), {
    expiresIn: 7 * 24 * 60 * 60, // max allowed; the hosting credentials may cap it lower
  });
}

const prefsKey = (userId) =>
  `Prefs/${crypto.createHash('sha256').update(userId || 'anon').digest('hex')}.json`;

async function getSavedTone(userId) {
  if (!bucket()) return DEFAULT_TONE;
  try {
    const res = await client().send(new GetObjectCommand({ Bucket: bucket(), Key: prefsKey(userId) }));
    const { tone } = JSON.parse(await res.Body.transformToString());
    return TONES[tone] ? tone : DEFAULT_TONE;
  } catch (e) {
    return DEFAULT_TONE; // nothing saved yet
  }
}

async function saveTone(userId, tone) {
  if (!bucket()) return;
  try {
    await client().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: prefsKey(userId),
        Body: JSON.stringify({ tone }),
        ContentType: 'application/json',
      })
    );
  } catch (e) {
    console.error('Could not save tone', e); // never block playback on this
  }
}

module.exports = { TONES, DEFAULT_TONE, getAudioUrl, getSavedTone, saveTone };
