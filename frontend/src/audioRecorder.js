/**
 * Responsibility: Push-to-talk microphone capture in the browser. Records raw PCM, encodes it as a
 * 16 kHz mono WAV and hands the bytes to the backend. No transcription logic lives here.
 */

export const MIN_RECORDING_MS = 300;

/** Picks the first media type this browser can actually record, if any. */
export function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) ?? null;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return bytesToBase64(bytes);
}

/** Converts recorded compressed audio into a 16 kHz mono WAV blob using the Web Audio API. */
export async function toMonoWav(blob) {
  const context = new (window.AudioContext ?? window.webkitAudioContext)();
  try {
    const buffer = await context.decodeAudioData(await blob.arrayBuffer());
    const targetRate = 16000;
    const frames = Math.max(1, Math.ceil(buffer.duration * targetRate));
    const offline = new OfflineAudioContext(1, frames, targetRate);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    const samples = rendered.getChannelData(0);

    const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const write = (offset, text) => [...text].forEach((c, i) => data.setUint8(offset + i, c.charCodeAt(0)));
    write(0, 'RIFF');
    data.setUint32(4, 36 + samples.length * 2, true);
    write(8, 'WAVE');
    write(12, 'fmt ');
    data.setUint32(16, 16, true);
    data.setUint16(20, 1, true);
    data.setUint16(22, 1, true);
    data.setUint32(24, targetRate, true);
    data.setUint32(28, targetRate * 2, true);
    data.setUint16(32, 2, true);
    data.setUint16(34, 16, true);
    write(36, 'data');
    data.setUint32(40, samples.length * 2, true);
    samples.forEach((sample, i) => {
      const clamped = Math.max(-1, Math.min(1, sample));
      data.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    });
    return new Blob([data.buffer], { type: 'audio/wav' });
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * Starts capture. Returns a handle with stop() and cancel(); stop() resolves to { wav, durationMs }.
 * cancel() releases the microphone without producing audio.
 */
export async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This browser cannot access a microphone.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
  const mimeType = pickMimeType();
  if (!mimeType) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('This browser cannot record audio.');
  }
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks = [];
  const startedAt = performance.now();
  const finished = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
  });
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  recorder.start();

  const release = () => recorder.stream.getTracks().forEach((track) => track.stop());

  return {
    async stop() {
      const durationMs = performance.now() - startedAt;
      if (recorder.state !== 'inactive') recorder.stop();
      const blob = await finished;
      release();
      return { wav: await toMonoWav(blob), durationMs };
    },
    cancel() {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    },
  };
}
