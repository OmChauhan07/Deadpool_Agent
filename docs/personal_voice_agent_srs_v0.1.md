# Personal Voice-Controlled AI Agent

## Software Requirements Specification (SRS) --- Prototype v0.1

**Status:** Initial draft\
**Date:** 7 December 2026\
**Purpose:** Define a small, extensible prototype before implementation.

------------------------------------------------------------------------

## 1. Introduction

### 1.1 Purpose

This document specifies the requirements for a personal voice-controlled
AI agent that runs primarily on the user's own computer. The agent
accepts spoken or typed instructions, interprets them, prepares actions,
requests approval where required, executes permitted tasks, and reports
the result through a small user interface and/or voice response.

The first release is a prototype intended to validate the core workflow.
It is not a multi-user or commercial service.

### 1.2 Product vision

Build one personal assistant that can:

-   Understand natural-language voice and text commands.
-   Manage reminders and scheduled routines.
-   Interact with selected local applications and online services.
-   Prepare actions and obtain the user's approval before carrying them
    out.
-   Run recurring tasks at their configured times.
-   Show task status, approvals, and execution results.
-   Keep its initial configuration and schedule data in local files.

### 1.3 Scope

**In scope for the initial prototype**

-   Local backend/agent service.
-   Simple frontend for command input, approvals, notifications, and
    schedule management.
-   Speech-to-text and text-to-speech integration, with typed input
    available for testing.
-   A local JSON file for basic preferences and schedules.
-   A scheduler for one-time and recurring reminders.
-   An approval-first action lifecycle.
-   Execution history sufficient to explain the current task's outcome.
-   A small set of safe demonstration tools, such as creating a reminder
    and reporting its status.

**Out of scope for the initial prototype**

-   User accounts, sign-up, login, or authentication.
-   A hosted multi-user service.
-   A full database server.
-   A vector database or semantic long-term memory.
-   Unrestricted control of the operating system.
-   Arbitrary shell commands generated and executed by an LLM.
-   A production-grade native mobile application.
-   Unattended high-impact actions.

These items may be reconsidered in later versions.

------------------------------------------------------------------------

## 2. Users and Operating Environment

### 2.1 Intended user

One individual using the agent on their own devices. The prototype does
not need account management or multi-user isolation.

### 2.2 Initial environment

-   Primary development and execution target: Windows laptop.
-   Local agent process runs on the laptop.
-   Frontend runs as a local web interface or desktop shell.
-   Internet access may be required for cloud AI, online APIs, or
    selected integrations.
-   Local reminders and local workflows should remain usable when
    practical without cloud connectivity.

### 2.3 Device direction

The product direction includes laptop and phone use. The first prototype
should validate the laptop workflow first. A mobile companion can be
added after the local agent, task protocol, and approval flow are
stable. Remote access from a phone must use an authenticated, encrypted
connection even though the product has no user login; device-to-agent
security is still necessary.

------------------------------------------------------------------------

## 3. Product Overview

### 3.1 High-level workflow

1.  The user speaks or types a request.
2.  The frontend sends the request to the local backend.
3.  The backend interprets the request and identifies the required
    capability.
4.  The backend creates a structured plan using registered tools.
5.  If the operation changes data or has meaningful side effects, the
    agent presents a clear approval request.
6.  After approval, the backend executes the approved operation.
7.  The backend records the outcome and returns a concise result.
8.  For scheduled work, the scheduler triggers the same controlled
    workflow at the configured time.

### 3.2 Example interaction

User: "Remind me at 8 PM to drink water."

Expected behavior:

-   Interpret the reminder text and time.
-   Resolve 8 PM using the device's local timezone.
-   Show the proposed reminder and its date/time.
-   Save the schedule to the local JSON store after approval.
-   Trigger a notification at the scheduled time.
-   Mark the reminder as completed or fired and report the result.

### 3.3 Architectural principles

-   **Local-first:** User configuration and schedules are stored locally
    by default.
-   **Approval-first:** Actions that create, modify, delete, publish,
    send, or execute require approval unless a specific safe exception
    is explicitly configured.
-   **Least privilege:** Each tool receives only the access it needs.
-   **Registered tools:** The AI may select from known, validated tools;
    it must not invent executable capabilities.
-   **Replaceable components:** Speech, AI provider, storage, scheduler,
    and integrations should be replaceable behind interfaces.
-   **Transparent execution:** The user can see what the agent intends
    to do and what actually happened.

------------------------------------------------------------------------

## 4. Functional Requirements

Priority labels: **P0** = required for prototype, **P1** = next
iteration, **P2** = future enhancement.

