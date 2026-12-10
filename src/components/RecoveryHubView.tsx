import React, { useState } from 'react';
import { PackageCheck, QrCode, Calendar, CheckCircle2, MapPin, KeyRound } from 'lucide-react';
import { api } from '../api';
import type { MatchRecord } from '../types';

interface Props {
  matches: MatchRecord[];
  onRefresh: () => Promise<void>;
}

const DeterministicQrGrid: React.FC<{ token: string }> = ({ token }) => {
  // Deterministic 9x9 visual pass matrix derived from qrToken string
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = 0; i < 81; i++) {
    const bit = ((hash >>> (i % 24)) ^ (i * 7 + token.charCodeAt(i % token.length))) & 1;
    cells.push(bit === 1);
  }
  return (
    <div className="grid grid-cols-9 gap-0.5 rounded-lg bg-white p-2">
      {cells.map((filled, idx) => (
        <div key={idx} className={`h-2 w-2 ${filled ? 'bg-slate-950' : 'bg-slate-200'}`} />
      ))}
    </div>
  );
};

export const RecoveryHubView: React.FC<Props> = ({ matches, onRefresh }) => {
  const recoveryMatches = matches.filter((m) => m.recovery);
  const [slotMap, setSlotMap] = useState<Record<string, string>>({});
  const [pinMap, setPinMap] = useState<Record<string, string>>({});
  const [errorMap, setErrorMap] = useState<Record<string, string>>({});

  const handleSchedule = async (recId: string) => {
    const slot = slotMap[recId] || 'Today, 4:00 PM – 5:00 PM';
    await api.scheduleRecovery(recId, slot);
    await onRefresh();
  };

  const handleComplete = async (recId: string) => {
    setErrorMap((prev) => ({ ...prev, [recId]: '' }));
    try {
      await api.completeRecovery(recId, pinMap[recId] || '');
      await onRefresh();
    } catch (err: any) {
      setErrorMap((prev) => ({ ...prev, [recId]: err.message }));
    }
  };

  if (!recoveryMatches.length) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center">
        <PackageCheck className="mx-auto h-8 w-8 text-emerald-400" />
        <h3 className="mt-3 text-base font-semibold text-white">No Recovery Passes Issued Yet</h3>
        <p className="mt-1 text-xs text-slate-400">
          Verify ownership on a potential match in the &ldquo;Matches &amp; Verification&rdquo; tab to generate a Recovery Handoff Pass.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {recoveryMatches.map((m) => {
        const rec = m.recovery!;
        const isDone = rec.status === 'COMPLETED';
        return (
          <div
            key={rec.id}
            className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isDone
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : rec.status === 'SCHEDULED'
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-3 w-3" /> : <QrCode className="h-3 w-3" />}
                    {rec.status.replace(/_/g, ' ')}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-white">{m.foundItem.title}</h3>
                  <p className="text-xs text-slate-400">
                    Owner: {m.lostItem.reporterName} • Finder: {m.foundItem.reporterName}
                  </p>
                </div>
                <DeterministicQrGrid token={rec.qrToken} />
              </div>

              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Recovery Handoff PIN</span>
                  <span className="font-mono text-base font-bold tracking-widest text-emerald-300">
                    {rec.handoffCode}
                  </span>
                </div>
                <div className="mt-2 flex items-start gap-2 text-slate-300">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
                  <span>{rec.pickupLocation}</span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">{rec.pickupInstructions}</p>
                {rec.scheduledSlot && (
                  <div className="mt-2 flex items-center gap-1.5 text-indigo-300">
                    <Calendar className="h-3.5 w-3.5" />
                    Scheduled Pickup: {rec.scheduledSlot}
                  </div>
                )}
              </div>
            </div>

            {!isDone ? (
              <div className="mt-4 space-y-3 border-t border-slate-800 pt-4">
                <div className="flex gap-2">
                  <select
                    value={slotMap[rec.id] || 'Today, 4:00 PM – 5:00 PM'}
                    onChange={(e) => setSlotMap((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option>Today, 2:00 PM – 3:00 PM</option>
                    <option>Today, 4:00 PM – 5:00 PM</option>
                    <option>Tomorrow, 10:00 AM – 11:00 AM</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleSchedule(rec.id)}
                    className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
                  >
                    Schedule Pickup
                  </button>
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                    <input
                      value={pinMap[rec.id] || ''}
                      onChange={(e) => setPinMap((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                      placeholder={`Enter PIN (${rec.handoffCode}) to confirm`}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-8 pr-3 text-xs uppercase text-white placeholder-slate-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleComplete(rec.id)}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    Complete Handoff
                  </button>
                </div>

                {errorMap[rec.id] && (
                  <p className="text-xs text-rose-400">{errorMap[rec.id]}</p>
                )}
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                Returned to {m.lostItem.reporterName} on{' '}
                {rec.completedAt ? new Date(rec.completedAt).toLocaleString() : 'just now'}.
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
