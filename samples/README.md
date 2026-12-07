# samples

Placeholder folder for a short WAV file used by `scripts/transcribe_test.py`.

Put a recording named `test.wav` here (16 kHz mono WAV, a few seconds, for example
"Remind me at eight PM to drink water") and run:

```bash
./.venv-stt/Scripts/python.exe scripts/transcribe_test.py
```

Or point the script at any other WAV without copying it:

```bash
./.venv-stt/Scripts/python.exe scripts/transcribe_test.py path/to/other.wav
```

Recordings are personal data: do not commit real voice samples to the repository.
