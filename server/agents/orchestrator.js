import crypto from 'node:crypto';
import { parseItemRow } from '../db.js';
import { findLocationMeta } from '../venues.js';
import { runIntakeVisionAgent } from './intakeVisionAgent.js';
import { runMatchingAgent } from './matchingAgent.js';
import { generateVerificationQuestions, evaluateVerificationAnswers } from './verificationAgent.js';
import { dispatchNotification } from './notificationAgent.js';
import { createRecoveryHandoff, completeRecoveryHandoff } from './recoveryAgent.js';

export function getGeminiApiKey(db) {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('GEMINI_API_KEY');
    return row?.value || '';
  } catch {
    return '';
  }
}

export function logAgentStep(db, { workflowId, triggerItemId, agentName, step, status, message, metadata = {} }, emitEvent = () => {}) {
  const id = `log-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO agent_logs (id, workflowId, triggerItemId, agentName, step, status, message, metadata, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, workflowId, triggerItemId, agentName, step, status, message, JSON.stringify(metadata), createdAt);

  const entry = {
    id,
    workflowId,
    triggerItemId,
    agentName,
    step,
    status,
    message,
    metadata,
    createdAt,
  };
  emitEvent('agent_log', entry);
  return entry;
}

export async function runItemSubmissionWorkflow(db, rawInput, emitEvent = () => {}) {
  const workflowId = `wf-${crypto.randomUUID().slice(0, 8)}`;
  const itemId = `item-${crypto.randomUUID().slice(0, 8)}`;
  const geminiApiKey = getGeminiApiKey(db);

  // STEP 1: Intake & Multimodal Vision Agent
  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: itemId,
      agentName: 'IntakeVisionAgent',
      step: 'MULTIMODAL_ANALYSIS',
      status: 'STARTED',
      message: `Analyzing ${rawInput.type} submission "${rawInput.title}" (image, text, location & timestamp)...`,
    },
    emitEvent
  );

  const visionResult = await runIntakeVisionAgent(rawInput, { geminiApiKey });
  const { location } = findLocationMeta(rawInput.venueType || 'campus', rawInput.locationName);
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO items (
      id, type, title, description, category, brand, primaryColors, distinctiveFeatures,
      secretDetails, imagePath, imageFeatures, venueType, locationName, locationZone,
      coordinates, occurredAt, reporterName, reporterContact, status, aiSummary, aiProvider, createdAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`
  ).run(
    itemId,
    rawInput.type,
    rawInput.title,
    rawInput.description,
    visionResult.category,
    visionResult.brand,
    JSON.stringify(visionResult.primaryColors),
    JSON.stringify(visionResult.distinctiveFeatures),
    JSON.stringify(visionResult.secretDetails),
    rawInput.imagePath || '',
    JSON.stringify(visionResult.imageFeatures),
    rawInput.venueType || 'campus',
    location.name,
    location.zone,
    JSON.stringify({ x: location.x, y: location.y }),
    rawInput.occurredAt || createdAt,
    rawInput.reporterName || 'Anonymous User',
    rawInput.reporterContact || 'user@reclaim.local',
    visionResult.aiSummary,
    visionResult.aiProvider,
    createdAt
  );

  const savedItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(itemId), { includeSecrets: true });
  emitEvent('item_created', { ...savedItem, secretDetails: savedItem.type === 'found' ? [] : savedItem.secretDetails });

  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: itemId,
      agentName: 'IntakeVisionAgent',
      step: 'MULTIMODAL_ANALYSIS',
      status: 'COMPLETED',
      message: `Classified as ${visionResult.category}${visionResult.brand ? ` (${visionResult.brand})` : ''}. Extracted colors [${visionResult.primaryColors.join(', ')}] via ${visionResult.aiProvider}.`,
      metadata: {
        category: visionResult.category,
        colors: visionResult.primaryColors,
        hasImage: Boolean(rawInput.imagePath),
        secretAttributesCount: visionResult.secretDetails.length,
      },
    },
    emitEvent
  );

  // STEP 2: Spatial-Temporal & Semantic Matching Agent
  const oppositeType = savedItem.type === 'lost' ? 'found' : 'lost';
  const candidateRows = db
    .prepare("SELECT * FROM items WHERE type = ? AND status != 'RECOVERED'")
    .all(oppositeType);
  const candidates = candidateRows.map((r) => parseItemRow(r, { includeSecrets: true }));

  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: itemId,
      agentName: 'MatchingAgent',
      step: 'CROSS_MODAL_MATCHING',
      status: 'STARTED',
      message: `Scanning ${candidates.length} open ${oppositeType} reports across visual, semantic, spatial & temporal signals...`,
    },
    emitEvent
  );

  const potentialMatches = runMatchingAgent(savedItem, candidates, { threshold: 52 });
  const createdMatches = [];

  for (const m of potentialMatches) {
    const existing = db
      .prepare('SELECT * FROM matches WHERE lostItemId = ? AND foundItemId = ?')
      .get(m.lostItemId, m.foundItemId);
    if (existing) continue;

    const matchId = `match-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO matches (id, lostItemId, foundItemId, overallScore, tier, scoreBreakdown, reasoning, status, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'VERIFICATION_PENDING', ?, ?)`
    ).run(
      matchId,
      m.lostItemId,
      m.foundItemId,
      m.overallScore,
      m.tier,
      JSON.stringify(m.scoreBreakdown),
      m.reasoning,
      now,
      now
    );

    db.prepare("UPDATE items SET status = 'MATCHED' WHERE id IN (?, ?) AND status = 'OPEN'").run(
      m.lostItemId,
      m.foundItemId
    );

    // STEP 3: Verification Agent prepares hidden challenge questions
    const questions = generateVerificationQuestions(m.lostItem, m.foundItem);
    const verId = `ver-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO verification_sessions (id, matchId, questions, answers, verdict, attempts, createdAt, updatedAt)
       VALUES (?, ?, ?, '[]', 'PENDING', 0, ?, ?)`
    ).run(verId, matchId, JSON.stringify(questions), now, now);

    // STEP 4: Notification Agent notifies lost-item owner & finder
    dispatchNotification(
      db,
      {
        recipientName: m.lostItem.reporterName,
        recipientContact: m.lostItem.reporterContact,
        channel: 'IN_APP',
        type: 'MATCH_FOUND',
        title: `${m.overallScore}% ${m.tier}: "${m.foundItem.title}"`,
        message: `AI matched your lost "${m.lostItem.title}" with a found item at ${m.foundItem.locationName}. Answer ${questions.length} quick verification questions to unlock pickup.`,
        relatedItemId: m.lostItem.id,
        relatedMatchId: matchId,
      },
      emitEvent
    );

    dispatchNotification(
      db,
      {
        recipientName: m.lostItem.reporterName,
        recipientContact: m.lostItem.reporterContact,
        channel: 'EMAIL',
        type: 'VERIFICATION_REQUIRED',
        title: `Action Required: Verify Ownership for ${m.lostItem.title}`,
        message: `Email & SMS alert queued for ${m.lostItem.reporterContact} with secure verification link for match ${matchId}.`,
        relatedItemId: m.lostItem.id,
        relatedMatchId: matchId,
      },
      emitEvent
    );

    createdMatches.push({
      id: matchId,
      lostItemId: m.lostItemId,
      foundItemId: m.foundItemId,
      overallScore: m.overallScore,
      tier: m.tier,
      scoreBreakdown: m.scoreBreakdown,
      reasoning: m.reasoning,
      status: 'VERIFICATION_PENDING',
    });

    emitEvent('match_created', { matchId, overallScore: m.overallScore, tier: m.tier });
  }

  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: itemId,
      agentName: 'MatchingAgent',
      step: 'CROSS_MODAL_MATCHING',
      status: 'COMPLETED',
      message: createdMatches.length
        ? `Identified ${createdMatches.length} potential match(es) — top confidence ${createdMatches[0].overallScore}% (${createdMatches[0].tier}).`
        : `No matches above 52% threshold yet. Item indexed for autonomous monitoring.`,
      metadata: { matchesFound: createdMatches.length, topScore: createdMatches[0]?.overallScore ?? null },
    },
    emitEvent
  );

  if (createdMatches.length) {
    logAgentStep(
      db,
      {
        workflowId,
        triggerItemId: itemId,
        agentName: 'VerificationAgent',
        step: 'CHALLENGE_GENERATION',
        status: 'COMPLETED',
        message: `Generated tailored non-leading ownership verification challenges for ${createdMatches.length} match(es) from private item attributes.`,
      },
      emitEvent
    );

    logAgentStep(
      db,
      {
        workflowId,
        triggerItemId: itemId,
        agentName: 'NotificationAgent',
        step: 'MULTI_CHANNEL_ALERT',
        status: 'COMPLETED',
        message: `Dispatched IN_APP + EMAIL match alerts to claimant(s) with verification prompts.`,
      },
      emitEvent
    );
  }

  return {
    workflowId,
    item: savedItem,
    matches: createdMatches,
  };
}

