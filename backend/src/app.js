
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';

import { env } from './config/env.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { notFound, errorHandler } from './middleware/error.js';

import authRoutes from './routes/authRoutes.js';
import catalogRoutes from './routes/catalogRoutes.js';
import auctionRoutes from './routes/auctionRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import roomRoutes from './routes/roomRoutes.js';
import seasonRoutes from './routes/seasonRoutes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

  // Allowed frontend origins
  const allowedOrigins = [
    'https://iplas.netlify.app',
    env.clientOrigin
  ].filter(Boolean);

  // Security headers
  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: 'cross-origin'
      },
      contentSecurityPolicy: false
    })
  );

  // CORS configuration
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests without Origin (health checks, server-to-server)
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }

        return callback(new Error('Not allowed by CORS: ' + origin));
      },
      credentials: true,
      methods: [
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE',
        'OPTIONS'
      ],
      allowedHeaders: [
        'Content-Type',
        'Authorization'
      ]
    })
  );

  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      time: new Date().toISOString()
    });
  });

  // API rate limiter
  app.use('/api', apiLimiter);

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api/auctions', auctionRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/rooms', roomRoutes);
  app.use('/api/seasons', seasonRoutes);

  // API not found
  app.use('/api', notFound);

  // Optional frontend serving
  const dist = path.resolve(
    env.backendRoot,
    '..',
    'frontend',
    'dist'
  );

  if (fs.existsSync(dist)) {
    app.use(express.static(dist));

    app.get('*', (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  // Error handler
  app.use(errorHandler);

  return app;
}
