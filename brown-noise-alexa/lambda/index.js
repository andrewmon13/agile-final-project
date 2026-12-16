'use strict';
/**
 * My Brown Noise: plays brown noise all night with no gaps, until you or a
 * routine stop it.
 *
 * Gap-free design: each tone is ONE 10-hour MP3 (built from a crossfaded
 * 30-minute block, so the repeats inside it are seamless). The Echo never has
 * to switch tracks during a night, which is where gaps would come from. Only if
 * a session runs past 10 hours does the skill queue the track again.
 *
 * Three tones: deep (default), extra deep, standard. The last tone you ask for
 * is remembered, so "Alexa, open my brown noise" (and your routine) plays it.
 */
const Alexa = require('ask-sdk-core');
const { TONES, getAudioUrl, getSavedTone, saveTone } = require('./audio');

const TITLE = 'Brown Noise';
const MAX_RETRIES = 5;

// ---------- helpers ----------

// Token carries the tone and a retry count: "bn|<tone>|<retries>|<timestamp>"
const makeToken = (tone, retries = 0) => `bn|${tone}|${retries}|${Date.now()}`;
function parseToken(token) {
  const [prefix, tone, retries] = String(token || '').split('|');
  if (prefix !== 'bn' || !TONES[tone]) return null;
  return { tone, retries: Number(retries) || 0 };
}

const reqType = (input) => Alexa.getRequestType(input.requestEnvelope);
const isIntent = (input, ...names) =>
  reqType(input) === 'IntentRequest' && names.includes(Alexa.getIntentName(input.requestEnvelope));
const userId = (input) => Alexa.getUserId(input.requestEnvelope);
const audioContext = (input) => input.requestEnvelope.context.AudioPlayer || {};

function metadata(tone) {
  return { title: TITLE, subtitle: TONES[tone] };
}

async function playDirective(rb, tone, { behavior = 'REPLACE_ALL', offset = 0, retries = 0, previous = null } = {}) {
  const url = await getAudioUrl(tone);
  rb.addAudioPlayerPlayDirective(behavior, url, makeToken(tone, retries), offset, previous, metadata(tone));
  return rb;
}

// What you can say for each tone (mirrors the synonyms in the voice model).
const TONE_WORDS = {
  deep: ['deep', 'low', 'deeper', 'rumble', 'rumbly', 'default'],
  extradeep: ['extra deep', 'extra low', 'very deep', 'deepest', 'lowest', 'super deep', 'extra rumbly'],
  standard: ['standard', 'regular', 'normal', 'classic', 'original', 'bright', 'brighter', 'plain'],
};

/**
 * Tone from the spoken slot, e.g. "play extra deep". Returns a tone id or null.
 * Alexa sometimes fills the slot with a loose guess even when you only said
 * "play brown noise", so a tone only counts if the words you actually said
 * match one of that tone's names.
 */
function spokenTone(input) {
  const slot = Alexa.getSlot(input.requestEnvelope, 'tone');
  console.log('tone slot:', JSON.stringify(slot && { value: slot.value, resolutions: slot.resolutions }));
  const res = slot && slot.resolutions && slot.resolutions.resolutionsPerAuthority;
  const match = res && res.find((r) => r.status && r.status.code === 'ER_SUCCESS_MATCH');
  const id = match && match.values[0].value.id;
  if (!TONES[id]) return null;
  const said = String(slot.value || '').toLowerCase().replace(/\b(the|one|noise|brown)\b/g, '').replace(/\s+/g, ' ').trim();
  return TONE_WORDS[id].includes(said) ? id : null;
}

// ---------- voice handlers ----------

const LaunchOrPlayHandler = {
  canHandle: (input) =>
    reqType(input) === 'LaunchRequest' || isIntent(input, 'PlayNoiseIntent', 'AMAZON.StartOverIntent'),
  async handle(input) {
    const requested = isIntent(input, 'PlayNoiseIntent') ? spokenTone(input) : null;
    let tone;
    if (requested) {
      tone = requested;
      await saveTone(userId(input), tone); // remember it for next time / routines
    } else {
      tone = await getSavedTone(userId(input));
    }
    const rb = input.responseBuilder;
    if (requested) rb.speak(`Playing ${TONES[tone]}.`);
    await playDirective(rb, tone);
    return rb.withShouldEndSession(true).getResponse();
  },
};

