import type {
  AgentLogRecord,
  DashboardStats,
  ItemRecord,
  MatchRecord,
  NotificationRecord,
  VenueMeta,
  VenueType,
} from './types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getMeta: () =>
    jsonFetch<{ venues: Record<VenueType, VenueMeta>; categories: string[]; geminiConfigured: boolean }>('/api/meta'),
  getStats: () => jsonFetch<DashboardStats>('/api/stats'),
  getItems: (params?: { type?: string; venueType?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.type) sp.set('type', params.type);
    if (params?.venueType) sp.set('venueType', params.venueType);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return jsonFetch<ItemRecord[]>(`/api/items${qs ? `?${qs}` : ''}`);
  },
  submitItem: async (formData: FormData) => {
    const res = await fetch('/api/items', { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Submission failed');
    return data as { workflowId: string; item: ItemRecord; matches: MatchRecord[] };
  },
  getMatches: () => jsonFetch<MatchRecord[]>('/api/matches'),
  verifyMatch: (matchId: string, answers: Array<{ questionId: string; answer: string }>) =>
    jsonFetch<{ matchId: string; evaluation: any; attempts: number; recovery: any }>(`/api/matches/${matchId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    }),
  staffApproveMatch: (matchId: string) =>
    jsonFetch<{ recovery: any }>(`/api/matches/${matchId}/staff-approve`, { method: 'POST' }),
  scheduleRecovery: (recoveryId: string, scheduledSlot: string) =>
    jsonFetch<{ recovery: any }>(`/api/recoveries/${recoveryId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduledSlot }),
    }),
  completeRecovery: (recoveryId: string, pin: string) =>
    jsonFetch<{ recovery: any }>(`/api/recoveries/${recoveryId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    }),
  getNotifications: () => jsonFetch<NotificationRecord[]>('/api/notifications'),
  markNotificationsRead: () => jsonFetch<{ ok: boolean }>('/api/notifications/mark-read', { method: 'POST' }),
  getAgentLogs: () => jsonFetch<AgentLogRecord[]>('/api/agent-logs'),
  setGeminiKey: (apiKey: string) =>
    jsonFetch<{ ok: boolean; geminiConfigured: boolean }>('/api/settings/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    }),
};
