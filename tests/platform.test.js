import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { analyzeImageFile, computeVisualSimilarity } from '../server/imageAnalyzer.js';
import { evaluateCandidatePair } from '../server/agents/matchingAgent.js';
import { generateVerificationQuestions, evaluateVerificationAnswers } from '../server/agents/verificationAgent.js';
import { createApp } from '../server/index.js';

function createSolidPngBuffer(width, height, [r, g, b]) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      raw[rowStart + 1 + x * 3] = r;
      raw[rowStart + 1 + x * 3 + 1] = g;
      raw[rowStart + 1 + x * 3 + 2] = b;
    }
  }
  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

test('Image analyzer extracts PNG pixel palette and visual similarity differentiates colors', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reclaim-img-'));
  const bluePng1 = path.join(tmpDir, 'blue1.png');
  const bluePng2 = path.join(tmpDir, 'blue2.png');
  const redPng = path.join(tmpDir, 'red.png');

  fs.writeFileSync(bluePng1, createSolidPngBuffer(20, 20, [28, 52, 110]));
  fs.writeFileSync(bluePng2, createSolidPngBuffer(24, 24, [35, 70, 145]));
  fs.writeFileSync(redPng, createSolidPngBuffer(20, 20, [210, 45, 50]));

  const featBlue1 = analyzeImageFile(bluePng1);
  const featBlue2 = analyzeImageFile(bluePng2);
  const featRed = analyzeImageFile(redPng);

  assert.ok(featBlue1.dominantColors.includes('navy') || featBlue1.dominantColors.includes('blue'));
  assert.ok(featRed.dominantColors.includes('red'));

  const sameColorSim = computeVisualSimilarity(featBlue1, featBlue2, ['navy'], ['blue', 'navy']);
  const diffColorSim = computeVisualSimilarity(featBlue1, featRed, ['navy'], ['red']);

  assert.ok(sameColorSim.score >= 0.65, `Expected sameColorSim >= 0.65, got ${sameColorSim.score}`);
  assert.ok(diffColorSim.score <= 0.35, `Expected diffColorSim <= 0.35, got ${diffColorSim.score}`);
  assert.ok(sameColorSim.score > diffColorSim.score + 0.3, `Expected ${sameColorSim.score} >> ${diffColorSim.score}`);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('MatchingAgent scores compatible items high and rejects subtype/category mismatches', () => {
  const baseTime = Date.now();
  const lostMac = {
    id: 'l1',
    type: 'lost',
    title: 'Lost MacBook Air Space Gray',
    description: 'Apple MacBook Air with space stickers',
    category: 'Electronics',
    brand: 'Apple',
    primaryColors: ['charcoal', 'silver'],
    distinctiveFeatures: ['space stickers'],
    imageFeatures: {},
    venueType: 'campus',
    locationName: 'Main Library 2F',
    coordinates: { x: 120, y: 180 },
    occurredAt: new Date(baseTime - 3 * 3600 * 1000).toISOString(),
  };

  const foundMac = {
    id: 'f1',
    type: 'found',
    title: 'Apple MacBook Air 13 Laptop',
    description: 'Found Space Gray MacBook Air with NASA stickers',
    category: 'Electronics',
    brand: 'Apple',
    primaryColors: ['charcoal', 'silver'],
    distinctiveFeatures: ['NASA stickers'],
    imageFeatures: {},
    venueType: 'campus',
    locationName: 'Main Quad',
    coordinates: { x: 180, y: 270 },
    occurredAt: new Date(baseTime - 1 * 3600 * 1000).toISOString(),
  };

  const foundAirpods = {
    ...foundMac,
    id: 'f2',
    title: 'Apple AirPods Pro Earbuds',
    description: 'Found white AirPods earbuds charging case',
    primaryColors: ['white'],
  };

  const goodMatch = evaluateCandidatePair(lostMac, foundMac);
  const badMatch = evaluateCandidatePair(lostMac, foundAirpods);

  assert.ok(goodMatch.overallScore >= 70, `Expected >=70, got ${goodMatch.overallScore}`);
  assert.ok(badMatch.overallScore <= 40, `Expected subtype mismatch <=40, got ${badMatch.overallScore}`);
});

test('VerificationAgent generates targeted questions and distinguishes rightful owner from impostor', async () => {
  const lost = {
    id: 'l1',
    category: 'Wallet',
    brand: 'Fossil',
    description: 'Brown leather wallet',
    venueType: 'campus',
    locationName: 'Main Quad',
    locationZone: 'Central Grounds',
  };
  const found = {
    id: 'f1',
    category: 'Wallet',
    brand: 'Fossil',
    description: 'Dark brown leather bifold wallet',
    primaryColors: ['brown'],
    distinctiveFeatures: ['stitching along edge'],
    secretDetails: ['Metro Transit green card inside', 'gym pass ending 913'],
    venueType: 'campus',
    locationName: 'Main Quad',
    locationZone: 'Central Grounds',
  };

  const questions = generateVerificationQuestions(lost, found);
  assert.ok(questions.length >= 2);
  // Ensure ground truth secrets are not leaked in question prompts
  assert.ok(!questions[0].question.includes('913'));

  const ownerRes = await evaluateVerificationAnswers(
    questions,
    questions.map((q) => ({
      questionId: q.id,
      answer: 'I had a Metro Transit green card and my gym pass ending 913 inside, lost near Main Quad',
    }))
  );
  assert.equal(ownerRes.verdict, 'VERIFIED');
  assert.ok(ownerRes.score >= 65);

  const impostorRes = await evaluateVerificationAnswers(
    questions,
    questions.map((q) => ({
      questionId: q.id,
      answer: 'Just a black Costco card and fifty dollars cash',
    }))
  );
  assert.equal(impostorRes.verdict, 'FAILED');
});

test('Full coordinated agentic workflow end-to-end over HTTP API', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reclaim-e2e-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const uploadsDir = path.join(tmpDir, 'uploads');

  const { app, db, readyPromise } = createApp({ dbPath, uploadsDir, seed: false });
  await readyPromise;

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Submit Found Item with hidden secret details & image
    const foundForm = new FormData();
    foundForm.append('type', 'found');
    foundForm.append('title', 'Found Blue Hydro Flask 32oz');
    foundForm.append('description', 'Teal/blue Hydro Flask bottle left at Terminal A Gate 12');
    foundForm.append('brand', 'Hydro Flask');
    foundForm.append('venueType', 'public_space');
    foundForm.append('locationName', 'Terminal A Gate 12');
    foundForm.append('occurredAt', new Date(Date.now() - 1800 * 1000).toISOString());
    foundForm.append('secretDetails', 'Yellow national park sticker; initials A.B. on base');
    const pngBlob = new Blob([createSolidPngBuffer(16, 16, [24, 158, 158])], { type: 'image/png' });
    foundForm.append('image', pngBlob, 'flask.png');

    const foundRes = await fetch(`${baseUrl}/api/items`, { method: 'POST', body: foundForm });
    assert.equal(foundRes.status, 201);

    // Verify public GET /api/items strips secretDetails from found items
    const publicItems = await (await fetch(`${baseUrl}/api/items`)).json();
    assert.equal(publicItems.length, 1);
    assert.deepEqual(publicItems[0].secretDetails, []);

    // 2. Submit matching Lost Item -> triggers Matching + Verification + Notification agents
    const lostForm = new FormData();
    lostForm.append('type', 'lost');
    lostForm.append('title', 'Lost Hydro Flask Water Bottle Teal');
    lostForm.append('description', 'Left my teal Hydro Flask 32oz near Terminal A Gate 12');
    lostForm.append('brand', 'Hydro Flask');
    lostForm.append('venueType', 'public_space');
    lostForm.append('locationName', 'Terminal A Gate 12');
    lostForm.append('occurredAt', new Date(Date.now() - 3600 * 1000).toISOString());
    lostForm.append('reporterName', 'Ava Brooks');
    lostForm.append('reporterContact', 'ava@example.com');
    lostForm.append('image', new Blob([createSolidPngBuffer(16, 16, [20, 150, 150])], { type: 'image/png' }), 'lost_flask.png');

    const lostRes = await fetch(`${baseUrl}/api/items`, { method: 'POST', body: lostForm });
    assert.equal(lostRes.status, 201);
    const lostPayload = await lostRes.json();
    assert.equal(lostPayload.matches.length, 1);
    const matchId = lostPayload.matches[0].id;
    assert.ok(lostPayload.matches[0].overallScore >= 75);

    // Check notifications & agent logs
    const notifs = await (await fetch(`${baseUrl}/api/notifications`)).json();
    assert.ok(notifs.some((n) => n.type === 'MATCH_FOUND'));
    const logs = await (await fetch(`${baseUrl}/api/agent-logs`)).json();
    assert.ok(logs.some((l) => l.agentName === 'IntakeVisionAgent'));
    assert.ok(logs.some((l) => l.agentName === 'MatchingAgent'));
    assert.ok(logs.some((l) => l.agentName === 'VerificationAgent'));
    assert.ok(logs.some((l) => l.agentName === 'NotificationAgent'));

    // 3. Fetch hydrated match and answer verification questions
    const matches = await (await fetch(`${baseUrl}/api/matches`)).json();
    assert.equal(matches.length, 1);
    const questions = matches[0].verification.questions;
    assert.ok(questions.length >= 2);

    const verifyRes = await fetch(`${baseUrl}/api/matches/${matchId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: questions.map((q) => ({
          questionId: q.id,
          answer: 'Yellow national park sticker and my initials A.B. on the base at Terminal A Gate 12',
        })),
      }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyPayload = await verifyRes.json();
    assert.equal(verifyPayload.evaluation.verdict, 'VERIFIED');
    assert.ok(verifyPayload.recovery.handoffCode);

    const recoveryId = verifyPayload.recovery.id;
    const pin = verifyPayload.recovery.handoffCode;

    // 4. Schedule pickup, reject invalid PIN, then complete handoff with valid PIN
    const schedRes = await fetch(`${baseUrl}/api/recoveries/${recoveryId}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scheduledSlot: 'Today 3:00 PM' }),
    });
    assert.equal(schedRes.status, 200);

    const badPinRes = await fetch(`${baseUrl}/api/recoveries/${recoveryId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'WRONG1' }),
    });
    assert.equal(badPinRes.status, 400);

    const completeRes = await fetch(`${baseUrl}/api/recoveries/${recoveryId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    assert.equal(completeRes.status, 200);

    const stats = await (await fetch(`${baseUrl}/api/stats`)).json();
    assert.equal(stats.recoveredCount, 1);
    assert.equal(stats.lostOpen, 0);
    assert.equal(stats.foundOpen, 0);
  } finally {
    server.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
