import React, { useEffect, useState, useCallback } from 'react';
import {
  Sparkles,
  Bell,
  PlusCircle,
  GitCompare,
  PackageCheck,
  LayoutGrid,
  Activity,
  Settings,
  X,
  Radio,
  CheckCheck,
} from 'lucide-react';
import { api } from './api';
import type {
  AgentLogRecord,
  DashboardStats,
  ItemRecord,
  MatchRecord,
  NotificationRecord,
  VenueMeta,
  VenueType,
} from './types';
import { VenueMap } from './components/VenueMap';
import { AgentPipelinePanel } from './components/AgentPipelinePanel';
import { SubmitItemView } from './components/SubmitItemView';
import { MatchesVerificationView } from './components/MatchesVerificationView';
import { RecoveryHubView } from './components/RecoveryHubView';
import { RegistryView } from './components/RegistryView';

type Tab = 'overview' | 'submit' | 'matches' | 'recovery' | 'registry' | 'logs';

export function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [venues, setVenues] = useState<Record<VenueType, VenueMeta> | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedVenue, setSelectedVenue] = useState<VenueType>('campus');
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [logs, setLogs] = useState<AgentLogRecord[]>([]);

  const [sseConnected, setSseConnected] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [geminiInput, setGeminiInput] = useState('');

  const refreshAll = useCallback(async () => {
    const [metaRes, statsRes, itemsRes, matchesRes, notifRes, logsRes] = await Promise.all([
      api.getMeta(),
      api.getStats(),
      api.getItems(),
      api.getMatches(),
      api.getNotifications(),
      api.getAgentLogs(),
    ]);
    setVenues(metaRes.venues);
    setCategories(metaRes.categories);
    setGeminiConfigured(metaRes.geminiConfigured);
    setStats(statsRes);
    setItems(itemsRes);
    setMatches(matchesRes);
    setNotifications(notifRes);
    setLogs(logsRes);
  }, []);

  useEffect(() => {
    refreshAll().catch(console.error);

    const es = new EventSource('/api/events');
    es.addEventListener('connected', () => setSseConnected(true));
    es.addEventListener('agent_log', (e) => {
      try {
        const entry = JSON.parse(e.data) as AgentLogRecord;
        setLogs((prev) => [entry, ...prev.slice(0, 99)]);
      } catch {
        // ignore parse error
      }
    });
    es.addEventListener('notification', (e) => {
      try {
        const notif = JSON.parse(e.data) as NotificationRecord;
        setNotifications((prev) => [notif, ...prev]);
        api.getStats().then(setStats).catch(() => {});
      } catch {
        // ignore
      }
    });
    es.addEventListener('match_created', () => {
      refreshAll().catch(() => {});
    });
    es.addEventListener('match_updated', () => {
      refreshAll().catch(() => {});
    });
    es.addEventListener('recovery_completed', () => {
      refreshAll().catch(() => {});
    });
    es.onerror = () => setSseConnected(false);

    return () => es.close();
  }, [refreshAll]);

  const handleOpenNotifications = async () => {
    setNotifOpen((o) => !o);
    if (stats && stats.unreadNotifications > 0) {
      await api.markNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: 1 })));
      setStats((s) => (s ? { ...s, unreadNotifications: 0 } : s));
    }
  };

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.setGeminiKey(geminiInput);
    setGeminiConfigured(res.geminiConfigured);
    setSettingsOpen(false);
  };

  const navTabs: Array<{ id: Tab; label: string; icon: React.ComponentType<any>; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: Sparkles },
    { id: 'submit', label: 'Report Lost / Found', icon: PlusCircle },
    { id: 'matches', label: 'Matches & Verification', icon: GitCompare, badge: stats?.activeMatches },
    {
      id: 'recovery',
      label: 'Recovery Handoff',
      icon: PackageCheck,
      badge: matches.filter((m) => m.recovery && m.recovery.status !== 'COMPLETED').length || undefined,
    },
    { id: 'registry', label: 'Registry', icon: LayoutGrid },
    { id: 'logs', label: 'Agent Trace', icon: Activity },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/20">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">ReclaimAI</h1>
              <p className="text-[11px] text-slate-400">Agentic Multimodal Lost &amp; Found Platform</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium sm:inline-flex ${
                sseConnected
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              <Radio className="h-3 w-3" />
              {sseConnected ? 'Live Agent Stream' : 'Connecting...'}
            </span>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-white"
            >
              <Settings className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden md:inline">
                {geminiConfigured ? 'Gemini 2.5 Flash Active' : 'Local Multimodal AI'}
              </span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={handleOpenNotifications}
                className="relative rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:border-slate-700 hover:text-white"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {(stats?.unreadNotifications ?? 0) > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {stats!.unreadNotifications}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl sm:w-96">
                  <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <CheckCheck className="h-3.5 w-3.5 text-indigo-400" />
                      NotificationAgent Alerts
                    </span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-white">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="max-h-80 divide-y divide-slate-800/80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-400">No alerts yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="space-y-1 p-3.5 text-xs hover:bg-slate-800/40">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                              {n.channel}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {new Date(n.createdAt).toLocaleTimeString()}
                            </span>
                          </div>
                          <div className="font-semibold text-white">{n.title}</div>
                          <p className="text-slate-400">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow shadow-indigo-600/25'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
                {t.badge ? (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-800 text-indigo-300'
                    }`}
                  >
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* KPI Strip */}
        {stats && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: 'Open Lost Reports', value: stats.lostOpen, accent: 'text-rose-400' },
              { label: 'Open Found Items', value: stats.foundOpen, accent: 'text-emerald-400' },
              { label: 'Autonomous Matches', value: stats.activeMatches, accent: 'text-indigo-400' },
              { label: 'Ownership Verified', value: stats.verifiedCount, accent: 'text-amber-400' },
              { label: 'Items Recovered', value: stats.recoveredCount, accent: 'text-cyan-400' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3"
              >
                <div className="text-[11px] font-medium text-slate-400">{kpi.label}</div>
                <div className={`mt-1 text-2xl font-bold ${kpi.accent}`}>{kpi.value}</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'overview' && venues && (
          <div className="space-y-6">
            <AgentPipelinePanel logs={logs} compact />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(Object.keys(venues) as VenueType[]).map((vt) => (
                  <button
                    key={vt}
                    type="button"
                    onClick={() => setSelectedVenue(vt)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      selectedVenue === vt
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {venues[vt].label}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab('submit')}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  + Report Lost / Found
                </button>
                <button
                  type="button"
                  onClick={() => setTab('matches')}
                  className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
                >
                  Review Matches ({matches.length})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <VenueMap venue={venues[selectedVenue]} items={items} matches={matches} />
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
                <h3 className="mb-3 text-sm font-semibold text-white">Recent Autonomous Actions</h3>
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                  {logs.slice(0, 12).map((l) => (
                    <div key={l.id} className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-indigo-300">{l.agentName}</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(l.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-300">{l.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'submit' && venues && (
          <SubmitItemView
            venues={venues}
            categories={categories}
            onSubmitted={async (res) => {
              await refreshAll();
              if (res.matches.length > 0) {
                setTab('matches');
              }
            }}
          />
        )}

        {tab === 'matches' && (
          <MatchesVerificationView
            matches={matches}
            onRefresh={refreshAll}
            onGoToRecovery={() => setTab('recovery')}
          />
        )}

        {tab === 'recovery' && <RecoveryHubView matches={matches} onRefresh={refreshAll} />}

        {tab === 'registry' && <RegistryView items={items} />}

        {tab === 'logs' && <AgentPipelinePanel logs={logs} />}
      </main>

      {/* Optional Gemini API Key Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveGeminiKey}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">AI Engine Settings</h3>
              <button type="button" onClick={() => setSettingsOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              ReclaimAI runs 100% locally out-of-the-box with built-in image pixel/color histogram analysis, spatial-temporal scoring, and semantic verification. Optionally connect a Google Gemini API key to augment vision &amp; verification with <code className="text-indigo-300">gemini-2.5-flash</code>.
            </p>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Gemini API Key (optional)</label>
              <input
                type="password"
                value={geminiInput}
                onChange={(e) => setGeminiInput(e.target.value)}
                placeholder={geminiConfigured ? '•••••••• (configured — enter new key or leave blank to clear)' : 'AIza...'}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Save Configuration
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default App;
