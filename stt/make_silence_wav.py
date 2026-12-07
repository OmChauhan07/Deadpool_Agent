# Responsibility: Generates a silent WAV used to exercise the STT service's
# validation path without requiring a microphone or downloaded model weights.

import wave
from pathlib import Path

OUT = Path(__file__).resolve().parent / "silence.wav"

with wave.open(str(OUT), "wb") as handle:
    handle.setnchannels(1)
    handle.setsampwidth(2)
    handle.setframerate(16000)
    handle.writeframes(b"\x00\x00" * 16000)

print(f"wrote {OUT}")
