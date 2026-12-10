# ReclaimAI — Agentic Multimodal Lost & Found Platform

ReclaimAI is an AI-powered Lost & Found platform for **educational institutions**, **public transit/spaces**, and **large events**. It connects lost-item reports with found-item submissions using multimodal analysis (images, text descriptions, spatial proximity graphs, and timestamps), verifies rightful ownership via non-leading challenges, dispatches real-time alerts, and issues secure recovery handoff passes.

## Coordinated 5-Agent Workflow

1. **IntakeVisionAgent** (`server/agents/intakeVisionAgent.js`): Analyzes uploaded PNG/SVG/JPG images (`server/imageAnalyzer.js` pixel & color histogram extraction + optional `gemini-2.5-flash` vision) alongside descriptions to extract category, brand, colors, distinctive features, and hidden verification attributes (`secretDetails`, stripped from public found listings).
2. **MatchingAgent** (`server/agents/matchingAgent.js`): Evaluates candidate pairs across four weighted signals — **Visual (30%)**, **Semantic & Attributes (35%)**, **Spatial Proximity (20%)** via venue zone graphs (`server/venues.js`), and **Temporal Plausibility (15%)** — with subtype & category conflict guards.
3. **VerificationAgent** (`server/agents/verificationAgent.js`): Generates tailored, non-leading ownership questions from private attributes and grades answers via semantic token/numeric alignment (or optional Gemini LLM grading) into `VERIFIED`, `NEEDS_REVIEW`, or `FAILED` (max 3 attempts).
4. **NotificationAgent** (`server/agents/notificationAgent.js`): Dispatches real-time `IN_APP`, `EMAIL`, and `SMS` alerts over Server-Sent Events (`/api/events`) and persists them to SQLite.
5. **RecoveryAgent** (`server/agents/recoveryAgent.js`): Generates a Recovery Handoff Pass with a 6-character PIN, QR verification token, venue pickup desk & hours, pickup slot scheduler, and PIN-verified completion that marks both reports `RECOVERED`.

## Quick Start

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API & SSE: `http://localhost:3001`

For production single-server mode:
```bash
npm run build
npm start
```

> **Zero-config local AI + Optional Gemini 2.5 Flash:** Works 100% locally out of the box using built-in Node.js (`node:sqlite`, `node:zlib` PNG pixel decoder, spatial-temporal & semantic scoring). You can optionally provide `GEMINI_API_KEY` via environment variable or the UI **AI Engine Settings** modal.

## Verification & Tests

```bash
npm test
```