const ResumeHandler = {
  canHandle: (input) => isIntent(input, 'AMAZON.ResumeIntent'),
  async handle(input) {
    const ap = audioContext(input);
    const parsed = parseToken(ap.token);
    const tone = parsed ? parsed.tone : await getSavedTone(userId(input));
    await playDirective(input.responseBuilder, tone, { offset: ap.offsetInMilliseconds || 0 });
    return input.responseBuilder.withShouldEndSession(true).getResponse();
  },
};

const StopHandler = {
  canHandle: (input) =>
    isIntent(input, 'AMAZON.PauseIntent', 'AMAZON.StopIntent', 'AMAZON.CancelIntent'),
  handle: (input) =>
    input.responseBuilder.addAudioPlayerStopDirective().withShouldEndSession(true).getResponse(),
};

const HelpHandler = {
  canHandle: (input) => isIntent(input, 'AMAZON.HelpIntent'),
  handle: (input) =>
    input.responseBuilder
      .speak(
        'I play brown noise until you say "Alexa, stop". There are three tones: deep, extra deep, and standard. ' +
          'I remember the last one you picked. Which would you like?'
      )
      .reprompt('Say deep, extra deep, or standard.')
      .getResponse(),
};

// Required by AudioPlayer skills; none make sense for one endless sound.
const UnsupportedAudioIntentHandler = {
  canHandle: (input) =>
    isIntent(
      input,
      'AMAZON.NextIntent',
      'AMAZON.PreviousIntent',
      'AMAZON.LoopOnIntent',
      'AMAZON.LoopOffIntent',
      'AMAZON.ShuffleOnIntent',
      'AMAZON.ShuffleOffIntent',
      'AMAZON.RepeatIntent'
    ),
  handle: (input) =>
    input.responseBuilder
      .speak('Brown noise already plays all night. To change the sound, say: ask my brown noise to play extra deep.')
      .withShouldEndSession(true)
      .getResponse(),
};

const FallbackHandler = {
  canHandle: (input) => isIntent(input, 'AMAZON.FallbackIntent', 'AMAZON.NavigateHomeIntent'),
  handle: (input) =>
    input.responseBuilder
      .speak('Sorry, I can only play brown noise. Say deep, extra deep, or standard. Or say stop.')
      .reprompt('Say deep, extra deep, or standard.')
      .getResponse(),
};

// ---------- AudioPlayer events & hardware buttons ----------

const AudioPlayerEventHandler = {
  canHandle: (input) => reqType(input).startsWith('AudioPlayer.'),
  async handle(input) {
    const req = input.requestEnvelope.request;
    const rb = input.responseBuilder;
    const parsed = parseToken(req.token);

    switch (req.type) {
      case 'AudioPlayer.PlaybackNearlyFinished':
        // Only reached after ~10 hours: queue the same tone again.
        if (parsed) await playDirective(rb, parsed.tone, { behavior: 'ENQUEUE', previous: req.token });
        break;

      case 'AudioPlayer.PlaybackFailed': {
        // E.g. a network hiccup or an expired link: carry on from the same spot
        // with a fresh link (a few retries per night at most).
        console.error('Playback failed', JSON.stringify(req.error));
        const failed = parseToken(req.currentPlaybackState && req.currentPlaybackState.token) || parsed;
        if (failed && failed.retries < MAX_RETRIES) {
          const offset = (req.currentPlaybackState && req.currentPlaybackState.offsetInMilliseconds) || 0;
          await playDirective(rb, failed.tone, { offset, retries: failed.retries + 1 });
        }
        break;
      }
      default: // PlaybackStarted / Stopped / Finished: nothing to do
    }
    return rb.getResponse();
  },
};

