import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { env } from './server/config/env.js';
import { realtimeHub } from './server/services/realtimeService.js';
import authRoutes from './server/routes/authRoutes.js';
import contestRoutes from './server/routes/contestRoutes.js';
import quizRoutes from './server/routes/quizRoutes.js';
import paymentRoutes from './server/routes/paymentRoutes.js';
import adminRoutes from './server/routes/adminRoutes.js';
import lobbyRoutes from './server/routes/lobbyRoutes.js';
import referralRoutes from './server/routes/referralRoutes.js';
import studyHubRoutes from './server/routes/studyHubRoutes.js';

async function bootstrap() {
  const app = express();
  const httpServer = http.createServer(app);

  // Security headers & JSON body parser
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint (no eager DB probe at startup)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      liveConnections: realtimeHub.getActiveCount(),
      timestamp: new Date().toISOString(),
    });
  });

  // Scalable REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/contests', contestRoutes);
  app.use('/api/lobbies', lobbyRoutes);
  app.use('/api', quizRoutes);
  app.use('/api', studyHubRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/referrals', referralRoutes);
  app.use('/api/admin', adminRoutes);

  // Attach WebSocket real-time hub on same port 3000
  realtimeHub.attach(httpServer);

  // Serve Vite dev middleware in development or built static assets in production
  if (env.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(env.port, '0.0.0.0', () => {
    console.log(`[Server] IBS Scholarship running on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
  });
}

bootstrap().catch((err) => {
  console.error('[Fatal] Server startup failed:', err);
  process.exit(1);
});
