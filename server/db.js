import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function createDatabase(dbPath) {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK (type IN ('lost', 'found')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      brand TEXT DEFAULT '',
      primaryColors TEXT NOT NULL DEFAULT '[]',
      distinctiveFeatures TEXT NOT NULL DEFAULT '[]',
      secretDetails TEXT NOT NULL DEFAULT '[]',
      imagePath TEXT DEFAULT '',
      imageFeatures TEXT NOT NULL DEFAULT '{}',
      venueType TEXT NOT NULL DEFAULT 'campus',
      locationName TEXT NOT NULL,
      locationZone TEXT NOT NULL DEFAULT '',
      coordinates TEXT NOT NULL DEFAULT '{"x":200,"y":250}',
      occurredAt TEXT NOT NULL,
      reporterName TEXT NOT NULL,
      reporterContact TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      aiSummary TEXT DEFAULT '',
      aiProvider TEXT DEFAULT 'local-multimodal',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      lostItemId TEXT NOT NULL,
      foundItemId TEXT NOT NULL,
      overallScore REAL NOT NULL,
      tier TEXT NOT NULL,
      scoreBreakdown TEXT NOT NULL,
      reasoning TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'POTENTIAL',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      UNIQUE(lostItemId, foundItemId),
      FOREIGN KEY (lostItemId) REFERENCES items(id) ON DELETE CASCADE,
      FOREIGN KEY (foundItemId) REFERENCES items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verification_sessions (
      id TEXT PRIMARY KEY,
      matchId TEXT NOT NULL UNIQUE,
      questions TEXT NOT NULL,
      answers TEXT NOT NULL DEFAULT '[]',
      score REAL DEFAULT NULL,
      verdict TEXT DEFAULT 'PENDING',
      evaluationDetails TEXT DEFAULT '{}',
      attempts INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (matchId) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recoveries (
      id TEXT PRIMARY KEY,
      matchId TEXT NOT NULL UNIQUE,
      lostItemId TEXT NOT NULL,
      foundItemId TEXT NOT NULL,
      handoffCode TEXT NOT NULL,
      qrToken TEXT NOT NULL,
      pickupLocation TEXT NOT NULL,
      pickupInstructions TEXT NOT NULL,
      scheduledSlot TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'READY_FOR_PICKUP',
      completedAt TEXT DEFAULT NULL,
      createdAt TEXT NOT NULL,
      FOREIGN KEY (matchId) REFERENCES matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipientName TEXT NOT NULL,
      recipientContact TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'IN_APP',
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      relatedItemId TEXT DEFAULT NULL,
      relatedMatchId TEXT DEFAULT NULL,
      isRead INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_logs (
      id TEXT PRIMARY KEY,
      workflowId TEXT NOT NULL,
      triggerItemId TEXT DEFAULT NULL,
      agentName TEXT NOT NULL,
      step TEXT NOT NULL,
      status TEXT NOT NULL,
      message TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      createdAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  return db;
}

export function parseItemRow(row, { includeSecrets = true } = {}) {
  if (!row) return null;
  const parsed = {
    ...row,
    primaryColors: safeJsonParse(row.primaryColors, []),
    distinctiveFeatures: safeJsonParse(row.distinctiveFeatures, []),
    secretDetails: includeSecrets ? safeJsonParse(row.secretDetails, []) : [],
    imageFeatures: safeJsonParse(row.imageFeatures, {}),
    coordinates: safeJsonParse(row.coordinates, { x: 200, y: 250 }),
  };
  return parsed;
}

export function safeJsonParse(str, fallback) {
  if (typeof str !== 'string') return str ?? fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}
