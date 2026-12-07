# Technical Requirements and Compatibility — v0.1

> Confirm current stable versions and commit lockfiles before implementation. Do not invent or silently upgrade pins.

## Hardware / OS
- Windows 10 22H2 or Windows 11, 64-bit.
- Ryzen 7 5800H, NVIDIA RTX 3050 4 GB, 8 GB RAM.
- Keep sufficient disk space for models and caches; model files may be several GB.

## Initial stack

| Layer | Choice | Notes |
|---|---|---|
| Backend | Node.js + Fastify | JavaScript initially; ESM consistently |
| Frontend | React + Vite | Local UI |
| Local LLM runtime | Ollama for Windows | Native Windows app |
| Local model candidate | LFM3 1.7B | Benchmark first |
| Alternative model | Qwen3 1.7B | Benchmark later |
| STT | faster-whisper | Separate Python service |
| Python | 3.12 | Isolated virtual environment |
| TTS | Piper | Separate local service |
| Persistence | JSON files | Schema validation, atomic writes |
| Scheduling | Node scheduler | Persist definitions; don't rely only on in-memory timers |
| Testing | Node test runner or Vitest | Choose and pin during scaffold |

No Clerk, authentication, Prisma, Neon, or hosted database is required for the single-user prototype.

## Ollama
Download: https://ollama.com/download/windows  
Docs: https://docs.ollama.com/

Install the Windows application. The local API normally listens at `http://localhost:11434`. GPU acceleration depends on a supported NVIDIA driver. Model files consume additional disk space.

First candidate:
```powershell
ollama pull lfm3:1.7b
ollama run lfm3:1.7b
```
Alternative, test later:
```powershell
ollama pull qwen3:1.7b
ollama run qwen3:1.7b
```
Useful checks:
```powershell
ollama --version
ollama list
ollama ps
nvidia-smi
```

Test API:
```powershell
$body = @{
  model = "lfm3:1.7b"
  messages = @(@{ role = "user"; content = "Reply with a short greeting." })
  stream = $false
} | ConvertTo-Json -Depth 5

Invoke-RestMethod -Uri "http://localhost:11434/api/chat" -Method Post -ContentType "application/json" -Body $body
```

## faster-whisper
This is separate from Ollama. Create an isolated environment:
```powershell
py -3.12 -m venv .venv-stt
.\.venv-stt\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install faster-whisper
```
Start with `base` or `small` and benchmark. CPU inference is the simplest initial path. NVIDIA GPU inference requires compatible CUDA cuBLAS and cuDNN libraries; follow the current project documentation rather than installing arbitrary versions.

Project: https://github.com/SYSTRAN/faster-whisper

## Piper
Piper is a separate local TTS engine. Select a maintained Windows-compatible distribution and voice model after checking language and license.

Project: https://github.com/OHF-Voice/piper1-gpl

## Configuration and secrets
- Store non-secret settings in validated JSON.
- Store API keys in environment variables or Windows Credential Manager.
- Never commit `.env`, tokens, keys, personal data, or downloaded model files.
- Bind local services to loopback by default.
- Do not expose Ollama's API to the network without a deliberate secured design.

## Dependency management
- Commit `package-lock.json`.
- Pin Python dependencies after testing and record them in a lock/requirements file.
- Use one package manager per ecosystem.
- Upgrade deliberately and run the full test suite.
- Record OS, Node, Python, Ollama, and model versions.

## Resource rules
- One local LLM at a time.
- Start with 2K–4K context and increase only after measurement.
- Model download size is not total runtime memory.
- Prefer CPU STT initially if GPU contention harms LLM performance.
- Validate all model output before tools execute.

## Sources
- Ollama Windows: https://docs.ollama.com/windows
- Ollama models: https://ollama.com/library
- LFM3: https://ollama.com/library/lfm3
- faster-whisper: https://github.com/SYSTRAN/faster-whisper
- Piper: https://github.com/OHF-Voice/piper1-gpl
