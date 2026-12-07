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
};
