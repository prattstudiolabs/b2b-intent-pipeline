import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  getAuditLog,
  getErpCatalog,
  getReviewQueue,
  getSummary,
  getTasks,
  getTasksOutputRaw,
  processSpecView,
  resetPipelineState,
  validateSpecViewPayload,
} from './server/pipeline.ts';
import type { SourceFileDoc } from './src/types/pipeline.ts';

const PORT = 3000;
const ROOT_DIR = process.cwd();

const ALLOWLISTED_SOURCE_FILES: Array<{ relPath: string; language: string }> = [
  { relPath: 'python_fastapi/main.py', language: 'python' },
  { relPath: 'python_fastapi/seed.py', language: 'python' },
  { relPath: 'data/seed_fixtures.json', language: 'json' },
  { relPath: 'python_fastapi/requirements.txt', language: 'text' },
  { relPath: 'python_fastapi/README.md', language: 'markdown' },
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'intentpipe-b2b-pipeline' });
  });

  // Core Webhook Trigger: POST /events/spec-view
  app.post('/events/spec-view', (req, res) => {
    const validated = validateSpecViewPayload(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: 'Invalid payload', detail: validated.error });
      return;
    }
    try {
      const result = processSpecView(validated.data, validated.eventMs);
      res.status(result.statusCode).json(result.body);
    } catch (err) {
      console.error('[intent-pipeline] Unexpected error processing spec-view:', err);
      res.status(500).json({ error: 'Internal processing error' });
    }
  });

  // Inspect generated sales rep tasks: GET /tasks
  app.get('/tasks', (req, res) => {
    const urgencyParam = typeof req.query.urgency === 'string' ? req.query.urgency : undefined;
    if (urgencyParam && urgencyParam !== 'HIGH' && urgencyParam !== 'NORMAL') {
      res.status(400).json({ error: 'urgency must be HIGH or NORMAL' });
      return;
    }
    const tasks = getTasks(urgencyParam);
    res.json({ count: tasks.length, tasks });
  });

  // Inspect raw tasks_output.json artifact
  app.get('/tasks-file', (_req, res) => {
    res.type('application/json').send(getTasksOutputRaw());
  });

  // Inspect fallback review queue: GET /review-queue
  app.get('/review-queue', (_req, res) => {
    const items = getReviewQueue();
    res.json({ count: items.length, items });
  });

  // Inspect local audit log: GET /audit-log
  app.get('/audit-log', (req, res) => {
    const decisionParam = typeof req.query.decision === 'string' ? req.query.decision : undefined;
    const allowed = new Set(['triggered', 'ignored', 'duplicate', 'fallback']);
    if (decisionParam && !allowed.has(decisionParam)) {
      res.status(400).json({ error: 'decision must be triggered, ignored, duplicate, or fallback' });
      return;
    }
    const entries = getAuditLog(decisionParam);
    res.json({ count: entries.length, entries });
  });

  // Inspect local ERP mock catalog (5 B2B accounts + 10 industrial SKUs)
  app.get('/erp/catalog', (_req, res) => {
    res.json(getErpCatalog());
  });

  // Summary counters for workbench UI
  app.get('/api/summary', (_req, res) => {
    res.json(getSummary());
  });

  // Reset SQLite events/tasks/logs and re-seed fixtures cleanly
  app.post('/admin/reset', (_req, res) => {
    const summary = resetPipelineState();
    res.json({ status: 'reset_complete', summary });
  });

  // Read allowlisted standalone FastAPI source files for inspection
  app.get('/api/fastapi-files', (_req, res) => {
    const files: SourceFileDoc[] = [];
    for (const entry of ALLOWLISTED_SOURCE_FILES) {
      const resolved = path.resolve(ROOT_DIR, entry.relPath);
      if (!resolved.startsWith(ROOT_DIR + path.sep)) {
        continue;
      }
      if (fs.existsSync(resolved)) {
        files.push({
          path: entry.relPath,
          language: entry.language,
          content: fs.readFileSync(resolved, 'utf-8'),
        });
      }
    }
    res.json({ files });
  });

  // Handle malformed JSON gracefully
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Malformed JSON body' });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IntentPipe B2B Pipeline server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
