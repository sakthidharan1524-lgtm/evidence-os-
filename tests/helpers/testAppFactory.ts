/**
 * Test Express application factory for API integration testing.
 * Mounts the real production routers (`createBranchRouter`, `createWorkspaceRouter`)
 * with mocked external boundaries (Python proxy disabled; no Firebase or Gemini network calls required).
 */

import express, { Express } from 'express';
import { createBranchRouter } from '../../server/routes/branchRoutes';
import { createWorkspaceRouter } from '../../server/routes/workspaceRoutes';

export function createTestApp(): Express {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const disabledPythonProxy = async () => null;
  app.use(createWorkspaceRouter(disabledPythonProxy));
  app.use(createBranchRouter());

  return app;
}