### FR-01 --- Voice and text input (P0)

The system shall accept typed commands in the prototype. It should
support microphone input through a speech-to-text component.

**Acceptance criteria** - A user can submit a typed natural-language
command. - If speech recognition is enabled, recognized text is shown or
otherwise reviewable before execution. - Recognition failure is reported
without executing an unintended action.

### FR-02 --- Voice response (P1)

The system should convert short agent responses into speech.

**Acceptance criteria** - The user can hear a concise confirmation or
error response. - Text remains available as a fallback.

### FR-03 --- Command interpretation (P0)

The backend shall convert a user request into a structured intent,
parameters, and proposed action.

**Acceptance criteria** - The agent can distinguish at least reminder
creation, schedule listing, schedule cancellation, and unsupported
requests. - Missing required details cause a clarification question. -
Ambiguous dates and times are confirmed before saving.

### FR-04 --- Action planning (P0)

The backend shall produce a readable plan before executing an action.

**Acceptance criteria** - The plan identifies the tool, target,
parameters, and expected side effect. - The system rejects plans that
refer to unregistered tools. - The frontend can display the plan.

### FR-05 --- Approval workflow (P0)

The system shall require explicit approval before carrying out
side-effecting actions.

**Acceptance criteria** - The frontend offers Approve and Reject
controls. - Rejection prevents execution. - Approval applies only to the
displayed plan and its parameters. - A changed plan requires a new
approval. - The system reports the final outcome rather than treating
approval as successful execution.

### FR-06 --- Local configuration and memory (P0)

The system shall store basic preferences and schedule definitions in a
local JSON file.

Suggested initial file: `data/agent-data.json`.

Example structure:

``` json
{
  "version": 1,
  "profile": {
    "displayName": "User",
    "timezone": "Asia/Kolkata"
  },
  "preferences": {
    "approvalRequired": true,
    "voiceEnabled": false
  },
  "schedules": [],
  "updatedAt": "2026-12-07T19:00:00+05:30"
}
```

**Acceptance criteria** - The file is created automatically if it does
not exist. - Writes are validated against a schema. - Writes are atomic
where practical, to reduce corruption risk. - Invalid or corrupted data
produces a recoverable error and does not silently overwrite the file. -
Secrets and API keys are not stored in this JSON file.

### FR-07 --- Reminder and schedule management (P0)

The system shall support creating, listing, pausing, and cancelling
reminders.

**Acceptance criteria** - A one-time reminder can be created with a
title/message and date/time. - The user can list active reminders. - A
reminder can be cancelled. - The scheduler uses the configured local
timezone. - The frontend displays the next scheduled run time.

### FR-08 --- Recurring schedules (P1)

The system should support recurring schedules such as daily, weekly, and
selected weekdays.

**Acceptance criteria** - Recurrence rules are stored as data, not as
arbitrary generated code. - The user can pause, resume, edit, and delete
a recurring schedule. - The system defines what happens when the laptop
is asleep or powered off. - Missed runs are not silently executed late;
the configured missed-run policy is applied and shown.

### FR-09 --- Notifications and status (P0)

The system shall notify the user when an approval is required, a
reminder fires, or an execution finishes or fails.

**Acceptance criteria** - Each task has a visible status such as
`draft`, `pending_approval`, `running`, `succeeded`, `failed`,
`rejected`, or `cancelled`. - Success is shown only after the underlying
operation confirms success. - Errors include a useful explanation and,
where safe, a retry option.

### FR-10 --- Execution log (P0)

The system shall retain a local, bounded execution log for
troubleshooting and user visibility.

**Acceptance criteria** - Each run has an identifier, start/end time,
tool name, status, and concise result. - Logs do not contain passwords,
tokens, or unnecessary sensitive content. - The user can clear local
logs.

### FR-11 --- Tool and integration framework (P1)

The backend should expose integrations through a common registered-tool
interface.

**Acceptance criteria** - Each tool declares its name, description,
input schema, permission level, and side-effect classification. - The
planner can invoke only registered tools. - A tool validates its inputs
before execution. - Tool errors are returned in a consistent format.

### FR-12 --- GitHub and local Git workflows (P1)

The system may later support repository status checks, progress
summaries, commit preparation, and push operations.

**Acceptance criteria** - Repository access is restricted to
user-selected directories. - Read-only inspection is separated from
write operations. - Commit and push are separate actions with separate
approval. - The agent never fabricates a successful commit or push; it
verifies the command/API result. - Scheduled Git activity must not
manufacture meaningless commits merely to create activity. It should
perform useful, user-defined work and report when there is nothing to
commit.

