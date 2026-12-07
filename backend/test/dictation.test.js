/**
 * Responsibility: Dictation API tests through Fastify inject with a stubbed STT provider:
 * upload validation, error codes, transcript contract and health reporting.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeContext, cleanup } from './helpers.js';
import { HttpSttProvider } from '../src/dictation/sttProvider.js';
import { detectAudioFormat } from '../src/dictation/audioFormat.js';

function wavBytes(extra = 64) {
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(36 + extra, 4);
  header.write('WAVE', 8, 'latin1');
  return Buffer.concat([header, Buffer.alloc(extra)]);
}

function stubProvider(result) {
  return {
    stt: {
      name: 'stub',
      calls: [],
      health: async () => ({ reachable: true, model: 'base', loaded: false }),
      async transcribe(audio, options) {
        this.calls.push({ bytes: audio.length, options });
        return result;
      },
    },
  };
}

const transcript = {
  status: 'ok',
  text: 'Remind me to call Rahul tomorrow.',
  language: 'en',
  duration_seconds: 3.8,
  segments: [{ start: 0, end: 3.8, text: 'Remind me to call Rahul tomorrow.' }],
};

function post(ctx, payload, contentType = 'audio/wav', query = '') {
  return ctx.app.inject({
    method: 'POST',
    url: `/api/dictation/transcribe${query}`,
    headers: contentType ? { 'content-type': contentType } : {},
    payload,
  });
}

test('valid WAV returns the documented transcript contract', async () => {
  const dictation = stubProvider(transcript);
  const ctx = await makeContext({ dictation });
  const res = await post(ctx, wavBytes());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), transcript);
  assert.equal(dictation.stt.calls.length, 1);
  await cleanup(ctx);
});

test('missing upload returns MISSING_AUDIO', async () => {
  const ctx = await makeContext({ dictation: stubProvider(transcript) });
  const res = await ctx.app.inject({ method: 'POST', url: '/api/dictation/transcribe' });
  assert.equal(res.json().error.code, 'MISSING_AUDIO');
  await cleanup(ctx);
});

test('empty upload returns EMPTY_AUDIO', async () => {
  const ctx = await makeContext({ dictation: stubProvider(transcript) });
  const res = await post(ctx, Buffer.alloc(0));
  assert.equal(res.json().error.code, 'EMPTY_AUDIO');
  await cleanup(ctx);
});

test('non-audio bytes return UNSUPPORTED_AUDIO and never reach the provider', async () => {
  const dictation = stubProvider(transcript);
  const ctx = await makeContext({ dictation });
  const res = await post(ctx, Buffer.from('this is not audio at all'));
  assert.equal(res.statusCode, 415);
  assert.equal(res.json().error.code, 'UNSUPPORTED_AUDIO');
  assert.equal(dictation.stt.calls.length, 0);
  await cleanup(ctx);
});

test('oversized upload is rejected with FILE_TOO_LARGE', async () => {
  const ctx = await makeContext({ dictation: stubProvider(transcript) });
  const res = await post(ctx, Buffer.concat([wavBytes(0), Buffer.alloc(30 * 1024)]));
  assert.equal(res.statusCode, 413);
  await cleanup(ctx);
});

test('provider failure returns a safe TRANSCRIPTION_FAILED', async () => {
  const dictation = {
    stt: {
      name: 'stub',
      health: async () => ({ reachable: false }),
      async transcribe() {
        const { AgentError } = await import('../src/result.js');
        throw new AgentError('TRANSCRIPTION_FAILED', 'Transcription failed.', { status: 500 });
      },
    },
  };
  const ctx = await makeContext({ dictation });
  const res = await post(ctx, wavBytes());
  assert.equal(res.statusCode, 500);
  assert.equal(res.json().error.code, 'TRANSCRIPTION_FAILED');
  await cleanup(ctx);
});

test('health reports provider availability and limits', async () => {
  const ctx = await makeContext({ dictation: stubProvider(transcript) });
  const res = await ctx.app.inject({ method: 'GET', url: '/api/dictation/health' });
  assert.equal(res.json().status, 'ok');
  assert.equal(res.json().maxBytes, 20 * 1024);
  await cleanup(ctx);
});

test('HttpSttProvider maps an unreachable service to TRANSCRIPTION_UNAVAILABLE', async () => {
  const provider = new HttpSttProvider({
    baseUrl: 'http://127.0.0.1:1',
    timeoutMs: 200,
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  await assert.rejects(provider.transcribe(wavBytes()), (err) => err.code === 'TRANSCRIPTION_UNAVAILABLE');
  assert.deepEqual(await provider.health(), { reachable: false, model: null });
});

test('HttpSttProvider forwards language hint and normalizes a service reply', async () => {
  let seen;
  const provider = new HttpSttProvider({
    baseUrl: 'http://stt.local/',
    fetchImpl: async (url, init) => {
      seen = { url, init };
      return {
        ok: true,
        json: async () => ({ status: 'ok', transcript: 'hello', language: 'en', durationSec: 1.5, segments: [] }),
      };
    },
  });
  const result = await provider.transcribe(wavBytes(), { language: 'en' });
  assert.equal(seen.url, 'http://stt.local/transcribe?language=en');
  assert.equal(seen.init.method, 'POST');
  assert.deepEqual(result, { status: 'ok', text: 'hello', language: 'en', duration_seconds: 1.5 });
});

test('HttpSttProvider relays service error codes', async () => {
  const provider = new HttpSttProvider({
    baseUrl: 'http://stt.local',
    fetchImpl: async () => ({
      ok: false,
      status: 415,
      json: async () => ({ status: 'error', error: { code: 'unsupported_format', message: 'bad wav' } }),
    }),
  });
  await assert.rejects(provider.transcribe(wavBytes()), (err) => {
    assert.equal(err.code, 'UNSUPPORTED_AUDIO');
    assert.equal(err.status, 415);
    return true;
  });
});

test('detectAudioFormat trusts magic bytes only', () => {
  assert.equal(detectAudioFormat(wavBytes()), 'wav');
  assert.equal(detectAudioFormat(Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00\x00\x00')), 'mp3');
  assert.equal(detectAudioFormat(Buffer.from('<html>nope</html>')), null);
});
