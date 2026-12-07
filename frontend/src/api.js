/**
 * Responsibility: Thin fetch client for the local agent API; surfaces backend error codes to the UI.
 */
async function request(method, path, body) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message ?? `Request failed (${response.status})`);
  }
  return data;
}

export const api = {
  health: () => request('GET', '/health'),
  settings: () => request('GET', '/api/settings'),
  saveSettings: (patch) => request('PUT', '/api/settings', patch),
  command: (command) => request('POST', '/api/commands', { command }),
  approve: (approvalId, plan) => request('POST', `/api/approvals/${approvalId}/approve`, { plan }),
  reject: (approvalId) => request('POST', `/api/approvals/${approvalId}/reject`),
  schedules: () => request('GET', '/api/schedules'),
  dismiss: (id) => request('POST', `/api/schedules/${id}/dismiss`),
  activity: () => request('GET', '/api/activity?limit=30'),
  dictationHealth: () => request('GET', '/api/dictation/health'),
  transcribe: async (wavBlob) => {
    const response = await fetch('/api/dictation/transcribe', {
      method: 'POST',
      headers: { 'content-type': 'audio/wav' },
      body: wavBlob,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(data?.error?.message ?? `Transcription failed (${response.status})`);
      err.code = data?.error?.code;
      throw err;
    }
    return data;
  },
};
