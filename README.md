# Deadpool Agent — working baseline (v0.1)

Local, approval-first personal assistant prototype. This baseline implements **Milestones 1–3** of
`docs/personal_voice_agent_srs_v0.1.md`: local foundation, typed reminder command with approval, and a
background scheduler. Voice (Milestone 4) and integrations (Milestone 5) are not implemented.

## Structure

```text
docs/                     specifications (read these first)
backend/                  Node 24 + Fastify (ESM), node:test
  src/server.js           entrypoint: storage, recovery, scheduler, HTTP
  src/app.js              Fastify factory (dependency-injected, used by tests)
  src/config.js           env config, loopback defaults
  src/agent/              ruleParser (offline fallback), ollamaProvider, orchestrator
  src/approval/           plan-hash-bound, single-use, expiring approvals
  src/tools/              registry + reminder tools (the only capabilities)
  src/scheduler/          persisted schedules, occurrence dedupe, overdue recovery
  src/storage/            JSON store (atomic + backup) and JSONL execution log
  src/schemas/            hand-written validators (no extra dependency)
  test/                   parser, storage, approval, scheduler, API tests
frontend/                 React 19 + Vite 8 dashboard (dev proxy to backend)
data/                     runtime data (git-ignored): agent-data.json, execution-log.jsonl
```

## Run

```bash
cd backend && npm install && npm start        # http://127.0.0.1:4317
cd frontend && npm install && npm run dev     # http://127.0.0.1:5173
```

The backend works without Ollama: LLM failures fall back to the deterministic parser and the response
says so (`notice`). To use the model, copy `backend/.env.example` to `backend/.env` with
`LLM_PROVIDER=ollama` and pull the model named in `OLLAMA_MODEL`. Set `LLM_PROVIDER=rules` to skip the
model entirely.

## Test

```bash
cd backend && npm test
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | status, provider, timezone |
| GET/PUT | `/api/settings` | profile and preferences; approval cannot be disabled |
| POST | `/api/commands` | typed command → validated plan + approval request |
| POST | `/api/approvals/:id/approve` | execute the exact approved plan |
| POST | `/api/approvals/:id/reject` | discard; nothing runs |
| GET | `/api/schedules` | all reminders |
| POST | `/api/schedules/:id/dismiss` | dismiss an overdue reminder |
| GET/DELETE | `/api/activity` | bounded execution log |

## Safety properties enforced in code

- Model output is parsed and validated; unknown intents fall back or are rejected (`backend/src/agent/provider.js`).
- Plans may only name registered tools with allow-listed arguments (`backend/src/schemas/validate.js`).
- Approval is bound to a SHA-256 of the exact plan, is single-use, and expires after 10 minutes
  (`backend/src/approval/approvalService.js`).
- Writes are validated, atomic (tmp + rename) with a backup, and a corrupt data file is never overwritten.
- Reminders missed while the agent was offline become `overdue` for explicit user action, not auto-fired.
- No shell/filesystem tool exists in this baseline.

## Not yet done

Voice input/output, recurring schedules, desktop notifications, Git/GitHub/calendar tools, missed-run
policies beyond "mark overdue", and the settings panel in the UI.
