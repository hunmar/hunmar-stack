import express from 'express';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
const PORT = Number(process.env.PORT || 3000);

function runBridge(args: string[], stdinPayload?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      PYTHON_BIN,
      ['-B', '-m', 'factory.desktop_bridge', ...args],
      {
        cwd: __dirname,
        maxBuffer: 10 * 1024 * 1024,
        timeout: 180_000,
      },
      (error, stdout, stderr) => {
        if (error) {
          let message = stderr?.trim() || error.message;
          try {
            const parsed = JSON.parse(stderr.trim()) as { error?: string };
            if (parsed.error) message = parsed.error;
          } catch {
            // Keep raw message if stderr is not JSON.
          }
          reject(new Error(message));
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          reject(new Error('Invalid JSON response from factory bridge'));
        }
      },
    );

    if (stdinPayload !== undefined && child.stdin) {
      child.stdin.write(JSON.stringify(stdinPayload));
      child.stdin.end();
    } else if (child.stdin) {
      child.stdin.end();
    }
  });
}

function safeParam(value: string): string {
  if (!/^[a-zA-Z0-9._-]+$/.test(value)) {
    throw new Error('Invalid parameter format');
  }
  return value;
}

async function createApp() {
  const app = express();
  // This owner-only UI can write local configuration. Accept local browser requests only.
  const hosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  app.use((req, res, next) => {
    const host = req.headers.host ?? '';
    const origin = req.headers.origin;
    if (!hosts.has(host) || (origin && origin !== `http://${host}`)) {
      res.status(403).json({ error: 'Use the local workbench origin.' });
      return;
    }
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/overview', async (_req, res) => {
    try {
      const data = await runBridge(['overview']);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/runs', async (_req, res) => {
    try {
      const data = await runBridge(['list-runs']);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/runs/demo', async (req, res) => {
    try {
      const rawLabel = typeof req.body?.label === 'string' ? req.body.label : 'queue';
      const label = rawLabel.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'queue';
      const data = await runBridge(['create-demo', '--label', label]);
      res.status(201).json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.get('/api/runs/:id', async (req, res) => {
    try {
      const runId = safeParam(req.params.id);
      const data = await runBridge(['inspect-run', runId]);
      res.json(data);
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  });

  app.post('/api/runs/:id/land', async (req, res) => {
    try {
      const runId = safeParam(req.params.id);
      const side = req.body?.side === 'A' || req.body?.side === 'B' ? req.body.side : '';
      if (!side) {
        res.status(400).json({ error: 'Candidate side must be A or B.' });
        return;
      }
      const confirmSha = typeof req.body?.confirmSha === 'string' ? req.body.confirmSha : '';
      const dismissedReasons = Array.isArray(req.body?.dismissedReasons)
        ? req.body.dismissedReasons.filter((x: unknown): x is string => typeof x === 'string')
        : [];
      const expectedRound = req.body?.expectedRound;
      if (expectedRound !== 1 && expectedRound !== 2) {
        res.status(400).json({ error: 'Select a current review round before approving.' });
        return;
      }
      const data = await runBridge(['land-run', runId, side], { confirmSha, dismissedReasons, expectedRound });
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/runs/:id/repair', async (req, res) => {
    try {
      const runId = safeParam(req.params.id);
      const side = req.body?.side === 'A' || req.body?.side === 'B' ? req.body.side : '';
      if (!side) {
        res.status(400).json({ error: 'Candidate side must be A or B.' });
        return;
      }
      const feedback = typeof req.body?.feedback === 'string' ? req.body.feedback : '';
      const data = await runBridge(['repair-round2', runId, side], { feedback });
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/verify', async (_req, res) => {
    try {
      const data = await runBridge(['verify-factory']);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.put('/api/decisions/:filename', async (req, res) => {
    try {
      const filename = safeParam(req.params.filename);
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const data = await runBridge(['save-decision', filename], { content });
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/opencode', async (req, res) => {
    try {
      const data = await runBridge(['save-opencode'], req.body);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/improve/prepare', async (req, res) => {
    try {
      const data = await runBridge(['prepare-trial'], req.body);
      res.status(201).json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/improve/:trialId/score', async (req, res) => {
    try {
      const trialId = safeParam(req.params.trialId);
      const data = await runBridge(['score-trial', trialId], req.body);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '127.0.0.1', () => {
    console.log(`Hunmar Stack Workbench listening on http://127.0.0.1:${PORT}`);
  });
}

createApp();
