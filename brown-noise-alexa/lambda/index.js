'use strict';
/**
 * Brown Noise — a tiny Alexa skill that plays brown noise on an endless loop
 * until you (or a routine) tell it to stop.
 */
const Alexa = require('ask-sdk-core');
const { getAudioUrl } = require('./audio');

const TITLE = 'Brown Noise';
const TOKEN_PREFIX = 'brown-noise-';

// ---------- helpers ----------

const newToken = () => `${TOKEN_PREFIX}${Date.now()}`;

const reqType = (input) => Alexa.getRequestType(input.requestEnvelope);
const isIntent = (input, ...names) =>
  reqType(input) === 'IntentRequest' && names.includes(Alexa.getIntentName(input.requestEnvelope));

async function play(input, { speech, offset = 0 } = {}) {
  const url = await getAudioUrl();
  const rb = input.responseBuilder;
  if (speech) rb.speak(speech);
  return rb
    .addAudioPlayerPlayDirective('REPLACE_ALL', url, newToken(), offset, null, {
      title: TITLE,
      subtitle: 'Sleep sounds',
    })
    .withShouldEndSession(true)
    .getResponse();
}

function stop(input, speech) {
  const rb = input.responseBuilder.addAudioPlayerStopDirective();
  if (speech) rb.speak(speech);
  return rb.withShouldEndSession(true).getResponse();
}

// ---------- voice handlers ----------

const LaunchOrPlayHandler = {
  canHandle: (input) =>
    reqType(input) === 'LaunchRequest' || isIntent(input, 'PlayNoiseIntent', 'AMAZON.StartOverIntent'),
  handle: (input) => play(input),
};

const ResumeHandler = {
  canHandle: (input) => isIntent(input, 'AMAZON.ResumeIntent'),
  handle: (input) => {
    const ap = input.requestEnvelope.context.AudioPlayer || {};
    return play(input, { offset: ap.offsetInMilliseconds || 0 });
  },
};

const StopHandler = {
  canHandle: (input) =>
    isIntent(input, 'AMAZON.PauseIntent', 'AMAZON.StopIntent', 'AMAZON.CancelIntent'),
  handle: (input) => stop(input),
};

const HelpHandler = {
  canHandle: (input) => isIntent(input, 'AMAZON.HelpIntent'),
  handle: (input) =>
    input.responseBuilder
      .speak('I play brown noise until you say "Alexa, stop". Want me to start it now?')
      .reprompt('Say "play brown noise" to start, or "stop" to exit.')
      .getResponse(),
};

// Required by AudioPlayer skills; none of these make sense for a single endless track.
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
      .speak('Brown noise already loops forever.')
      .withShouldEndSession(true)
      .getResponse(),
};

const FallbackHandler = {
  canHandle: (input) => isIntent(input, 'AMAZON.FallbackIntent', 'AMAZON.NavigateHomeIntent'),
  handle: (input) =>
    input.responseBuilder
      .speak('Sorry, I can only play brown noise. Say "play brown noise" or "stop".')
      .reprompt('Say "play brown noise" or "stop".')
      .getResponse(),
};

// ---------- AudioPlayer & hardware buttons ----------

const AudioPlayerEventHandler = {
  canHandle: (input) => reqType(input).startsWith('AudioPlayer.'),
  async handle(input) {
    const type = reqType(input);
    const rb = input.responseBuilder;

    if (type === 'AudioPlayer.PlaybackNearlyFinished') {
      // Queue the same track again -> endless loop.
      const current = input.requestEnvelope.request.token;
      const url = await getAudioUrl();
      rb.addAudioPlayerPlayDirective('ENQUEUE', url, newToken(), 0, current, {
        title: TITLE,
        subtitle: 'Sleep sounds',
      });
    } else if (type === 'AudioPlayer.PlaybackFailed') {
      console.error('Playback failed', JSON.stringify(input.requestEnvelope.request.error));
    }
    // PlaybackStarted / Stopped / Finished need no response content.
    return rb.getResponse();
  },
};

const PlaybackControllerHandler = {
  canHandle: (input) => reqType(input).startsWith('PlaybackController.'),
  handle(input) {
    switch (reqType(input)) {
      case 'PlaybackController.PlayCommandIssued': {
        const ap = input.requestEnvelope.context.AudioPlayer || {};
        return play(input, { offset: ap.offsetInMilliseconds || 0 });
      }
      case 'PlaybackController.PauseCommandIssued':
        return input.responseBuilder.addAudioPlayerStopDirective().getResponse();
      default: // Next / Previous: nothing to do
        return input.responseBuilder.getResponse();
    }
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

exports.handler = Alexa.SkillBuilders.custom()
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
  .withCustomUserAgent('brown-noise-alexa/v1')
  .lambda();
