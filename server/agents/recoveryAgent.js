import crypto from 'node:crypto';
import { VENUES } from '../venues.js';

function generateHandoffCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

export function createRecoveryHandoff(db, match, lostItem, foundItem) {
  const existing = db.prepare('SELECT * FROM recoveries WHERE matchId = ?').get(match.id);
  if (existing) return existing;

  const venue = VENUES[foundItem.venueType] || VENUES.campus;
  const id = `rec-${crypto.randomUUID().slice(0, 8)}`;
  const handoffCode = generateHandoffCode();
  const qrToken = `RECLAIM:${id}:${handoffCode}:${match.id}`;
  const pickupLocation = venue.recoveryDesk;
  const pickupInstructions = `Bring a photo ID and present Handoff PIN ${handoffCode} at ${venue.recoveryDesk} (${venue.recoveryHours}). Item was originally logged at ${foundItem.locationName}.`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO recoveries (id, matchId, lostItemId, foundItemId, handoffCode, qrToken, pickupLocation, pickupInstructions, scheduledSlot, status, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'READY_FOR_PICKUP', ?)`
  ).run(
    id,
    match.id,
    lostItem.id,
    foundItem.id,
    handoffCode,
    qrToken,
    pickupLocation,
    pickupInstructions,
    createdAt
  );

  return db.prepare('SELECT * FROM recoveries WHERE id = ?').get(id);
}

export function scheduleRecoveryPickup(db, recoveryId, scheduledSlot) {
  const rec = db.prepare('SELECT * FROM recoveries WHERE id = ?').get(recoveryId);
  if (!rec) return null;

  db.prepare('UPDATE recoveries SET scheduledSlot = ?, status = ? WHERE id = ?').run(
    scheduledSlot,
    'SCHEDULED',
    recoveryId
  );
  return db.prepare('SELECT * FROM recoveries WHERE id = ?').get(recoveryId);
}

export function completeRecoveryHandoff(db, recoveryId, providedPin) {
  const rec = db.prepare('SELECT * FROM recoveries WHERE id = ?').get(recoveryId);
  if (!rec) return { error: 'Recovery record not found' };

  if (providedPin && providedPin.trim().toUpperCase() !== rec.handoffCode) {
    return { error: 'Invalid Handoff PIN. Please verify the 6-character recovery code.' };
  }

  const completedAt = new Date().toISOString();
  db.prepare('UPDATE recoveries SET status = ?, completedAt = ? WHERE id = ?').run(
    'COMPLETED',
    completedAt,
    recoveryId
  );
  db.prepare('UPDATE matches SET status = ?, updatedAt = ? WHERE id = ?').run(
    'RECOVERED',
    completedAt,
    rec.matchId
  );
  db.prepare('UPDATE items SET status = ? WHERE id IN (?, ?)').run(
    'RECOVERED',
    rec.lostItemId,
    rec.foundItemId
  );

  return { recovery: db.prepare('SELECT * FROM recoveries WHERE id = ?').get(recoveryId) };
}
