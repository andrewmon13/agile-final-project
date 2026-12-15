'use strict';
/**
 * Works out the HTTPS URL Alexa should stream.
 *
 * Option A (default for Alexa-hosted skills): the MP3 lives in the skill's own
 *   S3 bucket under Media/brown-noise.mp3. A fresh signed URL is made every time
 *   the track is queued, so it never expires mid-night.
 * Option B: set the AUDIO_URL environment variable to any public HTTPS MP3/AAC/HLS.
 */
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const S3_KEY = process.env.AUDIO_S3_KEY || 'Media/brown-noise.mp3';
let s3;

async function getAudioUrl() {
  if (process.env.AUDIO_URL) return process.env.AUDIO_URL;

  const bucket = process.env.S3_PERSISTENCE_BUCKET; // set automatically by Alexa-hosted skills
  if (!bucket) {
    throw new Error('No audio source: set AUDIO_URL or use an Alexa-hosted skill with an S3 bucket.');
  }
  s3 = s3 || new S3Client({ region: process.env.S3_PERSISTENCE_REGION || process.env.AWS_REGION });
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: S3_KEY }), {
    expiresIn: 6 * 60 * 60,
  });
}

module.exports = { getAudioUrl };
