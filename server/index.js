import './loadEnv.js';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { connectDB, isMongoConnected } from './db.js';
import alertRoutes from './routes/alerts.js';
import authRoutes from './routes/auth.js';
import cronRoutes from './routes/cron.js';
import dashboardRoutes from './routes/dashboard.js';
import productRoutes from './routes/products.js';
import wishlistRoutes from './routes/wishlist.js';
import { isSerperConfigured } from './services/crossStoreMatcher.js';
import { getLastPriceCheckAt, startPriceMonitorScheduler } from './services/priceMonitor.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set(
    (process.env.CLIENT_URL || 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    allowedOrigins.add('http://localhost:5173');
    allowedOrigins.add('http://127.0.0.1:5173');
  }

  // Middleware
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        const isDevLocalhost =
          isDev && /^http:\/\/(localhost|127\.0\.0\.1):517\d$/.test(origin || '');
        if (!origin || allowedOrigins.has(origin) || isDevLocalhost) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} not allowed by CORS`));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json());
  app.use(cookieParser());

  // Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/wishlist', wishlistRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/cron', cronRoutes);

  // Health check
  app.get('/api/health', (_req, res) => {
    const dbConnected = isMongoConnected();
    return res.json({
      status: dbConnected || process.env.NODE_ENV !== 'production' ? 'ok' : 'degraded',
      dbConnected,
      uptime: Math.floor(process.uptime()),
      lastPriceCheckAt: getLastPriceCheckAt(),
      serperConfigured: isSerperConfigured(),
    });
  });

  return app;
}

const isMainModule =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMainModule) {
  const PORT = process.env.PORT || 5001;
  connectDB();
  const app = createApp();

  app.listen(PORT, () => {
    console.log(`🚀 Compario Server running on http://localhost:${PORT}`);
    console.log(`🔎 Serper Google Shopping India configured: ${isSerperConfigured()}`);
    startPriceMonitorScheduler();
  });
}
