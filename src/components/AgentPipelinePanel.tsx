import React from 'react';
import { Eye, GitCompare, ShieldCheck, BellRing, PackageCheck, Activity } from 'lucide-react';
import type { AgentLogRecord } from '../types';

interface Props {
  logs: AgentLogRecord[];
  compact?: boolean;
}

const AGENTS = [
  {
    name: 'IntakeVisionAgent',
    label: '1. Intake & Vision',
    desc: 'Extracts colors, category, brand & private clues',
    icon: Eye,
    color: 'text-sky-400 border-sky-500/30 bg-sky-500/10',
  },
  {
    name: 'MatchingAgent',
    label: '2. Spatial-Semantic Match',
    desc: 'Fuses visual, text, location & time scores',
    icon: GitCompare,
    color: 'text-indigo-400 border-indigo-500/30 bg-indigo-500/10',
  },
  {
    name: 'VerificationAgent',
    label: '3. Ownership Verifier',
    desc: 'Generates & grades non-leading Q&A checks',
    icon: ShieldCheck,
    color: 'text-amber-400 border-amber-500/30 bg-amber-500/10',
  },
  {
    name: 'NotificationAgent',
    label: '4. Alert Dispatcher',
    desc: 'Sends multi-channel IN_APP, EMAIL & SMS alerts',
    icon: BellRing,
    color: 'text-purple-400 border-purple-500/30 bg-purple-500/10',
  },
  {
    name: 'RecoveryAgent',
    label: '5. Recovery Handoff',
    desc: 'Issues PIN/QR pass & closes recovery loop',
    icon: PackageCheck,
    color: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
  },
];

export const AgentPipelinePanel: React.FC<Props> = ({ logs, compact = false }) => {
  const latestByAgent = new Map<string, AgentLogRecord>();
  for (const log of logs) {
    if (!latestByAgent.has(log.agentName)) {
      latestByAgent.set(log.agentName, log);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {AGENTS.map((ag) => {
          const Icon = ag.icon;
          const last = latestByAgent.get(ag.name);
          return (
            <div
              key={ag.name}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 transition hover:border-slate-700"
            >
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <div className={`inline-flex rounded-lg border p-2 ${ag.color}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  {last && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        last.status === 'WARNING'
                          ? 'bg-amber-500/20 text-amber-300'
                          : last.status === 'STARTED'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {last.status}
                    </span>
                  )}
                </div>
                <h4 className="text-xs font-semibold text-white">{ag.label}</h4>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{ag.desc}</p>
              </div>
              {last && (
                <p className="mt-2.5 line-clamp-2 border-t border-slate-800 pt-2 text-[11px] text-slate-300">
                  {last.message}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {!compact && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center gap-2">
            <Activity className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">Coordinated Agentic Execution Trace</h3>
          </div>
          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
            {logs.map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3.5 py-2.5 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-indigo-300">{log.agentName}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      {log.step}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        log.status === 'WARNING'
                          ? 'bg-amber-500/15 text-amber-300'
                          : log.status === 'STARTED'
                          ? 'bg-sky-500/15 text-sky-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <p className="text-slate-300">{log.message}</p>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-slate-500">
                  {new Date(log.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
