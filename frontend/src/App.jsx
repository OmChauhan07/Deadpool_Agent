/**
 * Responsibility: Single-page dashboard: typed or dictated command, plan approval, schedules and activity panels.
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Dictation from './Dictation.jsx';

function formatWhen(iso, timezone) {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function App() {
  const [health, setHealth] = useState(null);
  const [command, setCommand] = useState('');
  const [reply, setReply] = useState(null);
  const [submitted, setSubmitted] = useState(null);
  const [approval, setApproval] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [activity, setActivity] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [s, a, h] = await Promise.all([api.schedules(), api.activity(), api.health()]);
      setSchedules(s.schedules);
      setActivity(a.entries);
      setHealth(h);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [refresh]);

  // One planning path for typed and dictated text: a transcript is only untrusted input.
  async function planText(text) {
    setSubmitted(text);
    setError(null);
    setApproval(null);
    setBusy(true);
    try {
      const result = await api.command(text);
      setReply(result);
      if (result.approval) setApproval(result.approval);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    await planText(command);
  }

  async function decide(decision) {
    setBusy(true);
    setError(null);
    try {
      const result =
        decision === 'approve' ? await api.approve(approval.approvalId, approval.plan) : await api.reject(approval.approvalId);
      setReply({ status: result.status, executed: result.executed, results: result.results, message: result.message });
      setApproval(null);
      setCommand('');
      await refresh();
    } catch (err) {
      setError(err.message);
      setApproval(null);
    } finally {
      setBusy(false);
    }
  }

  const timezone = health?.timezone ?? 'Asia/Kolkata';

  return (
    <main className="app">
      <header>
        <h1>Deadpool Agent</h1>
        <span className={health ? 'pill ok' : 'pill bad'}>{health ? `online · ${health.provider}` : 'offline'}</span>
      </header>

      <section className="card">
        <h2>Command</h2>
        <form onSubmit={submit}>
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder='Try: "Remind me at 8 PM to drink water"'
            disabled={busy}
          />
          <button type="submit" disabled={busy || command.trim().length === 0}>
            Send
          </button>
        </form>
        {reply?.notice && <p className="notice">{reply.notice}</p>}
        {reply?.question && <p className="notice">Clarification: {reply.question}</p>}
        {reply?.message && <p className="notice">{reply.message}</p>}
        {reply?.status && !reply.question && !reply.message && (
          <p className={`notice status-${reply.status}`}>
            {reply.status === 'needs_clarification' ? 'Needs clarification' : `Status: ${reply.status}`}
          </p>
        )}
        {error && <p className="notice error">{error}</p>}
      </section>

      <Dictation onSendToAssistant={(text) => planText(text)} onDiscard={() => setError(null)} />

      {approval && (
        <section className="card approval">
          <h2>Approval required</h2>
          <p className="question">{submitted ?? approval.command}</p>
          <ol>
            {approval.plan.steps.map((step) => (
              <li key={step.id}>
                <strong>{step.toolName}</strong> — {step.summary}
                <dl>
                  {Object.entries(step.arguments).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{k === 'runAt' ? formatWhen(v, timezone) : String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
          <div className="actions">
            <button className="approve" onClick={() => decide('approve')} disabled={busy}>
              Approve
            </button>
            <button className="reject" onClick={() => decide('reject')} disabled={busy}>
              Reject
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <h2>Schedules</h2>
        {schedules.length === 0 && <p className="muted">No reminders yet.</p>}
        <ul className="list">
          {schedules.map((s) => (
            <li key={s.id}>
              <span className={`pill status-${s.status}`}>{s.status}</span>
              <strong>{s.title}</strong>
              <span className="muted">{formatWhen(s.runAt, s.timezone)}</span>
              {s.status === 'overdue' && (
                <button onClick={() => api.dismiss(s.id).then(refresh)}>Dismiss</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>Activity</h2>
        {activity.length === 0 && <p className="muted">Nothing yet.</p>}
        <ul className="list">
          {activity.map((entry) => (
            <li key={entry.executionId}>
              <span className={`pill status-${entry.status}`}>{entry.status}</span>
              <span>{entry.kind}</span>
              <span className="muted">{entry.resultSummary}</span>
              <span className="muted">{entry.finishedAt ? formatWhen(entry.finishedAt, timezone) : ''}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
