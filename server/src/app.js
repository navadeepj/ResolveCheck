import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import caseRoutes from './routes/case.routes.js';
import adminRoutes from './routes/admin.routes.js';
import analyticsRoutes from './routes/analytics.routes.js';
import aiRoutes from './routes/ai.routes.js';
import fileRoutes from './routes/file.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { DEPARTMENTS } from './config/departments.js';
import { WORKFLOW_LEVELS } from './config/workflow.js';
import { ok } from './lib/api.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 250, standardHeaders: 'draft-8', legacyHeaders: false }));
app.use((req, res, next) => {
  if (req.path.startsWith('/api/uploads') || /^\/api\/admin\/cases\/[^/]+\/evidence$/.test(req.path)) {
    return next();
  }
  return express.json({ limit: '1mb' })(req, res, next);
});
app.use(cookieParser());

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));
app.get('/api/meta', (_req, res) => ok(res, { departments: DEPARTMENTS, workflowLevels: WORKFLOW_LEVELS }));
app.use('/api/auth', authRoutes);
app.use('/api/cases', caseRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api', fileRoutes);
app.use(notFound);
app.use(errorHandler);

export default app;
