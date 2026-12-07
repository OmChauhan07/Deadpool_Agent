# Responsibility: Local loopback-only HTTP STT service that validates uploaded audio,
# transcribes it with faster-whisper on CPU, and returns structured JSON. Raw audio
# is never logged and temp copies are always deleted.

import json
import os
import tempfile
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = os.environ.get("STT_HOST", "127.0.0.1")
PORT = int(os.environ.get("STT_PORT", "4318"))
MODEL_SIZE = os.environ.get("STT_MODEL", "base")
DEVICE = os.environ.get("STT_DEVICE", "cpu")
COMPUTE_TYPE = os.environ.get("STT_COMPUTE_TYPE", "int8")
MAX_BYTES = int(os.environ.get("STT_MAX_BYTES", str(10 * 1024 * 1024)))
MAX_SECONDS = float(os.environ.get("STT_MAX_SECONDS", "60"))
MIN_SECONDS = float(os.environ.get("STT_MIN_SECONDS", "0.2"))

_model = None
_model_lock = threading.Lock()


class SttError(Exception):
    def __init__(self, code: str, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def get_model():
    """Loads the model once; the first call downloads weights and can be slow."""
    global _model
    with _model_lock:
        if _model is None:
            from faster_whisper import WhisperModel

            _model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
        return _model


def inspect_wav(path: Path) -> float:
    """Validates the container and returns duration; rejects non-WAV uploads."""
    try:
        with wave.open(str(path), "rb") as handle:
            frames = handle.getnframes()
            rate = handle.getframerate()
            channels = handle.getnchannels()
    except (wave.Error, EOFError) as exc:
        raise SttError("unsupported_format", f"Audio is not a readable WAV file: {exc}", 415) from exc
    if rate <= 0 or channels <= 0:
        raise SttError("unsupported_format", "Audio has invalid channel or sample-rate metadata.", 415)
    return frames / float(rate)


def transcribe(path: Path) -> dict:
    duration = inspect_wav(path)
    if duration < MIN_SECONDS:
        raise SttError("audio_too_short", f"Recording is too short ({duration:.2f}s).")
    if duration > MAX_SECONDS:
        raise SttError("audio_too_long", f"Recording is longer than {MAX_SECONDS:.0f}s.")
    model = get_model()
    segments, info = model.transcribe(str(path), beam_size=3, vad_filter=True)
    parts = []
    rendered = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            parts.append(text)
            rendered.append({"start": round(segment.start, 2), "end": round(segment.end, 2), "text": text})
    transcript = " ".join(parts).strip()
    if not transcript:
        return {
            "status": "no_speech",
            "transcript": "",
            "language": info.language,
            "languageProbability": round(info.language_probability, 3),
            "durationSec": round(duration, 2),
            "segments": [],
        }
    return {
        "status": "ok",
        "transcript": transcript,
        "language": info.language,
        "languageProbability": round(info.language_probability, 3),
        "durationSec": round(duration, 2),
        "segments": rendered,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "DeadpoolSTT/0.1"

    def log_message(self, fmt, *args):
        # Log method, path and status only: never audio bytes or transcripts.
        print(f"{self.command} {self.path}", flush=True)

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _error(self, error: SttError) -> None:
        self._send(error.status, {"status": "error", "error": {"code": error.code, "message": error.message}})

    def do_GET(self):
        if self.path == "/health":
            self._send(200, {"status": "ok", "model": MODEL_SIZE, "device": DEVICE, "computeType": COMPUTE_TYPE, "loaded": _model is not None})
            return
        self._send(404, {"status": "error", "error": {"code": "not_found", "message": "Unknown path."}})

    def do_POST(self):
        if self.path != "/transcribe":
            self._send(404, {"status": "error", "error": {"code": "not_found", "message": "Unknown path."}})
            return
        length = int(self.headers.get("content-length") or 0)
        if length <= 0:
            self._error(SttError("empty_audio", "Request body is empty."))
            return
        if length > MAX_BYTES:
            self._error(SttError("audio_too_large", f"Audio exceeds {MAX_BYTES} bytes.", 413))
            return
        tmp_path = None
        try:
            payload = self.rfile.read(length)
            fd, tmp_name = tempfile.mkstemp(suffix=".wav")
            tmp_path = Path(tmp_name)
            with os.fdopen(fd, "wb") as handle:
                handle.write(payload)
            started = time.perf_counter()
            result = transcribe(tmp_path)
            result["elapsedMs"] = round((time.perf_counter() - started) * 1000)
            print(f"transcribed {length} bytes in {result['elapsedMs']} ms -> {result['status']}", flush=True)
            self._send(200, result)
        except SttError as exc:
            self._error(exc)
        except Exception as exc:  # model load / runtime failure must not kill the service
            print(f"transcription failed: {type(exc).__name__}", flush=True)
            self._error(SttError("transcription_failed", f"Transcription failed: {type(exc).__name__}", 500))
        finally:
            if tmp_path is not None:
                tmp_path.unlink(missing_ok=True)


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"STT service on http://{HOST}:{PORT} (model={MODEL_SIZE}, device={DEVICE})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
