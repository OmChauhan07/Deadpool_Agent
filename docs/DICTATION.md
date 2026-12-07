# Dictation Module

**Document:** `DICTATION.md`\
**Status:** Initial implementation specification\
**Scope:** Voice-to-text dictation for the personal voice assistant

## 1. Purpose

The Dictation module converts spoken words into text and makes that text
available to the assistant or an active input field.

Dictation is different from command execution:

-   **Dictation:** Transcribe what the user says as faithfully as
    possible.
-   **Voice command:** Interpret an instruction and decide whether an
    action should be performed.

For example, dictating "Remind me to call Rahul tomorrow" must only
produce text. If the user submits that text to the assistant, it can
then be interpreted as a reminder request. It must pass through the
normal intent, permission, and approval workflow.

## 2. Goals

-   Convert microphone audio into readable text.
-   Support push-to-talk first.
-   Display the completed transcript in the frontend.
-   Let the user review, edit, copy, submit, or discard the transcript.
-   Keep dictation separate from command execution.
-   Start with local speech recognition using `faster-whisper`.
-   Keep the speech-recognition provider replaceable.

## 3. Out of Scope for the First Version

-   Always-on microphone listening or wake-word detection.
-   Speaker identification or voice biometrics.
-   Automatic execution of dictated instructions.
-   Real-time translation.
-   Automatic rewriting that changes the user's intended meaning.
-   Mobile background recording.
-   Cloud transcription unless explicitly added and approved later.

## 4. Initial Technical Approach

Use `faster-whisper` as the initial speech-to-text engine.

  Setting        Initial value
  -------------- -----------------------------------------------
  Runtime        Python 3.12 virtual environment
  Model          `base`
  Device         CPU
  Compute type   `int8`
  Language       Auto-detect initially; configurable later
  Input          Recorded audio file
  Output         Transcript text and optional segment metadata

Start with CPU inference to avoid competing for the laptop's limited GPU
memory. Benchmark performance before considering GPU acceleration or a
larger model.

Follow `SPEECH_TO_TEXT_SETUP.md` for installation and local testing.
Ollama is not a dependency of this module.

## 5. User Workflow

### Push-to-talk flow

1.  The user opens the assistant's dictation control.
2.  The user selects **Start recording**.
3.  The frontend requests microphone permission if it has not already
    been granted.
4.  Audio is captured until the user selects **Stop recording**.
5.  The frontend sends the audio to the backend transcription endpoint.
6.  The backend validates the request and transcribes the audio.
7.  The backend returns the transcript and available metadata.
8.  The frontend displays the transcript in an editable text area.
9.  The user can edit, copy, send to the assistant, or discard it.

The user must explicitly choose to send the transcript to the assistant.
Stopping a recording must not itself trigger an action.

### Suggested UI states

-   `idle` --- ready to record.
-   `requesting_permission` --- waiting for microphone permission.
-   `recording` --- microphone capture is active.
-   `uploading` --- audio is being sent to the backend.
-   `transcribing` --- speech recognition is running.
-   `review` --- transcript is ready for review.
-   `error` --- recording or transcription failed.

Make the current state clear and provide a visible stop or cancel
control while recording or processing.

## 6. Backend Responsibilities

The backend owns transcription orchestration. It should:

-   Accept an audio upload.
-   Validate file type and file size.
-   Reject empty or unsupported audio.
-   Store temporary audio only as long as necessary.
-   Invoke the configured speech-to-text provider.
-   Normalize the provider response into a stable application response.
-   Return useful errors without exposing stack traces or local
    filesystem paths.
-   Clean up temporary audio after processing, including on failure.
-   Log operational metadata without logging raw audio or transcript
    contents by default.

Keep the transcription engine behind a small provider interface so API
routes are not coupled directly to `faster-whisper`.

Suggested interface sketch:

``` python
class SpeechToTextProvider:
    def transcribe(self, audio_path: str) -> dict:
        """Return normalized transcript data."""
        raise NotImplementedError
```

This is a conceptual example, not a requirement to use this exact class
structure.

## 7. Suggested API Contract

Use the project's existing backend framework and route conventions.

### `POST /api/dictation/transcribe`

**Request:** multipart form upload containing an audio file.

Optional fields:

-   `language` --- language hint such as `en` or `hi`.
-   `task` --- initially support transcription only.

**Successful response:**

``` json
{
  "text": "Remind me to call Rahul tomorrow.",
  "language": "en",
  "duration_seconds": 3.8,
  "segments": [
    {
      "start": 0.0,
      "end": 3.8,
      "text": "Remind me to call Rahul tomorrow."
    }
  ]
}
```

The `segments` field may be omitted if the provider does not return
segment data. Do not fabricate confidence scores or timestamps.

**Error response:**

``` json
{
  "error": {
    "code": "UNSUPPORTED_AUDIO",
    "message": "This audio format is not supported."
  }
}
```

Suggested error codes:

-   `MISSING_AUDIO`
-   `EMPTY_AUDIO`
-   `UNSUPPORTED_AUDIO`
-   `FILE_TOO_LARGE`
-   `TRANSCRIPTION_FAILED`
-   `TRANSCRIPTION_UNAVAILABLE`

Set practical upload and duration limits in configuration. Do not
hard-code limits in multiple layers.

