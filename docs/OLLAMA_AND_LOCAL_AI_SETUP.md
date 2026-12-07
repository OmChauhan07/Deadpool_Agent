# Ollama and Local AI Setup — Windows

> Target: Ryzen 7 5800H, RTX 3050 4 GB VRAM, 8 GB RAM.

## 1. Understand the services

| Component | Responsibility | Runs through Ollama? |
|---|---|---|
| Ollama | Local LLM runtime | It is the runtime |
| LFM3 / Qwen | Command understanding and planning | Yes |
| faster-whisper | Speech-to-text | No |
| Piper | Text-to-speech | No |

Ollama primarily runs compatible language models. It is not the runtime for Whisper or Piper.

## 2. Install Ollama
1. Open https://ollama.com/download/windows
2. Download and run `OllamaSetup.exe`.
3. Complete installation. The normal Windows installer does not require WSL.
4. Launch Ollama from the Start menu if it is not already running.
5. Open a new PowerShell window and verify:

```powershell
ollama --version
```

The local API normally listens at `http://localhost:11434`.

Official documentation: https://docs.ollama.com/windows

## 3. Download one model first
Start with LFM3 1.7B:

```powershell
ollama pull lfm3:1.7b
ollama run lfm3:1.7b
```

Try a few simple commands, then exit. LFM3 is designed for local agent use, but a small model still needs backend validation and should not be trusted with complex plans.

Model page: https://ollama.com/library/lfm3

Do not download multiple models initially on an 8 GB RAM laptop. If you later want a comparison, try Qwen3 1.7B:

```powershell
ollama pull qwen3:1.7b
ollama run qwen3:1.7b
```

## 4. Verify runtime and API

```powershell
ollama list
ollama ps
nvidia-smi
```

Test the local chat API:

```powershell
$body = @{
  model = "lfm3:1.7b"
  messages = @(@{ role = "user"; content = "Reply with a short greeting." })
  stream = $false
} | ConvertTo-Json -Depth 5

Invoke-RestMethod -Uri "http://localhost:11434/api/chat" -Method Post -ContentType "application/json" -Body $body
```

A response confirms the API is reachable. It does not prove JSON validity or tool-calling reliability; test those separately.

## 5. Install faster-whisper separately

From the project folder:

```powershell
py -3.12 -m venv .venv-stt
.\.venv-stt\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install faster-whisper
```

Use `base` or `small` for initial benchmarking. The first run may download model weights.

Project and GPU requirements: https://github.com/SYSTRAN/faster-whisper

CPU inference is the simplest initial setup. NVIDIA GPU inference requires compatible CUDA cuBLAS and cuDNN libraries. Follow the current faster-whisper documentation for compatible versions; installing the NVIDIA driver alone may not be enough.

## 6. Add Piper later
Piper is a separate TTS component. Choose a maintained Windows-compatible distribution and a voice model after checking language and license.

Project: https://github.com/OHF-Voice/piper1-gpl

## 7. Hardware guidance
- Run one local LLM at a time.
- Start with a 2K–4K context.
- Close memory-heavy apps during tests.
- Start with CPU STT if GPU memory contention slows the LLM.
- Model download size is not the same as runtime memory.
- Measure RAM, VRAM, response latency, and transcription latency before selecting defaults.

## 8. Troubleshooting

### `ollama` is not recognized
Close and reopen PowerShell. Confirm the installer completed and Ollama is present in the user PATH. Restart the Ollama desktop application.

### Cannot connect to `localhost:11434`
Launch Ollama from Start, confirm it is running, and retry. Do not expose the API publicly to solve a local connection issue.

### Model is slow or memory is exhausted
Stop other models, close unused applications, reduce context, or test CPU inference. Do not run STT and LLM GPU workloads together until measured.

### C: drive is low on space
Ollama stores models under the user profile by default. You can change model storage with the `OLLAMA_MODELS` user environment variable, then quit and relaunch Ollama. Follow the official Windows documentation.

## 9. Recommended setup order
1. Install Ollama.
2. Run LFM3 1.7B and test its API.
3. Record RAM/VRAM use and response speed.
4. Install faster-whisper in its own Python environment.
5. Test transcription independently.
6. Add Piper after text responses work.
7. Integrate each service through a backend provider interface.
