/**
 * Responsibility: Speech-to-text provider interface and the loopback HTTP adapter that forwards
 * audio bytes to the local faster-whisper service and normalizes its reply.
 * Raw audio and transcript text are never logged here.
 */
import { AgentError } from '../result.js';

const SERVICE_CODE_MAP = {
  empty_audio: 'EMPTY_AUDIO',
  audio_too_short: 'EMPTY_AUDIO',
  audio_too_long: 'FILE_TOO_LARGE',
  audio_too_large: 'FILE_TOO_LARGE',
  unsupported_format: 'UNSUPPORTED_AUDIO',
};

/**
 * @typedef {{ name: string, transcribe(audio: Buffer, options: { language?: string }): Promise<object> }} SttProvider
 */

export class HttpSttProvider {
  constructor({ baseUrl, timeoutMs = 60000, fetchImpl = globalThis.fetch }) {
    this.name = 'faster-whisper';
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
  }

  async transcribe(audio, { language } = {}) {
    const url = language ? `${this.baseUrl}/transcribe?language=${encodeURIComponent(language)}` : `${this.baseUrl}/transcribe`;
    let response;
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'audio/wav' },
        body: audio,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      throw new AgentError(
        'TRANSCRIPTION_UNAVAILABLE',
        timedOut
          ? 'Speech recognition took too long. Try a shorter recording.'
          : 'The local speech-to-text service is not reachable. Start it and try again.',
        { status: 503 },
      );
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload) {
      const serviceCode = payload?.error?.code;
      throw new AgentError(
        SERVICE_CODE_MAP[serviceCode] ?? 'TRANSCRIPTION_FAILED',
        payload?.error?.message ?? 'Transcription failed.',
        { status: response.status >= 400 && response.status < 500 ? response.status : 500 },
      );
    }

    return normalizeTranscription(payload);
  }

  /** Probes the service health endpoint; never throws, so the API health route stays responsive. */
  async health() {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(Math.min(this.timeoutMs, 5000)),
      });
      if (!response.ok) return { reachable: false, model: null };
      const payload = await response.json();
      return { reachable: true, model: payload.model ?? null, loaded: payload.loaded ?? null };
    } catch {
      return { reachable: false, model: null };
    }
  }
}

/** Converts the service reply into the documented dictation response shape. */
export function normalizeTranscription(payload) {
  const text = typeof payload.transcript === 'string' ? payload.transcript.trim() : '';
  const result = {
    status: payload.status === 'ok' && text ? 'ok' : 'no_speech',
    text,
    language: typeof payload.language === 'string' ? payload.language : null,
    duration_seconds: Number.isFinite(payload.durationSec) ? payload.durationSec : null,
  };
  if (Array.isArray(payload.segments) && payload.segments.length > 0) {
    result.segments = payload.segments
      .filter((s) => typeof s?.text === 'string' && Number.isFinite(s.start) && Number.isFinite(s.end))
      .map((s) => ({ start: s.start, end: s.end, text: s.text }));
  }
  return result;
}
