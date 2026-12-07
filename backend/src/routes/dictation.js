/**
 * Responsibility: Dictation endpoints: accept a raw audio upload, validate it, delegate to the
 * configured speech-to-text provider and return a stable transcript response.
 * The transcript is untrusted text; this route never turns it into an action.
 */
import { AgentError } from '../result.js';
import { validateAudioUpload } from '../dictation/audioFormat.js';

const AUDIO_CONTENT_TYPE = /^(audio\/[\w.+-]+|application\/octet-stream)$/i;

export function registerDictationRoutes(app) {
  const { config, log } = app.services;

  app.addContentTypeParser(AUDIO_CONTENT_TYPE, { parseAs: 'buffer', bodyLimit: config.dictation.maxBytes }, (_req, body, done) =>
    done(null, body),
  );

  app.get('/api/dictation/health', async () => {
    const { dictation } = app.services;
    const base = { maxBytes: config.dictation.maxBytes, supportedFormats: config.dictation.supportedFormats };
    if (!dictation.stt) return { status: 'unconfigured', ...base };
    const health = await dictation.stt.health();
    return { status: health.reachable ? 'ok' : 'unavailable', ...base, service: health };
  });

  app.post('/api/dictation/transcribe', async (request, reply) => {
    const { dictation } = app.services;
    if (!dictation.stt) {
      return reply
        .status(503)
        .send({ error: { code: 'TRANSCRIPTION_UNAVAILABLE', message: 'No speech-to-text provider is configured.' } });
    }

    const language = typeof request.query?.language === 'string' ? request.query.language : undefined;
    let transcript;
    try {
      validateAudioUpload(request.body, {
        maxBytes: config.dictation.maxBytes,
        supportedFormats: config.dictation.supportedFormats,
      });
      transcript = await dictation.stt.transcribe(request.body, { language });
    } catch (err) {
      if (!(err instanceof AgentError)) throw err;
      await log.append({
        executionId: `dictation_${Date.now()}`,
        kind: 'dictation',
        status: 'failed',
        finishedAt: new Date().toISOString(),
        resultSummary: `Dictation failed: ${err.code}`,
      });
      return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
    }

    const bytes = request.body.length;
    await log.append({
      executionId: `dictation_${Date.now()}`,
      kind: 'dictation',
      status: transcript.status,
      finishedAt: new Date().toISOString(),
      // Metadata only: never the audio or the transcript text.
      resultSummary: `Dictation ${transcript.status} (${bytes} bytes, ${transcript.duration_seconds ?? '?'}s)`,
    });
    return transcript;
  });
}