export async function runVerificationWorkflow(db, matchId, answers, emitEvent = () => {}) {
  const workflowId = `wf-${crypto.randomUUID().slice(0, 8)}`;
  const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
  if (!match) return { error: 'Match not found' };

  const session = db.prepare('SELECT * FROM verification_sessions WHERE matchId = ?').get(matchId);
  if (!session) return { error: 'Verification session not found' };
  if (session.attempts >= 3 && session.verdict === 'FAILED') {
    return { error: 'Maximum verification attempts (3) reached. Staff review required.' };
  }

  const lostItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(match.lostItemId), { includeSecrets: true });
  const foundItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(match.foundItemId), { includeSecrets: true });
  const questions = JSON.parse(session.questions);

  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: lostItem.id,
      agentName: 'VerificationAgent',
      step: 'OWNERSHIP_EVALUATION',
      status: 'STARTED',
      message: `Evaluating claimant's ${answers.length} verification answers against hidden attributes of "${foundItem.title}"...`,
    },
    emitEvent
  );

  const geminiApiKey = getGeminiApiKey(db);
  const evaluation = await evaluateVerificationAnswers(questions, answers, { geminiApiKey });
  const now = new Date().toISOString();
  const attempts = session.attempts + 1;

  db.prepare(
    `UPDATE verification_sessions
     SET answers = ?, score = ?, verdict = ?, evaluationDetails = ?, attempts = ?, updatedAt = ?
     WHERE id = ?`
  ).run(
    JSON.stringify(answers),
    evaluation.score,
    evaluation.verdict,
    JSON.stringify(evaluation),
    attempts,
    now,
    session.id
  );

  let recovery = null;

  if (evaluation.verdict === 'VERIFIED') {
    db.prepare("UPDATE matches SET status = 'VERIFIED', updatedAt = ? WHERE id = ?").run(now, matchId);
    db.prepare("UPDATE items SET status = 'VERIFIED' WHERE id IN (?, ?)").run(lostItem.id, foundItem.id);

    logAgentStep(
      db,
      {
        workflowId,
        triggerItemId: lostItem.id,
        agentName: 'VerificationAgent',
        step: 'OWNERSHIP_EVALUATION',
        status: 'COMPLETED',
        message: `Ownership VERIFIED (${evaluation.score}% alignment via ${evaluation.provider}).`,
      },
      emitEvent
    );

    // Trigger Recovery Agent
    recovery = createRecoveryHandoff(db, match, lostItem, foundItem);

    logAgentStep(
      db,
      {
        workflowId,
        triggerItemId: lostItem.id,
        agentName: 'RecoveryAgent',
        step: 'HANDOFF_PASS_ISSUED',
        status: 'COMPLETED',
        message: `Generated Recovery Pass (PIN ${recovery.handoffCode}) at ${recovery.pickupLocation}.`,
        metadata: { recoveryId: recovery.id, pickupLocation: recovery.pickupLocation },
      },
      emitEvent
    );

    dispatchNotification(
      db,
      {
        recipientName: lostItem.reporterName,
        recipientContact: lostItem.reporterContact,
        channel: 'IN_APP',
        type: 'OWNERSHIP_VERIFIED',
        title: `Verified! Recovery Pass Ready (PIN: ${recovery.handoffCode})`,
        message: `Your ownership of "${foundItem.title}" is confirmed. Pick up at ${recovery.pickupLocation}.`,
        relatedItemId: lostItem.id,
        relatedMatchId: matchId,
      },
      emitEvent
    );

    dispatchNotification(
      db,
      {
        recipientName: foundItem.reporterName,
        recipientContact: foundItem.reporterContact,
        channel: 'SMS',
        type: 'RECOVERY_READY',
        title: `Owner Verified for "${foundItem.title}"`,
        message: `Claimant ${lostItem.reporterName} passed AI verification. Release item upon verifying PIN ${recovery.handoffCode}.`,
        relatedItemId: foundItem.id,
        relatedMatchId: matchId,
      },
      emitEvent
    );
  } else if (evaluation.verdict === 'NEEDS_REVIEW') {
    db.prepare("UPDATE matches SET status = 'NEEDS_REVIEW', updatedAt = ? WHERE id = ?").run(now, matchId);

    logAgentStep(
      db,
      {
        workflowId,
        triggerItemId: lostItem.id,
        agentName: 'VerificationAgent',
        step: 'OWNERSHIP_EVALUATION',
        status: 'WARNING',
        message: `Borderline verification (${evaluation.score}%). Escalating to Lost & Found staff review.`,
      },
      emitEvent
    );

    dispatchNotification(
      db,
      {
        recipientName: 'Lost & Found Desk Staff',
        recipientContact: 'desk@reclaim.local',
        channel: 'IN_APP',
        type: 'STAFF_ESCALATION',
        title: `Manual Review Needed: "${foundItem.title}" (${evaluation.score}%)`,
        message: `Claimant ${lostItem.reporterName} scored ${evaluation.score}% on automated verification. Please inspect item physically or approve override.`,
        relatedItemId: foundItem.id,
        relatedMatchId: matchId,
      },
      emitEvent
    );
  } else {
    db.prepare("UPDATE matches SET status = 'POTENTIAL', updatedAt = ? WHERE id = ?").run(now, matchId);
    logAgentStep(
      db,
      {
        workflowId,
        triggerItemId: lostItem.id,
        agentName: 'VerificationAgent',
        step: 'OWNERSHIP_EVALUATION',
        status: 'WARNING',
        message: `Verification failed (${evaluation.score}%). Attempt ${attempts}/3 recorded.`,
      },
      emitEvent
    );
  }

  emitEvent('match_updated', { matchId, status: evaluation.verdict });

  return {
    matchId,
    evaluation,
    attempts,
    recovery,
  };
}