------------------------------------------------------------------------

## 5. Non-Functional Requirements

### NFR-01 --- Security

-   The local backend must bind to localhost by default.
-   Local API access should use an unpredictable per-installation secret
    or equivalent local protection where appropriate.
-   Remote device access must not expose an unauthenticated agent
    endpoint.
-   Secrets belong in environment variables or the operating system's
    secure credential store, not in the JSON memory file.
-   Filesystem and command execution must be allowlisted and scoped.
-   Destructive operations require explicit approval.

### NFR-02 --- Reliability

-   A malformed schedule must not crash the entire agent.
-   Scheduler state must survive application restarts.
-   Repeated scheduler ticks must not cause duplicate execution of the
    same occurrence.
-   The system should use an execution identifier/idempotency key for
    each scheduled occurrence.

### NFR-03 --- Performance

-   Typed command submission should feel responsive.
-   Local operations should avoid unnecessary cloud calls.
-   Long-running tasks should run in the background and expose
    progress/status.

### NFR-04 --- Privacy

-   Local profile and schedule data remain on the laptop by default.
-   The user should know when a request is sent to a cloud AI provider.
-   Only the minimum context needed for a request should be sent
    externally.
-   Logs should be locally stored and clearable.

### NFR-05 --- Maintainability

-   Frontend, backend, scheduler, storage, AI provider, and tools should
    be separate modules.
-   Components should communicate through documented interfaces.
-   Automated tests should cover scheduling, approval, JSON persistence,
    and tool validation.

### NFR-06 --- Extensibility

-   A future vector store can be added behind a memory interface.
-   A future database can replace JSON storage without rewriting the
    agent planner.
-   New integrations should be added as tools rather than embedded into
    the core orchestration logic.

------------------------------------------------------------------------

## 6. Proposed Architecture

``` mermaid
flowchart TD
    U[User: Voice or Text] --> UI[Frontend: Local Dashboard / Popup]
    UI --> API[Local Backend API]
    API --> ORCH[Agent Orchestrator]
    ORCH --> LLM[AI Provider Adapter]
    ORCH --> PLAN[Structured Action Plan]
    PLAN --> APPROVAL[Approval Manager]
    APPROVAL -->|Approved| TOOLS[Registered Tool Runner]
    APPROVAL -->|Rejected| RESULT[Task Result]
    TOOLS --> LOCAL[Local Tools: Reminders / Files / Git]
    TOOLS --> ONLINE[Online Integrations: Calendar / GitHub]
    LOCAL --> RESULT
    ONLINE --> RESULT
    SCHED[Scheduler] --> STORE[(Local JSON Store)]
    STORE --> SCHED
    SCHED --> API
    API --> RESULT
    RESULT --> UI
    UI --> TTS[Text-to-Speech]
```

### 6.1 Frontend

Responsibilities: - Capture typed commands and microphone input. -
Display recognized text. - Show proposed plans and approval controls. -
Display schedules, pending tasks, notifications, and results. - Play
spoken responses when voice output is enabled.

### 6.2 Backend / agent service

Responsibilities: - Receive frontend requests. - Manage conversation
state for the active interaction. - Interpret commands and request
clarification when needed. - Build structured plans. - Enforce approval
and permission rules. - Dispatch registered tools. - Return structured
results.

### 6.3 Scheduler

Responsibilities: - Load active schedules from local storage. -
Calculate upcoming occurrences using the configured timezone. - Trigger
due workflows. - Track each occurrence to prevent duplicate execution. -
Apply a defined missed-run policy after restart or downtime.

The scheduler should be a backend module or worker, not frontend-only
JavaScript. A browser tab being closed must not silently stop all
scheduling.

### 6.4 Local storage

Use a versioned JSON file for the prototype. Keep storage access behind
a `StorageProvider` interface so it can later be replaced by SQLite or
another database if the requirements grow.

Recommended separation: - `agent-data.json`: profile, preferences,
schedule definitions. - `execution-log.jsonl`: append-only execution
events, with retention/clear controls. - `.env` or OS credential
storage: secrets and API keys; never commit these files.

### 6.5 AI provider adapter

The orchestration layer should depend on a provider interface rather
than a single model vendor. The first prototype can use one cloud model
or a local model, but the provider should return structured tool calls
or a validated intent---not unrestricted code.

### 6.6 Future vector memory

A vector database is not required for v0.1. Add it only when the agent
needs semantic retrieval over a meaningful amount of personal notes or
historical context. Basic profile settings and schedules are structured
data and belong in JSON, not a vector database.

