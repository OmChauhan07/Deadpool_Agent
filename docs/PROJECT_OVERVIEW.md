# Personal Voice-Controlled AI Agent — Project Overview

> Prototype specification v0.1 | Personal use | Hybrid local/cloud | Approval-first

## Purpose
Build a voice-first personal assistant that understands requests, plans actions, interacts with approved applications and local tools, manages schedules, and reports verified outcomes.

## Goals
- Voice and text commands, with speech-to-text and text-to-speech.
- Structured planning and validated tool calls.
- Approval before consequential actions.
- Local laptop actions and optional cloud-compatible integrations.
- One-time and recurring schedules.
- Lightweight UI for conversation, approvals, schedules, and activity.
- Local JSON persistence initially.

## Non-goals
- No login, authentication provider, multi-user support, Neon, Prisma, or hosted database.
- No unrestricted shell access.
- No automatic Git push without explicit approval.
- No vector database in the first prototype.
- No guarantee that local tasks run while the laptop is off.

## Initial environment
Windows laptop; Ryzen 7 5800H; RTX 3050 4 GB VRAM; 8 GB RAM; Python 3.12; Node.js. The limited RAM means we should run one small local model at a time and benchmark before choosing defaults.

## Architecture components

### Frontend
Initially a local web UI or desktop wrapper. It should show microphone state, transcript, proposed plans, approve/reject controls, schedules, execution history, and clear success/failure states. A mobile companion can follow after the desktop workflow works.

### Backend / agent service
Receives commands, calls the configured model, validates structured plans, checks permissions, requests approval, dispatches approved tools, tracks executions, and reports verified outcomes.

### Local execution service
Performs narrowly scoped local operations: allow-listed file access, registered commands, supported desktop actions, and safe Git operations. The LLM must not have unrestricted shell access.

### AI services
- Ollama: local language models.
- Optional cloud LLM adapter: only when configured.
- faster-whisper: separate speech-to-text service.
- Piper: separate text-to-speech service.

Ollama does not host faster-whisper or Piper.

### Scheduler
Stores schedule definitions and creates individual execution records at trigger time. Schedules can be enabled, paused, edited, or deleted. Approval rules still apply when a schedule fires unless a narrowly scoped standing authorization has been explicitly granted.

## Typical workflow
1. User speaks or types.
2. STT transcribes audio when needed.
3. Backend sends the request and relevant context to the LLM.
4. LLM proposes a structured plan.
5. Backend validates schema, permissions, and tool arguments.
6. UI requests approval.
7. Approved tools execute.
8. Backend verifies the result.
9. UI and TTS report the actual outcome.

## Local JSON persistence
Suggested application data directory:
```text
data/
  profile.json
  preferences.json
  schedules.json
  permissions.json
  tasks.json
  executions.json
  memory/
    notes.json
```
Validate files against schemas, write atomically, keep schema versions and backups, and never store secrets in plain JSON. JSON is enough initially. Consider SQLite if concurrent writes or querying become cumbersome. Add vector search only when semantic retrieval from a meaningful knowledge collection is needed.

## Security principles
- Default deny when permission is missing.
- Separate read and write permissions.
- Show exact target and operation before approval.
- Separate approvals for Git commit and Git push.
- Treat model output and retrieved content as untrusted data.
- Use registered tools and validated arguments.
- Restrict filesystem access.
- Keep local APIs bound to loopback.
- Log decisions and outcomes without logging secrets.

## Hybrid execution
Laptop files, local Git, and desktop actions require the laptop to be online. Cloud-compatible tasks may run remotely when configured. Local jobs should remain pending until the laptop reconnects. Never grant cloud services unrestricted laptop access.

## Prototype acceptance criteria
- Interpret a typed command.
- Call a local model through a provider interface.
- Show a structured plan.
- Approve or reject it.
- Execute one safe registered tool after approval.
- Save and trigger a one-time reminder.
- Preserve schedule state across restart.
- Report success only after verification.
- Handle invalid model output and tool failures safely.

## Milestones
1. Repository scaffold, config, JSON storage, health endpoint.
2. LLM provider and structured intent.
3. Approval flow and one safe tool.
4. Scheduler and local notifications.
5. STT and TTS.
6. Calendar/GitHub integrations and permissions.
7. Mobile companion and remote coordination.

## Open decisions
Desktop packaging; exact model after benchmarking; wake word versus push-to-talk; first calendar provider; whether SQLite becomes preferable.