export function runStaffApproveMatch(db, matchId, emitEvent = () => {}) {
  const workflowId = `wf-${crypto.randomUUID().slice(0, 8)}`;
  const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId);
  if (!match) return { error: 'Match not found' };

  const lostItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(match.lostItemId), { includeSecrets: true });
  const foundItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(match.foundItemId), { includeSecrets: true });
  const now = new Date().toISOString();

  db.prepare("UPDATE matches SET status = 'VERIFIED', updatedAt = ? WHERE id = ?").run(now, matchId);
  db.prepare("UPDATE items SET status = 'VERIFIED' WHERE id IN (?, ?)").run(lostItem.id, foundItem.id);
  db.prepare("UPDATE verification_sessions SET verdict = 'VERIFIED', updatedAt = ? WHERE matchId = ?").run(now, matchId);

  const recovery = createRecoveryHandoff(db, match, lostItem, foundItem);

  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: lostItem.id,
      agentName: 'RecoveryAgent',
      step: 'STAFF_OVERRIDE_RECOVERY',
      status: 'COMPLETED',
      message: `Staff approved match ${matchId}. Recovery Pass ${recovery.handoffCode} issued for ${recovery.pickupLocation}.`,
    },
    emitEvent
  );

  dispatchNotification(
    db,
    {
      recipientName: lostItem.reporterName,
      recipientContact: lostItem.reporterContact,
      channel: 'IN_APP',
      type: 'OWNERSHIP_VERIFIED',
      title: `Staff Approved! Recovery PIN: ${recovery.handoffCode}`,
      message: `Desk staff verified your claim for "${foundItem.title}". Proceed to ${recovery.pickupLocation}.`,
      relatedItemId: lostItem.id,
      relatedMatchId: matchId,
    },
    emitEvent
  );

  emitEvent('match_updated', { matchId, status: 'VERIFIED' });
  return { recovery };
}