------------------------------------------------------------------------

## 7. Suggested Technology Direction

These are initial recommendations, not irreversible decisions.

  -----------------------------------------------------------------------
  Layer                               Initial direction
  ----------------------------------- -----------------------------------
  Frontend                            React + Vite

  Backend                             Node.js

  Backend API                         Fastify or a small HTTP server

  Language                            JavaScript initially; TypeScript is
                                      an option for stronger contracts

  Local storage                       JSON files with schema validation

  Scheduling                          Node scheduler/worker with
                                      persisted schedule definitions

  Speech-to-text                      Pluggable STT adapter; local
                                      Whisper-compatible option or cloud
                                      STT

  Text-to-speech                      Pluggable TTS adapter; OS or local
                                      TTS initially

  AI reasoning                        Provider adapter with structured
                                      tool calling

  Desktop packaging                   Start with local web UI; evaluate
                                      Electron or Tauri after the
                                      workflow works

  Mobile                              Later companion app; reuse backend
                                      API and task protocol
  -----------------------------------------------------------------------

**Not included:** Clerk, user authentication, Neon, Prisma, or a hosted
database in the initial personal prototype.

------------------------------------------------------------------------

## 8. Data Model

The initial JSON file should contain only structured, durable
configuration.

### Schedule object

``` json
{
  "id": "schedule_001",
  "type": "one_time_reminder",
  "title": "Drink water",
  "message": "Time to drink water",
  "runAt": "2026-12-07T20:00:00+05:30",
  "timezone": "Asia/Kolkata",
  "status": "active",
  "approvalPolicy": "approval_required",
  "createdAt": "2026-12-07T19:00:00+05:30"
}
```

For recurring schedules, add a recurrence rule, start date, optional end
date, and missed-run policy. Store timestamps with timezone context or
as ISO-8601 instants plus an explicit IANA timezone.

### Execution object

Execution records may initially live in JSON Lines format rather than
the main configuration file.

Fields: - `executionId` - `scheduleId` (optional) - `occurrenceKey` (for
duplicate prevention) - `toolName` - `status` - `startedAt` -
`finishedAt` - `resultSummary` - `errorCode` (optional)

------------------------------------------------------------------------

## 9. Approval and Permission Policy

Default policy for the prototype:

  Operation                               Default
  --------------------------------------- -----------------------
  Parse a command                         No approval
  Read the agent's own schedule list      No approval
  Create or change a reminder             Approval
  Cancel a reminder                       Approval
  Read an explicitly allowed local file   Permission-based
  Modify or delete a file                 Approval
  Inspect Git status                      Permission-based
  Create a Git commit                     Approval
  Push to a remote repository             Separate approval
  Send a message or email                 Approval
  Run an arbitrary shell command          Not supported in v0.1

Approval must be bound to the exact action and parameters shown to the
user. If any parameter changes, approval is invalidated.

------------------------------------------------------------------------

## 10. Error Handling and Edge Cases

The prototype must handle:

-   Speech recognition returns empty or low-confidence text.
-   The request is ambiguous or missing a date/time.
-   The requested time is in the past.
-   The laptop is asleep, shut down, or the agent is not running.
-   The JSON file is missing, malformed, or unwritable.
-   The AI provider is unavailable or returns invalid structured output.
-   The user rejects an action.
-   A tool fails after approval.
-   A scheduled occurrence is triggered more than once.
-   The system clock or timezone changes.

For reminders, the initial missed-run policy should be explicit.
Recommended prototype behavior: on restart, show overdue reminders and
ask whether to fire or dismiss them rather than silently firing a large
backlog.

------------------------------------------------------------------------

## 11. Prototype User Interface

The initial interface should be deliberately small:

1.  **Assistant panel:** command input, microphone control, recognized
    text, response.
2.  **Approval popup/panel:** proposed action, parameters, Approve and
    Reject.
3.  **Schedules panel:** upcoming, active, paused, and completed
    reminders.
4.  **Activity panel:** recent execution results and failures.
5.  **Settings panel:** display name, timezone, speech preferences, and
    data-file location.

Avoid building a complex dashboard before the core command-to-action
workflow is proven.

------------------------------------------------------------------------

## 12. Prototype Milestones

### Milestone 1 --- Local foundation

-   Create frontend and backend projects.
-   Establish local frontend-to-backend communication.
-   Add health/status endpoint.
-   Add JSON storage provider and schema validation.

**Done when:** the frontend can read and update basic settings through
the backend.

