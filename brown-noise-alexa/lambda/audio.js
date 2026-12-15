'use strict';
/**
 * Audio sources and the user's saved tone.
 *
 * Audio (pick one):
 *   - AUDIO_BASE_URL (recommended): a permanent HTTPS folder holding the three
 *     files, e.g. a CloudFront distribution in front of your S3 bucket:
 *     https://d1234abcd.cloudfront.net/Media
 *   - Otherwise the files are read from BUCKET_NAME at Media/brown-noise-<tone>.mp3
 *     using a signed link made each time playback starts.
 *
 * Saved tone: a tiny JSON file in BUCKET_NAME under Prefs/. If BUCKET_NAME isn't
 *   set, the skill still works and always plays the deep tone unless asked.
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

// BUCKET_NAME for your own AWS account; S3_PERSISTENCE_BUCKET is the old Alexa-hosted name.
const bucket = () => process.env.BUCKET_NAME || process.env.S3_PERSISTENCE_BUCKET;
let s3;
// The bucket may be in a different region than the Lambda (e.g. bucket in
// us-east-2, Lambda in us-east-1): BUCKET_REGION, or follow S3's redirect.
const client = () =>
  (s3 =
    s3 ||
    new S3Client({
      region: process.env.BUCKET_REGION || process.env.S3_PERSISTENCE_REGION || process.env.AWS_REGION,
      followRegionRedirects: true,
    }));

const fileName = (tone) => `brown-noise-${tone}.mp3`;

async function getAudioUrl(tone) {
  if (process.env.AUDIO_BASE_URL) {
    return `${process.env.AUDIO_BASE_URL.replace(/\/$/, '')}/${fileName(tone)}`;
  }
  if (!bucket()) {
    throw new Error('No audio source: set the AUDIO_BASE_URL or BUCKET_NAME environment variable.');
  }
  return getSignedUrl(client(), new GetObjectCommand({ Bucket: bucket(), Key: `Media/${fileName(tone)}` }), {
    expiresIn: 7 * 24 * 60 * 60, // max allowed; Lambda's temporary credentials may cap it lower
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