export function runCompleteRecoveryWorkflow(db, recoveryId, providedPin, emitEvent = () => {}) {
  const workflowId = `wf-${crypto.randomUUID().slice(0, 8)}`;
  const result = completeRecoveryHandoff(db, recoveryId, providedPin);
  if (result.error) return result;

  const rec = result.recovery;
  const lostItem = db.prepare('SELECT * FROM items WHERE id = ?').get(rec.lostItemId);

  logAgentStep(
    db,
    {
      workflowId,
      triggerItemId: rec.lostItemId,
      agentName: 'RecoveryAgent',
      step: 'RECOVERY_COMPLETED',
      status: 'COMPLETED',
      message: `Item "${lostItem?.title || rec.lostItemId}" successfully returned to owner. Match & reports closed as RECOVERED.`,
    },
    emitEvent
  );

  if (lostItem) {
    dispatchNotification(
      db,
      {
        recipientName: lostItem.reporterName,
        recipientContact: lostItem.reporterContact,
        channel: 'IN_APP',
        type: 'ITEM_RECOVERED',
        title: `Recovery Complete: "${lostItem.title}"`,
        message: `Handoff confirmed at ${rec.pickupLocation}. Thank you for using ReclaimAI!`,
        relatedItemId: lostItem.id,
        relatedMatchId: rec.matchId,
      },
      emitEvent
    );
  }

  emitEvent('recovery_completed', rec);
  return result;
}
