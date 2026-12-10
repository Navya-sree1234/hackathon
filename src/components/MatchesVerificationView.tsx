import React, { useState } from 'react';
import { ShieldCheck, AlertTriangle, CheckCircle2, MapPin, Clock, Sparkles, Loader2, ArrowRight } from 'lucide-react';
import { api } from '../api';
import type { MatchRecord } from '../types';

interface Props {
  matches: MatchRecord[];
  onRefresh: () => Promise<void>;
  onGoToRecovery: () => void;
}

export const MatchesVerificationView: React.FC<Props> = ({ matches, onRefresh, onGoToRecovery }) => {
  const [answerMap, setAnswerMap] = useState<Record<string, Record<string, string>>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, { error?: string; result?: any }>>({});

  const setAnswer = (matchId: string, qId: string, value: string) => {
    setAnswerMap((prev) => ({
      ...prev,
      [matchId]: {
        ...(prev[matchId] || {}),
        [qId]: value,
      },
    }));
  };

  const handleVerify = async (match: MatchRecord) => {
    if (!match.verification) return;
    setSubmittingId(match.id);
    setFeedbackMap((prev) => ({ ...prev, [match.id]: {} }));

    try {
      const answers = match.verification.questions.map((q) => ({
        questionId: q.id,
        answer: answerMap[match.id]?.[q.id] || '',
      }));
      const result = await api.verifyMatch(match.id, answers);
      setFeedbackMap((prev) => ({ ...prev, [match.id]: { result } }));
      await onRefresh();
    } catch (err: any) {
      setFeedbackMap((prev) => ({ ...prev, [match.id]: { error: err.message } }));
    } finally {
      setSubmittingId(null);
    }
  };

  const handleStaffApprove = async (matchId: string) => {
    setSubmittingId(matchId);
    try {
      await api.staffApproveMatch(matchId);
      await onRefresh();
    } finally {
      setSubmittingId(null);
    }
  };

  if (!matches.length) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center">
        <Sparkles className="mx-auto h-8 w-8 text-indigo-400" />
        <h3 className="mt-3 text-base font-semibold text-white">No Active Matches Yet</h3>
        <p className="mt-1 text-xs text-slate-400">
          Submit a Lost or Found report to trigger the autonomous MatchingAgent.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {matches.map((match) => {
        const ver = match.verification;
        const fb = feedbackMap[match.id];
        const isVerified = match.status === 'VERIFIED' || match.status === 'RECOVERED';
        const needsReview = match.status === 'NEEDS_REVIEW';

        return (
          <div
            key={match.id}
            className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 shadow-xl"
          >
            {/* Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/60 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-indigo-500/20 px-3 py-1 text-sm font-bold text-indigo-300 ring-1 ring-indigo-500/40">
                  {match.overallScore}% {match.tier}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isVerified
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : needsReview
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-sky-500/20 text-sky-300'
                  }`}
                >
                  {match.status.replace('_', ' ')}
                </span>
              </div>
              <span className="font-mono text-xs text-slate-500">Match ID: {match.id}</span>
            </div>

            <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-12">
              {/* Left: Side-by-side comparison + multimodal breakdown */}
              <div className="space-y-4 lg:col-span-7">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Lost Card */}
                  <div className="rounded-xl border border-rose-500/25 bg-slate-950/70 p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
                        Lost Report
                      </span>
                      <span className="text-[11px] text-slate-400">{match.lostItem.reporterName}</span>
                    </div>
                    {match.lostItem.imagePath && (
                      <img
                        src={match.lostItem.imagePath}
                        alt={match.lostItem.title}
                        className="mb-2.5 h-32 w-full rounded-lg border border-slate-800 object-cover"
                      />
                    )}
                    <h4 className="text-sm font-semibold text-white">{match.lostItem.title}</h4>
                    <p className="mt-1 text-xs text-slate-400">{match.lostItem.description}</p>
                    <div className="mt-2.5 space-y-1 text-[11px] text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-rose-400" />
                        {match.lostItem.locationName}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-slate-500" />
                        {new Date(match.lostItem.occurredAt).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Found Card */}
                  <div className="rounded-xl border border-emerald-500/25 bg-slate-950/70 p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                        Found Submission
                      </span>
                      <span className="text-[11px] text-slate-400">{match.foundItem.reporterName}</span>
                    </div>
                    {match.foundItem.imagePath && (
                      <img
                        src={match.foundItem.imagePath}
                        alt={match.foundItem.title}
                        className="mb-2.5 h-32 w-full rounded-lg border border-slate-800 object-cover"
                      />
                    )}
                    <h4 className="text-sm font-semibold text-white">{match.foundItem.title}</h4>
                    <p className="mt-1 text-xs text-slate-400">{match.foundItem.description}</p>
                    <div className="mt-2.5 space-y-1 text-[11px] text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                        {match.foundItem.locationName}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-slate-500" />
                        {new Date(match.foundItem.occurredAt).toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Multimodal Score Breakdown */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <h5 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Multimodal Agent Score Breakdown
                  </h5>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      { label: 'Visual', val: match.scoreBreakdown.visual, color: 'bg-sky-500' },
                      { label: 'Semantic', val: match.scoreBreakdown.semantic, color: 'bg-indigo-500' },
                      { label: 'Spatial', val: match.scoreBreakdown.spatial, color: 'bg-emerald-500' },
                      { label: 'Temporal', val: match.scoreBreakdown.temporal, color: 'bg-amber-500' },
                    ].map((s) => (
                      <div key={s.label} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-400">{s.label}</span>
                          <span className="font-semibold text-white">{s.val}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                          <div className={`h-full rounded-full ${s.color}`} style={{ width: `${s.val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-400">{match.reasoning}</p>
                </div>
              </div>

              {/* Right: Ownership Verification Agent Panel */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 lg:col-span-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-amber-400" />
                    <h4 className="text-sm font-semibold text-white">Ownership Verification Agent</h4>
                  </div>
                  {ver && (
                    <span className="text-[11px] text-slate-400">Attempts: {ver.attempts}/3</span>
                  )}
                </div>

                {isVerified ? (
                  <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                      <CheckCircle2 className="h-5 w-5" />
                      Ownership Verified {ver?.score ? `(${ver.score}%)` : '(Staff Approved)'}
                    </div>
                    <p className="text-xs text-slate-300">
                      {ver?.evaluationDetails?.summary || 'Claimant verified. Recovery Handoff Pass has been issued.'}
                    </p>
                    {match.recovery && (
                      <div className="rounded-lg bg-slate-950/80 p-3 text-xs">
                        <div className="text-slate-400">Handoff PIN</div>
                        <div className="font-mono text-lg font-bold tracking-widest text-emerald-300">
                          {match.recovery.handoffCode}
                        </div>
                        <div className="mt-1 text-slate-400">{match.recovery.pickupLocation}</div>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={onGoToRecovery}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      Open Recovery Handoff Pass <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : ver ? (
                  <div className="space-y-3.5">
                    {match.lostItem.secretDetails?.length > 0 && (
                      <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 px-3 py-2 text-[11px] text-indigo-200">
                        <span className="font-semibold">Claimant&apos;s own logged notes:</span>{' '}
                        {match.lostItem.secretDetails.join(' • ')}
                      </div>
                    )}

                    {ver.questions.map((q, idx) => {
                      const qEval = ver.evaluationDetails?.perQuestion?.find((pq) => pq.questionId === q.id);
                      return (
                        <div key={q.id} className="space-y-1.5">
                          <label className="block text-xs font-medium text-slate-200">
                            {idx + 1}. {q.question}
                          </label>
                          <input
                            value={
                              answerMap[match.id]?.[q.id] ??
                              ver.answers?.find((a) => a.questionId === q.id)?.answer ??
                              ''
                            }
                            onChange={(e) => setAnswer(match.id, q.id, e.target.value)}
                            placeholder={q.hint}
                            className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                          />
                          {qEval && (
                            <div className="text-[11px] text-slate-400">
                              Score: <span className="font-semibold text-slate-200">{qEval.score}%</span> — {qEval.feedback}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {fb?.error && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                        {fb.error}
                      </div>
                    )}

                    {needsReview && (
                      <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4" />
                          Borderline Score ({ver.score}%) — Escalated to Desk Staff
                        </div>
                        <p className="text-[11px] text-amber-100/80">{ver.evaluationDetails?.summary}</p>
                        <button
                          type="button"
                          onClick={() => handleStaffApprove(match.id)}
                          disabled={submittingId === match.id}
                          className="w-full rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                        >
                          Staff Override: Approve Ownership &amp; Issue Pass
                        </button>
                      </div>
                    )}

                    {ver.verdict === 'FAILED' && (
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                        Last attempt scored {ver.score}%. {ver.evaluationDetails?.summary}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleVerify(match)}
                      disabled={submittingId === match.id}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
                    >
                      {submittingId === match.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" />
                      )}
                      {submittingId === match.id ? 'Evaluating Ownership...' : 'Submit Verification Answers'}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
