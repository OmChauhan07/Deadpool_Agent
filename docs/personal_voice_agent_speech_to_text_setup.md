# Speech-to-Text Setup — Windows (faster-whisper)

> Project: Personal Voice-Controlled AI Agent  
> Target: Windows, Python 3.12, Ryzen 7 5800H, RTX 3050 4 GB VRAM, 8 GB RAM  
> Recommendation: Start with CPU inference and the Whisper `base` model.

## 1. What this component does

Speech-to-text (STT) converts recorded speech into text.

1. The frontend captures microphone audio.
2. Audio is sent to the local STT service.
3. faster-whisper transcribes it.
4. The transcript is returned to the backend.
5. The agent displays the transcript so the user can review it before an action is planned.

**Important:** faster-whisper is not an Ollama model and does not run inside Ollama. It is a Python library based on CTranslate2. Ollama, if used, runs the separate language model for reasoning.

Test STT with an audio file before connecting it to the microphone UI.

## 2. Hardware recommendation

With 8 GB system RAM and 4 GB VRAM:

- Start with CPU inference.
- Start with Whisper `base`.
- Use `compute_type="int8"` on CPU.
- Do not run multiple large AI workloads simultaneously.
- Try `small` only if `base` quality is insufficient and resources allow.

Measure on your own recordings before selecting the default.

## 3. Check Python

Open PowerShell:

```powershell
py -3.12 --version
```

Expected: Python 3.12.x.

If Python 3.12 is unavailable, install it from:
https://www.python.org/downloads/windows/

## 4. Create a dedicated virtual environment

Run from the project root:

```powershell
py -3.12 -m venv .venv-stt
.\.venv-stt\Scripts\Activate.ps1
python -m pip install --upgrade pip
```

If PowerShell blocks activation, use Command Prompt:

```bat
.venv-stt\Scripts\activate.bat
```

Keep this environment separate from the Node.js backend and other Python projects.

## 5. Install faster-whisper

With the environment activated:

```powershell
pip install faster-whisper
```

Verify:

```powershell
python -c "from faster_whisper import WhisperModel; print('faster-whisper installed')"
```

Official project and current installation guidance:
https://github.com/SYSTRAN/faster-whisper

## 6. Prepare a test audio file

```powershell
New-Item -ItemType Directory -Force .\samples
```

Place a short recording here:

```text
samples/
  test.wav
```

Use a clear 10–30 second recording with one speaker and minimal background noise.

## 7. Create a transcription test script

Create `scripts/transcribe_test.py`:

```python
# Responsibility: Test local faster-whisper transcription against a sample
# audio file independently from the agent backend and microphone interface.

from pathlib import Path
from faster_whisper import WhisperModel

AUDIO_PATH = Path("samples/test.wav")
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
    print("\\nTranscript:")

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
```

Run from the project root:

```powershell
python .\scripts\transcribe_test.py
```

The first run downloads the selected model files.

## 8. Compare models only after `base` works

Change `MODEL_SIZE` to `small`, run the same recording, and compare:
- Transcript accuracy.
- Processing time.
- Peak RAM use.
- CPU load.
- Laptop responsiveness.

Low latency matters for natural voice interaction. A larger model is not automatically the best choice.

## 9. Microphone capture is a separate layer

faster-whisper transcribes audio; it does not provide the complete microphone capture UI. Microphone recording should be handled by the frontend or a separate audio-capture module.

```text
Microphone UI
    |
    v
Audio capture
    |
    v
Local STT endpoint / worker
    |
    v
faster-whisper
    |
    v
Transcript + language + status
    |
    v
Agent backend
```

The backend receives a transcript and metadata. A transcript is not user approval.

## 10. GPU acceleration — defer initially

The RTX 3050 has 4 GB VRAM, which may also be needed by a local LLM. Start with CPU inference.

GPU inference requires compatible NVIDIA CUDA libraries, including cuBLAS and cuDNN versions specified by the current faster-whisper documentation. The display driver alone may not be sufficient.

If GPU inference is evaluated later:
1. Read the current faster-whisper GPU instructions.
2. Confirm the supported CUDA/cuDNN combination.
3. Benchmark STT alone.
4. Benchmark STT while the chosen LLM is loaded.
5. Keep CPU inference as a fallback.

Do not install CUDA packages based on an old tutorial without checking compatibility.

## 11. Troubleshooting

### `No module named faster_whisper`

Activate the environment and install into it:

```powershell
.\.venv-stt\Scripts\Activate.ps1
pip install faster-whisper
```

### Audio file not found

Check that `samples/test.wav` exists relative to the project root, or update `AUDIO_PATH`.

### First transcription is slow

The first run may download model files and initialize the model. Later runs reuse the cached model.

### Transcript is empty or inaccurate

Use a clearer recording, reduce background noise, speak closer to the microphone, and check the detected language.

### Laptop becomes slow

Use `base`, CPU `int8`, close memory-heavy applications, and avoid running STT and an LLM simultaneously until resource use is measured.

## 12. Integration requirements

When STT is integrated into the agent:

- Expose it through a provider interface so another STT engine can replace it.
- Set maximum audio duration and file size.
- Validate accepted audio formats.
- Use temporary files safely and clean them up.
- Return structured output: transcript, detected language, duration, and status/error.
- Display recognized text for review before consequential actions.
- Do not log raw audio or transcripts by default unless history is explicitly enabled.
- Handle empty audio, unsupported format, timeout, and model-load errors.
- Keep the STT service local by default.

## 13. Completion checklist

- [ ] Python 3.12 virtual environment created.
- [ ] faster-whisper installed in that environment.
- [ ] Short sample audio added.
- [ ] `base` model downloaded successfully.
- [ ] Test script returns a sensible transcript.
- [ ] Latency and resource use recorded.
- [ ] STT remains separate from Ollama and the LLM provider.
- [ ] No microphone-to-action path bypasses transcript review and approval.

## 14. Official references

- faster-whisper: https://github.com/SYSTRAN/faster-whisper
- Python downloads: https://www.python.org/downloads/windows/
- Ollama documentation (for the separate LLM runtime): https://docs.ollama.com/
