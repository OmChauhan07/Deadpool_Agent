/**
 * Responsibility: Local Ollama chat adapter that asks the model for JSON intent and validates it;
 * any failure (offline, timeout, bad JSON) is surfaced so the caller can fall back safely.
 */
import { AgentError } from '../result.js';
import { zoneMessage } from './zoneContext.js';

const SYSTEM_PROMPT = `You are the intent parser of a local personal assistant.
Return ONE JSON object and nothing else. Allowed intents:
- {"kind":"create_reminder","title":"...","message":"...","runAt":"<ISO-8601 with offset>","timezone":"<IANA>"}
- {"kind":"list_reminders"}
- {"kind":"cancel_reminder","scheduleId":"schedule_..."} or {"kind":"cancel_reminder","title":"..."}
- {"kind":"unsupported"}
If the time or subject is missing from the request, return {"status":"needs_clarification","question":"..."}.
Never invent capability outside reminder management. Resolve relative times using the supplied current local time.`;

export class OllamaProvider {
  constructor({ baseUrl, model, timeoutMs }) {
    this.name = `ollama:${model}`;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.model = model;
    this.timeoutMs = timeoutMs;
  }

  async interpretCommand({ command, timezone, now }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response;
    try {
      response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format: 'json',
          options: { temperature: 0 },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `${zoneMessage(timezone, now)}\n
Command: ${command}` },
          ],
        }),
      });
    } catch (err) {
      throw new AgentError('provider_unavailable', `Ollama is not reachable at ${this.baseUrl}: ${err.message}`, {
        status: 503,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) {
      throw new AgentError('provider_error', `Ollama returned HTTP ${response.status}.`, { status: 502 });
    }
    const body = await response.json().catch(() => null);
    const content = body?.message?.content;
    if (typeof content !== 'string') {
      throw new AgentError('invalid_model_output', 'Ollama response had no message content.', { status: 502 });
    }
    let parsed;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new AgentError('invalid_model_output', 'Model did not return valid JSON.', { status: 502 });
    }
    return { status: parsed.status ?? 'proposed', question: parsed.question, intent: parsed.intent ?? parsed };
  }
}
