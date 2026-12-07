/**
 * Responsibility: Push-to-talk dictation panel: record, transcribe, review and explicitly submit an
 * editable transcript. Submitting only fills the command input; it never executes an action.
 */
import { useRef, useState } from 'react';
import { api } from './api.js';
import { startRecording, MIN_RECORDING_MS } from './audioRecorder.js';

const LABELS = {
  idle: 'Idle',
  requesting_permission: 'Waiting for microphone permission',
  recording: 'Recording',
  uploading: 'Uploading audio',
  transcribing: 'Transcribing',
  review: 'Review transcript',
  error: 'Error',
};

export default function Dictation({ onSendToAssistant, onDiscard }) {
  const [state, setState] = useState('idle');
  const [transcript, setTranscript] = useState('');
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const recordingRef = useRef(null);
  const tickRef = useRef(null);

  async function begin() {
    setError(null);
    setState('requesting_permission');
    try {
      const handle = await startRecording();
      recordingRef.current = handle;
      const startedAt = performance.now();
      tickRef.current = setInterval(() => setElapsedMs(performance.now() - startedAt), 200);
      setElapsedMs(0);
      setState('recording');
    } catch (err) {
      setError(
        err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow it in the browser and try again.'
          : err.name === 'NotFoundError'
            ? 'No microphone was found.'
            : err.message,
      );
      setState('error');
    }
  }

  function stopTicker() {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
  }

  async function stop() {
    const handle = recordingRef.current;
    recordingRef.current = null;
    stopTicker();
    if (!handle) return;
    setState('uploading');
    try {
      const { wav, durationMs } = await handle.stop();
      if (durationMs < MIN_RECORDING_MS) {
        setError('The recording was too short. Hold the button slightly longer.');
        setState('error');
        return;
      }
      setState('transcribing');
      const result = await api.transcribe(wav);
      if (result.status === 'no_speech' || !result.text) {
        setError('No speech was recognised. Try again, closer to the microphone.');
        setState('error');
        return;
      }
      setTranscript(result.text);
      setMeta({ language: result.language, durationSeconds: result.duration_seconds });
      setState('review');
    } catch (err) {
      setError(
        err.code === 'TRANSCRIPTION_UNAVAILABLE'
          ? `${err.message} (start scripts/transcribe_service.py)`
          : err.message,
      );
      setState('error');
    }
  }

  function cancel() {
    if (recordingRef.current) {
      recordingRef.current.cancel();
      recordingRef.current = null;
    }
    stopTicker();
    setError(null);
    setState(transcript ? 'review' : 'idle');
  }

  function discard() {
    setTranscript('');
    setMeta(null);
    setError(null);
    setState('idle');
    onDiscard?.();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(transcript);
    } catch {
      setError('Copying to the clipboard failed. Select and copy the text manually.');
    }
  }

  const recording = state === 'recording';

  return (
    <section className="card">
      <h2>Dictation</h2>
      <p className={`notice status-${state}`} aria-live="polite">
        {LABELS[state]}
        {recording && ` · ${(elapsedMs / 1000).toFixed(1)}s`}
        {state === 'idle' && ' · press Start recording to speak'}
      </p>

      <div className="actions">
        {state === 'idle' || state === 'error' ? (
          <button onClick={begin}>{transcript ? 'Record again' : 'Start recording'}</button>
        ) : null}
        {state === 'requesting_permission' && <button disabled>Waiting…</button>}
        {recording && (
          <>
            <button onClick={stop}>Stop recording</button>
            <button className="reject" onClick={cancel}>
              Cancel
            </button>
          </>
        )}
        {(state === 'uploading' || state === 'transcribing') && (
          <>
            <button disabled>{LABELS[state]}…</button>
            <button className="reject" onClick={cancel}>
              Cancel
            </button>
          </>
        )}
      </div>

      {error && <p className="notice error">{error}</p>}

      {(state === 'review' || (transcript && state !== 'error')) && (
        <div className="review">
          <label htmlFor="dictation-transcript">Transcript (edit before sending)</label>
          <textarea
            id="dictation-transcript"
            rows={4}
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
          />
          {meta && (
            <p className="muted">
              {meta.language ? `Language: ${meta.language}` : ''}
              {meta.durationSeconds ? ` · ${meta.durationSeconds}s of audio` : ''}
            </p>
          )}
          <p className="muted">This text is not executed automatically. Sending it goes through the normal approval flow.</p>
          <div className="actions">
            <button disabled={transcript.trim().length === 0} onClick={() => onSendToAssistant(transcript)}>
              Send to assistant
            </button>
            <button onClick={copy}>Copy</button>
            <button className="reject" onClick={discard}>
              Discard
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