### Milestone 2 --- Text command and reminder

-   Accept a typed command.
-   Parse reminder intent and time.
-   Ask for clarification if needed.
-   Display the proposed reminder.
-   Save after approval.

**Done when:** "Remind me at 8 PM to drink water" creates a validated
local schedule after approval.

### Milestone 3 --- Scheduler and notification

-   Load schedules at startup.
-   Trigger due reminders.
-   Prevent duplicate firing.
-   Show a desktop/browser notification and activity result.

**Done when:** an approved reminder fires once at the intended time
while the agent service is running.

### Milestone 4 --- Voice

-   Add speech-to-text.
-   Add text-to-speech.
-   Keep typed interaction as a fallback.

**Done when:** the user can speak a reminder command and review the
recognized request before approving it.

### Milestone 5 --- First real integration

Choose one integration, preferably a low-risk read-only capability
first. Add its tool schema, permission rules, approval behavior, and
tests before expanding.

------------------------------------------------------------------------

## 13. Testing Requirements

Minimum tests:

-   JSON file creation, reading, validation, and corrupted-file
    handling.
-   Schedule parsing and timezone conversion.
-   One-time and recurring schedule calculation.
-   Missed-run behavior.
-   Duplicate occurrence prevention.
-   Approval accepted/rejected/expired behavior.
-   Tool input validation and permission enforcement.
-   AI output that is malformed or references an unknown tool.
-   Backend restart and schedule recovery.
-   Frontend display of pending, successful, and failed tasks.

Manual acceptance test:

1.  Start the local agent.
2.  Enter "Remind me at \[a near-future time\] to test the agent."
3.  Confirm the proposed time and timezone.
4.  Reject once and verify that no reminder is created.
5.  Repeat and approve.
6.  Verify the schedule appears in the list.
7.  Wait for the trigger and verify exactly one notification and a
    successful activity record.
8.  Restart the agent and verify that schedule data remains available.

------------------------------------------------------------------------

## 14. Risks and Open Decisions

  -----------------------------------------------------------------------
  Topic                   Initial recommendation  Revisit when
  ----------------------- ----------------------- -----------------------
  Desktop shell           Local web UI first      Background operation or
                                                  system tray is needed

  Mobile access           Defer native app        Laptop workflow is
                                                  stable

  AI provider             One provider behind an  Cost, privacy, or
                          adapter                 latency requires
                                                  local/cloud routing

  JSON storage            Versioned JSON + JSONL  Concurrent writes or
                          log                     data volume become
                                                  difficult

  Vector memory           Defer                   Semantic retrieval over
                                                  notes/history is needed

  Wake word               Defer; start with       Basic voice flow is
                          push-to-talk            reliable

  Remote commands         Defer                   Secure device pairing
                                                  and transport are
                                                  designed
  -----------------------------------------------------------------------

Key questions to settle before implementation: - Should the first
frontend be a browser-based local dashboard or a desktop application? -
Which speech-to-text and text-to-speech providers should the prototype
use? - Should reminders use native Windows notifications, in-app
notifications, or both? - Which first real integration should follow
reminders: calendar or GitHub?

------------------------------------------------------------------------

## 15. Definition of Done for v0.1

The prototype is complete when:

-   It runs locally on the user's Windows laptop.
-   It accepts typed commands and can optionally accept voice input.
-   It can interpret, preview, and obtain approval for a reminder.
-   It stores profile/preferences and schedules in a local JSON file.
-   It triggers a reminder through a background scheduler.
-   It shows accurate success, rejection, and failure states.
-   It recovers schedules after an application restart.
-   It does not require user login, a hosted database, or a vector
    database.
-   Its modules are separated enough to add integrations and alternative
    storage later.

------------------------------------------------------------------------

## 16. Glossary

-   **Agent:** The backend system that interprets requests, plans
    actions, and invokes tools.
-   **Tool:** A registered capability such as creating a reminder or
    reading Git status.
-   **Scheduler:** The component that determines when a saved task
    becomes due.
-   **Approval:** Explicit user authorization for one specific proposed
    action.
-   **Local-first:** Data and execution remain on the user's device by
    default.
-   **Vector database:** A store used for similarity-based retrieval;
    optional and unnecessary for the first prototype.
-   **Idempotency:** A guarantee that repeating the same scheduled
    trigger does not duplicate its effect.

------------------------------------------------------------------------

**Document note:** This is the initial SRS baseline. Additional Markdown
files supplied by the user should be reviewed and reconciled with this
document before implementation. Conflicts should be recorded as explicit
decisions rather than silently assumed.
