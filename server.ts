/**
 * EvidenceOS Node BFF Server Entrypoint
 * Mounts health checks, modular workspace & branch intelligence routers,
 * and Vite dev middleware (or built static assets in production).
 */

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { OCR_LITE_MODEL, REASONING_MODEL } from './server/services/geminiService';
import { RETENTION_POLICY_DAYS } from './server/services/privacy/privacyPolicy';
import { getRetentionPolicy } from './server/services/privacy/legacyMigrationStore';
import { createWorkspaceRouter } from './server/routes/workspaceRoutes';
import { createBranchRouter } from './server/routes/branchRoutes';

const PORT = 3000;
const PYTHON_BACKEND_URL = (process.env.PYTHON_BACKEND_URL || '').trim();
const BACKEND_SERVICE_TOKEN = (process.env.BACKEND_SERVICE_TOKEN || '').trim();
const DEMO_MODE = process.env.DEMO_MODE !== 'false';

/**
 * Optional proxy helper: forwards to external Python FastAPI backend if PYTHON_BACKEND_URL is configured.
 * Returns null if unconfigured or unreachable so the Node BFF handles the request directly.
 */
async function tryProxyPythonBackend(
  endpoint: string,
  method: string,
  body?: unknown
): Promise<{ status: number; data: unknown } | null> {
  if (!PYTHON_BACKEND_URL) return null;
  try {
    const res = await fetch(`${PYTHON_BACKEND_URL.replace(/\/$/, '')}${endpoint}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(BACKEND_SERVICE_TOKEN ? { Authorization: `Bearer ${BACKEND_SERVICE_TOKEN}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    return { status: res.status, data };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health Endpoint (both /health and /api/health)
  const healthHandler = async (_req: express.Request, res: express.Response) => {
    const pyCheck = await tryProxyPythonBackend('/health', 'GET');
    res.json({
      status: 'ok',
      service: 'evidenceos-node-bff',
      demoMode: !pyCheck && DEMO_MODE,
      pythonBackendConfigured: Boolean(PYTHON_BACKEND_URL),
      pythonBackendReachable: Boolean(pyCheck && pyCheck.status === 200),
      privacyLayerEnabled: true,
      whatsappDecommissioned: true,
      geminiModel: OCR_LITE_MODEL,
      geminiReasoningModel: REASONING_MODEL,
      retentionPolicyDays: getRetentionPolicy().defaultRetentionDays || RETENTION_POLICY_DAYS,
      timestamp: new Date().toISOString(),
    });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Mount modular API routers
  app.use(createWorkspaceRouter(tryProxyPythonBackend));
  app.use(createBranchRouter());

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EvidenceOS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
