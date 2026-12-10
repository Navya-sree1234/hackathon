import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDatabase, parseItemRow, safeJsonParse } from './db.js';
import { VENUES } from './venues.js';
import { CATEGORIES } from './agents/intakeVisionAgent.js';
import {
  runItemSubmissionWorkflow,
  runVerificationWorkflow,
  runStaffApproveMatch,
  runCompleteRecoveryWorkflow,
  getGeminiApiKey,
} from './agents/orchestrator.js';
import { scheduleRecoveryPickup } from './agents/recoveryAgent.js';
import { seedIfEmpty } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export function createApp({
  dbPath = path.join(ROOT_DIR, 'data', 'reclaim.db'),
  uploadsDir = path.join(ROOT_DIR, 'uploads'),
  seed = true,
} = {}) {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const db = createDatabase(dbPath);
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static(uploadsDir));

  // SSE connected clients
  const sseClients = new Set();
  function emitEvent(event, payload) {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(data);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  // Multer setup for real image uploads
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${safeName}`);
    },
  });
  const upload = multer({ storage, limits: { fileSize: 8 * 1024 * 1024 } });

  // Health & Metadata
  app.get('/api/health', (_req, res) => {
    const keyConfigured = Boolean(getGeminiApiKey(db));
    res.json({
      ok: true,
      aiMode: keyConfigured ? 'gemini-2.5-flash + local-multimodal' : 'local-multimodal',
      geminiConfigured: keyConfigured,
    });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      venues: VENUES,
      categories: CATEGORIES,
      geminiConfigured: Boolean(getGeminiApiKey(db)),
    });
  });

  app.post('/api/settings/gemini', (req, res) => {
    const { apiKey } = req.body || {};
    if (typeof apiKey !== 'string') {
      return res.status(400).json({ error: 'apiKey string required' });
    }
    const trimmed = apiKey.trim();
    if (!trimmed) {
      db.prepare('DELETE FROM settings WHERE key = ?').run('GEMINI_API_KEY');
    } else {
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('GEMINI_API_KEY', trimmed);
    }
    res.json({ ok: true, geminiConfigured: Boolean(getGeminiApiKey(db)) });
  });

  // Live SSE stream for agent workflow updates & notifications
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
  });

  // Dashboard summary stats
  app.get('/api/stats', (_req, res) => {
    const totalItems = db.prepare('SELECT COUNT(*) as c FROM items').get().c;
    const lostOpen = db.prepare("SELECT COUNT(*) as c FROM items WHERE type='lost' AND status != 'RECOVERED'").get().c;
    const foundOpen = db.prepare("SELECT COUNT(*) as c FROM items WHERE type='found' AND status != 'RECOVERED'").get().c;
    const activeMatches = db.prepare("SELECT COUNT(*) as c FROM matches WHERE status IN ('POTENTIAL','VERIFICATION_PENDING','NEEDS_REVIEW','VERIFIED')").get().c;
    const verifiedCount = db.prepare("SELECT COUNT(*) as c FROM matches WHERE status IN ('VERIFIED','RECOVERED')").get().c;
    const recoveredCount = db.prepare("SELECT COUNT(*) as c FROM recoveries WHERE status = 'COMPLETED'").get().c;
    const unreadNotifications = db.prepare('SELECT COUNT(*) as c FROM notifications WHERE isRead = 0').get().c;

    res.json({
      totalItems,
      lostOpen,
      foundOpen,
      activeMatches,
      verifiedCount,
      recoveredCount,
      unreadNotifications,
    });
  });

  // List items (secrets stripped from public found items so verification cannot be gamed!)
  app.get('/api/items', (req, res) => {
    const { type, venueType, status, q } = req.query;
    let sql = 'SELECT * FROM items WHERE 1=1';
    const params = [];
    if (type) {
      sql += ' AND type = ?';
      params.push(type);
    }
    if (venueType) {
      sql += ' AND venueType = ?';
      params.push(venueType);
    }
    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    sql += ' ORDER BY createdAt DESC';

    let rows = db.prepare(sql).all(...params).map((r) =>
      parseItemRow(r, { includeSecrets: r.type === 'lost' })
    );

    if (q) {
      const lq = String(q).toLowerCase();
      rows = rows.filter(
        (item) =>
          item.title.toLowerCase().includes(lq) ||
          item.description.toLowerCase().includes(lq) ||
          item.category.toLowerCase().includes(lq) ||
          item.locationName.toLowerCase().includes(lq) ||
          item.brand.toLowerCase().includes(lq)
      );
    }
    res.json(rows);
  });

  // Submit new Lost or Found item (multipart form OR JSON)
  app.post('/api/items', upload.single('image'), async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.type || !['lost', 'found'].includes(body.type)) {
        return res.status(400).json({ error: 'type must be "lost" or "found"' });
      }
      if (!body.title || !body.description) {
        return res.status(400).json({ error: 'title and description are required' });
      }

      const imagePath = req.file ? `/uploads/${req.file.filename}` : body.imagePath || '';
      const imageFilePath = req.file
        ? req.file.path
        : body.imagePath && body.imagePath.startsWith('/uploads/')
        ? path.join(uploadsDir, path.basename(body.imagePath))
        : '';

      const result = await runItemSubmissionWorkflow(
        db,
        {
          type: body.type,
          title: body.title,
          description: body.description,
          category: body.category || '',
          brand: body.brand || '',
          secretDetails: body.secretDetails || '',
          venueType: body.venueType || 'campus',
          locationName: body.locationName || '',
          occurredAt: body.occurredAt || new Date().toISOString(),
          reporterName: body.reporterName || 'User',
          reporterContact: body.reporterContact || 'user@reclaim.local',
          imagePath,
          imageFilePath,
        },
        emitEvent
      );

      res.status(201).json(result);
    } catch (err) {
      console.error('Error submitting item:', err);
      res.status(500).json({ error: err.message || 'Failed to process item submission' });
    }
  });

  // List all matches with hydrated lost/found items, verification session (no expected answers leaked!), and recovery pass
  app.get('/api/matches', (_req, res) => {
    const matchRows = db.prepare('SELECT * FROM matches ORDER BY overallScore DESC, updatedAt DESC').all();
    const hydrated = matchRows.map((m) => {
      const lostItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(m.lostItemId), {
        includeSecrets: true,
      });
      const foundItem = parseItemRow(db.prepare('SELECT * FROM items WHERE id = ?').get(m.foundItemId), {
        includeSecrets: false,
      });
      const verRow = db.prepare('SELECT * FROM verification_sessions WHERE matchId = ?').get(m.id);
      const recRow = db.prepare('SELECT * FROM recoveries WHERE matchId = ?').get(m.id);

      const verification = verRow
        ? {
            id: verRow.id,
            matchId: verRow.matchId,
            questions: safeJsonParse(verRow.questions, []).map(({ id, question, hint }) => ({
              id,
              question,
              hint,
            })),
            answers: safeJsonParse(verRow.answers, []),
            score: verRow.score,
            verdict: verRow.verdict,
            evaluationDetails: safeJsonParse(verRow.evaluationDetails, {}),
            attempts: verRow.attempts,
            updatedAt: verRow.updatedAt,
          }
        : null;

      return {
        ...m,
        scoreBreakdown: safeJsonParse(m.scoreBreakdown, {}),
        lostItem,
        foundItem,
        verification,
        recovery: recRow || null,
      };
    });

    res.json(hydrated);
  });

  // Submit ownership verification answers
  app.post('/api/matches/:matchId/verify', async (req, res) => {
    try {
      const { answers } = req.body || {};
      if (!Array.isArray(answers) || !answers.length) {
        return res.status(400).json({ error: 'answers array is required' });
      }
      const result = await runVerificationWorkflow(db, req.params.matchId, answers, emitEvent);
      if (result.error) {
        return res.status(400).json(result);
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Staff manual approval override for borderline/review matches
  app.post('/api/matches/:matchId/staff-approve', (req, res) => {
    const result = runStaffApproveMatch(db, req.params.matchId, emitEvent);
    if (result.error) return res.status(404).json(result);
    res.json(result);
  });

  // Schedule pickup slot for a verified recovery
  app.post('/api/recoveries/:recoveryId/schedule', (req, res) => {
    const { scheduledSlot } = req.body || {};
    if (!scheduledSlot) return res.status(400).json({ error: 'scheduledSlot required' });
    const recovery = scheduleRecoveryPickup(db, req.params.recoveryId, scheduledSlot);
    if (!recovery) return res.status(404).json({ error: 'Recovery not found' });
    res.json({ recovery });
  });

  // Complete physical handoff with PIN verification
  app.post('/api/recoveries/:recoveryId/complete', (req, res) => {
    const { pin } = req.body || {};
    const result = runCompleteRecoveryWorkflow(db, req.params.recoveryId, pin, emitEvent);
    if (result.error) return res.status(400).json(result);
    res.json(result);
  });

  // Notifications
  app.get('/api/notifications', (_req, res) => {
    const rows = db.prepare('SELECT * FROM notifications ORDER BY createdAt DESC LIMIT 50').all();
    res.json(rows);
  });

  app.post('/api/notifications/mark-read', (_req, res) => {
    db.prepare('UPDATE notifications SET isRead = 1').run();
    res.json({ ok: true });
  });

  // Agentic Workflow Logs
  app.get('/api/agent-logs', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM agent_logs ORDER BY createdAt DESC LIMIT 100')
      .all()
      .map((r) => ({ ...r, metadata: safeJsonParse(r.metadata, {}) }));
    res.json(rows);
  });

  // Serve built frontend in production if dist/ exists
  const distDir = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const readyPromise = seed ? seedIfEmpty(db, uploadsDir) : Promise.resolve();

  return { app, db, readyPromise };
}

// Start server when run directly
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = process.env.PORT || 3001;
  const { app, readyPromise } = createApp();
  readyPromise.then(() => {
    app.listen(PORT, () => {
      console.log(`ReclaimAI backend listening on http://localhost:${PORT}`);
    });
  });
}
