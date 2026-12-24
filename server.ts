import path from 'path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import { connectDatabase, isMongoConnected } from './server/config/db';
import { env, validateProductionEnv } from './server/config/env';
import { getStore, hydrateStoreFromMongo } from './server/data/repository';
import { noSqlSanitizerMiddleware, verifyCookieCsrf } from './server/middleware/auth';
import adminRoutes from './server/routes/adminRoutes';
import authRoutes from './server/routes/authRoutes';
import { bookingRouter, invoiceRouter, paymentRouter } from './server/routes/bookingPaymentRoutes';
import enquiryRoutes from './server/routes/enquiryRoutes';
import publicRoutes from './server/routes/publicRoutes';
import quotationRoutes from './server/routes/quotationRoutes';
import uploadRoutes from './server/routes/uploadRoutes';

async function bootstrap() {
  validateProductionEnv();
  const dbResult = await connectDatabase();
  if (dbResult.mode === 'mongodb' && isMongoConnected()) {
    await hydrateStoreFromMongo();
  } else {
    // Ensure local seed store is initialized on boot in non-Mongo dev/preview
    getStore();
  }

  const app = express();
  app.set('trust proxy', 1);

  // Security headers (configured for cross-origin preview iframe compatibility)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );

  // Explicit CORS (reflect request origin when allowlisted; never wildcard with credentials)
  const normalizedAppUrl = env.appUrl.replace(/\/+$/, '');
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalizedOrigin = origin.replace(/\/+$/, '');
        if (
          normalizedOrigin.includes('localhost') ||
          normalizedOrigin.includes('127.0.0.1') ||
          normalizedOrigin.endsWith('.run.app') ||
          normalizedOrigin === normalizedAppUrl ||
          env.corsAllowedOrigins.includes(normalizedOrigin)
        ) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());

  // Capture raw request body strictly for Razorpay webhook HMAC verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: Request & { rawBody?: Buffer }, _res, buf) => {
        if (req.originalUrl === '/api/payments/webhook') {
          req.rawBody = Buffer.from(buf);
        }
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.use(noSqlSanitizerMiddleware);
  app.use(verifyCookieCsrf);

  // General API rate limit
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 600,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'kaveri-buildcraft-api',
      databaseMode: isMongoConnected() ? 'mongodb_atlas' : 'local_store',
    });
  });

  // Mount modular REST API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/enquiries', enquiryRoutes);
  app.use('/api/quotations', quotationRoutes);
  app.use('/api/bookings', bookingRouter);
  app.use('/api/payments', paymentRouter);
  app.use('/api/invoices', invoiceRouter);
  app.use('/api/admin', adminRoutes);

  // Unknown API route 404
  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend middleware (Vite in dev, static dist in production)
  if (env.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Centralized error handler (never leaks stack traces)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
    }
  });

  app.listen(env.port, '0.0.0.0', () => {
    console.log(`[Server] Kaveri Buildcraft running on http://0.0.0.0:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Fatal]', err);
  process.exit(1);
});
