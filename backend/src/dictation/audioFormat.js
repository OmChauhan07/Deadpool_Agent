/**
 * Responsibility: Validates a dictation upload by its magic bytes and reports the container format,
 * so a client-supplied filename or content-type is never trusted.
 */
import { AgentError } from '../result.js';

function startsWith(buffer, bytes, offset = 0) {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((byte, index) => buffer[offset + index] === byte);
}

function ascii(buffer, offset, length) {
  if (buffer.length < offset + length) return '';
  return buffer.subarray(offset, offset + length).toString('latin1');
}

/**
 * Returns 'wav' | 'aiff' | 'ogg' | 'flac' | 'mp3' | null.
 * Only containers the local STT service can read should be accepted by callers.
 */
export function detectAudioFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 4) === 'WAVE') return 'wav';
  if (ascii(buffer, 0, 4) === 'FORM' && ['AIFF', 'AIFC'].includes(ascii(buffer, 8, 4))) return 'aiff';
  if (ascii(buffer, 0, 4) === 'OggS') return 'ogg';
  if (ascii(buffer, 0, 4) === 'fLaC') return 'flac';
  if (ascii(buffer, 0, 3) === 'ID3') return 'mp3';
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) return 'mp3';
  return null;
}

/**
 * Throws AgentError with a documented dictation code when the upload is missing, empty,
 * oversized or in a format the local provider cannot read.
 */
export function validateAudioUpload(body, { maxBytes, supportedFormats }) {
  if (body === undefined || body === null) {
    throw new AgentError('MISSING_AUDIO', 'No audio file was uploaded.', { status: 422 });
  }
  if (!Buffer.isBuffer(body)) {
    throw new AgentError('UNSUPPORTED_AUDIO', 'Audio must be uploaded as a raw audio file.', { status: 415 });
  }
  if (body.length === 0) {
    throw new AgentError('EMPTY_AUDIO', 'The uploaded audio is empty.', { status: 422 });
  }
  if (body.length > maxBytes) {
    throw new AgentError('FILE_TOO_LARGE', `Audio exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`, {
      status: 413,
    });
  }
  const format = detectAudioFormat(body);
  if (!format || !supportedFormats.includes(format)) {
    throw new AgentError('UNSUPPORTED_AUDIO', 'This audio format is not supported.', { status: 415 });
  }
  return format;
}
