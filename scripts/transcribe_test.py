# Responsibility: Test local faster-whisper transcription against a sample
# audio file independently from the agent backend and microphone interface.

from pathlib import Path
from sys import argv

from faster_whisper import WhisperModel

AUDIO_PATH = Path(argv[1]) if len(argv) > 1 else Path("samples/test.wav")
MODEL_SIZE = "base"


def main() -> None:
    if not AUDIO_PATH.exists():
        raise FileNotFoundError(
            f"Audio file not found: {AUDIO_PATH}. "
            "Add a short recording at this path and run the script again."
        )

    # CPU + int8 is the recommended starting point for this laptop.
    model = WhisperModel(
        MODEL_SIZE,
        device="cpu",
        compute_type="int8",
    )

    segments, info = model.transcribe(
        str(AUDIO_PATH),
        beam_size=3,
        vad_filter=True,
    )

    print(f"Detected language: {info.language}")
    print(f"Language probability: {info.language_probability:.2f}")
    print("\nTranscript:")

    transcript_parts = []
    for segment in segments:
        text = segment.text.strip()
        if text:
            transcript_parts.append(text)
            print(f"[{segment.start:.2f}s - {segment.end:.2f}s] {text}")

    if not transcript_parts:
        print("(No speech detected.)")


if __name__ == "__main__":
    main()