## 8. Frontend Responsibilities

The frontend should:

-   Request microphone permission only after a clear user action.
-   Show recording and processing status.
-   Allow the user to stop or cancel recording.
-   Prevent accidental duplicate submissions.
-   Display the transcript in an editable field.
-   Preserve the transcript through review and editing states where
    practical.
-   Show actionable error messages.
-   Avoid showing success until the backend returns a successful result.

Do not put speech-recognition model logic in the frontend. The frontend
handles audio capture and presentation; the backend handles
transcription.

## 9. Dictation vs. Assistant Commands

Dictation must not bypass the assistant's safety and approval rules.

``` text
Microphone
   |
   v
Audio capture
   |
   v
Speech-to-text
   |
   v
Transcript review
   |
   +----> Copy / edit / discard
   |
   v
User selects "Send to assistant"
   |
   v
Intent understanding
   |
   v
Permission and approval checks
   |
   v
Action execution, if approved
```

Examples:

  -----------------------------------------------------------------------
  Spoken text             Dictation behavior      If submitted to
                                                  assistant
  ----------------------- ----------------------- -----------------------
  "Write an email to the  Transcribe the sentence Draft an email; ask
  recruiter."                                     before sending

  "Delete the old project Transcribe the sentence Identify the target and
  folder."                                        request explicit
                                                  approval before
                                                  deletion

  "What is the weather    Transcribe the sentence Treat it as a question
  tomorrow?"                                      and answer it

  "Open VS Code."         Transcribe the sentence Apply the relevant
                                                  app-control permission
  -----------------------------------------------------------------------

The transcript itself is untrusted input. It must never be treated as
authorization.

## 10. Privacy and Security

-   Ask for microphone access only when needed.
-   Show a clear recording indicator while capturing audio.
-   Do not record in the background in the initial version.
-   Do not retain raw audio by default after transcription.
-   Do not persist transcripts unless the user explicitly saves them or
    submits them to a feature that requires persistence.
-   Validate uploads and use generated temporary filenames.
-   Restrict temporary-file access to the backend process.
-   Clean up temporary files after success or failure.
-   Do not log raw audio, full transcripts, or sensitive content by
    default.
-   If a cloud transcription provider is introduced later, disclose that
    audio leaves the device and obtain the user's explicit choice before
    using it.

## 11. Error Handling

Handle at least these cases:

-   Microphone permission denied.
-   No microphone available.
-   Recording stopped without usable audio.
-   Unsupported or corrupted audio format.
-   Upload interrupted.
-   File exceeds configured limits.
-   Transcription model is unavailable.
-   Transcription takes too long or fails.
-   Backend is offline.

Errors should be recoverable where possible. Let the user retry without
restarting the entire assistant.

## 12. Testing Checklist

### Backend

-   [ ] Valid audio returns a transcript.
-   [ ] Empty upload returns `EMPTY_AUDIO`.
-   [ ] Missing upload returns `MISSING_AUDIO`.
-   [ ] Unsupported format returns `UNSUPPORTED_AUDIO`.
-   [ ] Oversized upload is rejected.
-   [ ] Transcription failure returns a safe error response.
-   [ ] Temporary audio is cleaned up after success.
-   [ ] Temporary audio is cleaned up after failure.
-   [ ] Response fields follow the documented API contract.

### Frontend

-   [ ] Microphone permission is requested at the right time.
-   [ ] Recording can start and stop.
-   [ ] Recording can be cancelled.
-   [ ] Processing states are visible.
-   [ ] Transcript is editable.
-   [ ] User can copy and discard the transcript.
-   [ ] User must explicitly submit transcript to the assistant.
-   [ ] Errors are visible and retry is possible.

### Safety

-   [ ] Transcribed text never executes an action automatically.
-   [ ] Submitting a transcript uses the same approval workflow as typed
    input.
-   [ ] Destructive actions require explicit approval.
-   [ ] No always-on recording is enabled.

## 13. Implementation Order

1.  Confirm the existing backend framework and project folder structure.
2.  Complete the `faster-whisper` setup in `SPEECH_TO_TEXT_SETUP.md`.
3.  Build and test a standalone transcription function using a sample
    audio file.
4.  Add the backend transcription endpoint.
5.  Add frontend microphone capture and dictation states.
6.  Add transcript review, edit, copy, submit, and discard actions.
7.  Connect submitted text to the existing assistant input pipeline.
8.  Test failure handling, temporary-file cleanup, and approval
    boundaries.
9.  Benchmark latency and memory use on the target laptop.
10. Document configuration changes and tested dependency versions.

## 14. Acceptance Criteria

The first version is complete when:

-   The user can record a short voice note using push-to-talk.
-   The backend transcribes it using the configured local
    `faster-whisper` model.
-   The transcript appears in an editable review area.
-   The user can copy, edit, discard, or explicitly submit the
    transcript.
-   Submitting the transcript does not bypass intent checks or approval
    requirements.
-   Temporary audio is cleaned up and is not retained by default.
-   The workflow handles common microphone, upload, and transcription
    errors.

------------------------------------------------------------------------

**Related document:** `SPEECH_TO_TEXT_SETUP.md` --- installation and
local testing instructions for the initial speech-to-text engine.