const PlaybackControllerHandler = {
  canHandle: (input) => reqType(input).startsWith('PlaybackController.'),
  async handle(input) {
    const rb = input.responseBuilder;
    switch (reqType(input)) {
      case 'PlaybackController.PlayCommandIssued': {
        const ap = audioContext(input);
        const parsed = parseToken(ap.token);
        const tone = parsed ? parsed.tone : await getSavedTone(userId(input));
        await playDirective(rb, tone, { offset: ap.offsetInMilliseconds || 0 });
        break;
      }
      case 'PlaybackController.PauseCommandIssued':
        rb.addAudioPlayerStopDirective();
        break;
      default: // Next / Previous: nothing to do
    }
    return rb.getResponse();
  },
};

// ---------- housekeeping ----------

const SessionEndedHandler = {
  canHandle: (input) => reqType(input) === 'SessionEndedRequest',
  handle: (input) => input.responseBuilder.getResponse(),
};

const SystemExceptionHandler = {
  canHandle: (input) => reqType(input) === 'System.ExceptionEncountered',
  handle(input) {
    console.error('System exception', JSON.stringify(input.requestEnvelope.request));
    return input.responseBuilder.getResponse();
  },
};

const ErrorHandler = {
  canHandle: () => true,
  handle(input, error) {
    console.error('Error:', error && error.stack);
    const t = reqType(input);
    // AudioPlayer / PlaybackController requests must not include speech.
    if (t.startsWith('AudioPlayer.') || t.startsWith('PlaybackController.')) {
      return input.responseBuilder.getResponse();
    }
    return input.responseBuilder
      .speak("Sorry, I couldn't start the brown noise. Please try again.")
      .getResponse();
  },
};

const builder = Alexa.SkillBuilders.custom()
  .addRequestHandlers(
    LaunchOrPlayHandler,
    ResumeHandler,
    StopHandler,
    HelpHandler,
    UnsupportedAudioIntentHandler,
    FallbackHandler,
    AudioPlayerEventHandler,
    PlaybackControllerHandler,
    SessionEndedHandler,
    SystemExceptionHandler
  )
  .addErrorHandlers(ErrorHandler)
  .withCustomUserAgent('brown-noise-alexa/v3');
// Only answer requests for YOUR skill (Alexa console -> Endpoint -> Your Skill ID).
if (process.env.SKILL_ID) builder.withSkillId(process.env.SKILL_ID);
const skill = builder.create();


// ---------- entry point ----------
//
// Works two ways:
//  1. Alexa Skills Kit trigger (Lambda in us-east-1, us-west-2, eu-west-1 or
//     ap-northeast-1): the event IS the Alexa request.
//  2. Lambda Function URL (any region, e.g. us-east-2 on the AWS free plan):
//     the event is an HTTPS request. Because a Function URL is public, every
//     request must prove it came from Alexa: Amazon's signature and a fresh
//     timestamp are checked before anything runs.
const { SkillRequestSignatureVerifier, TimestampVerifier } = require('ask-sdk-express-adapter');
const signatureVerifier = new SkillRequestSignatureVerifier();
const timestampVerifier = new TimestampVerifier();

const isHttpEvent = (event) => Boolean(event && event.requestContext && event.requestContext.http);

exports.handler = async (event, context) => {
  if (!isHttpEvent(event)) {
    return skill.invoke(event, context); // case 1: direct Alexa trigger
  }

  // case 2: Function URL
  if (event.requestContext.http.method !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }
  const body = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : event.body || '';
  try {
    await signatureVerifier.verify(body, event.headers || {});
    await timestampVerifier.verify(body);
  } catch (e) {
    console.error('Rejected request that is not from Alexa:', e && e.message);
    return { statusCode: 400, body: 'Bad request' };
  }
  try {
    const response = await skill.invoke(JSON.parse(body), context);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json;charset=UTF-8' },
      body: JSON.stringify(response),
    };
  } catch (e) {
    console.error('Skill error:', e && e.stack);
    return { statusCode: 500, body: 'Error' };
  }
};
