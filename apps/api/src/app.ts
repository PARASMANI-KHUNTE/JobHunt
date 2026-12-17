import express, { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { healthRouter } from './routes/health.ts';
import { v1Router } from './routes/v1.ts';
import { verifyJwtHs256 } from './services/jwt.ts';
import { createRateLimiter } from './middleware/rateLimiter.ts';

export function createApiApp(): Express {
  const app = express();

  // Disable the framework fingerprint header
  app.disable('x-powered-by');

  app.use(express.json({ limit: '10mb' }));

  // Baseline security headers (dependency-free; allow preview iframe on non-API HTML routes)
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    }
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: Number(process.env.RATE_LIMIT_AUTH_MAX) || 30,
    keyPrefix: 'auth',
  });
  const heavyOpRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: Number(process.env.RATE_LIMIT_HEAVY_MAX) || 20,
    keyPrefix: 'heavy',
  });
  app.use('/api/v1/auth', authRateLimiter);
  app.use('/api/v1/profile/resume/parse', heavyOpRateLimiter);
  app.use('/api/v1/jobs/poll-live', heavyOpRateLimiter);
  app.use('/api/v1/jobs/discover', heavyOpRateLimiter);
  app.use('/api/v1/jobs/:id/apply-bot', heavyOpRateLimiter);
  app.use('/api/v1/agents/run', heavyOpRateLimiter);

  // Correlation Request ID and Structured Logging Middleware (Phase 10)
  app.use((req: Request, res: Response, next: NextFunction) => {
    // Only accept sanitized request IDs to prevent log injection via forged headers
    const rawId = req.headers['x-request-id']?.toString() || '';
    const requestId = /^[A-Za-z0-9_-]{1,64}$/.test(rawId)
      ? rawId
      : `req_${crypto.randomBytes(6).toString('hex')}`;
    res.setHeader('X-Request-Id', requestId);
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      if (req.path.startsWith('/api') || req.path.startsWith('/health')) {
        if (process.env.NODE_ENV !== 'test') {
          console.log(
            `[HTTP] [${requestId}] ${req.method} ${req.path} ${res.statusCode} ${duration}ms`
          );
        }
      }
    });
    next();
  });

  // Authentication Middleware (Phase 10)
  // - Verifies a signed JWT from the Authorization Bearer header.
  // - In production, requires a valid signed JWT on all /api/v1 routes.
  // - In development and test, accepts a dev-session-token for compatibility.
  const isProduction = process.env.NODE_ENV === 'production';
  app.use((req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers['authorization'] || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!isProduction) {
      // Allow dev/test mode with explicit dev token
      if (token === 'dev-session-token') return next();
      if (!token) return next(); // no auth in dev/test = permissive
      return res.status(401).json({
        error: { code: 'AUTH_INVALID', message: 'Invalid or expired token' },
      });
    }
    // Production: require a valid HS256 JWT signed with JWT_SECRET
    if (!token) {
      return res.status(401).json({
        error: { code: 'AUTH_REQUIRED', message: 'Authentication required' },
      });
    }
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret || jwtSecret.trim().length < 32) {
      return res.status(500).json({
        error: { code: 'AUTH_MISCONFIGURED', message: 'Server JWT secret is not configured' },
      });
    }
    const verified = verifyJwtHs256(token, jwtSecret);
    if (!verified.valid) {
      return res.status(401).json({
        error: { code: 'AUTH_INVALID', message: 'Invalid or expired token' },
      });
    }
    (req as any).auth = verified.payload;
    next();
  });

  // Mount Health & Diagnostics Routes
  app.use('/health', healthRouter);
  app.use('/api', healthRouter);

  // Mount Canonical /api/v1 REST Endpoints (Phases 1–10)
  app.use('/api/v1', v1Router);

  // 404 Handler for unmatched API routes
  app.use('/api/*', (req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Endpoint ${req.method} ${req.originalUrl} not found`,
        details: [],
      },
    });
  });

  // Global Error Handler (Never exposes internal stack traces in responses)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]:', err.message);
    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message:
          process.env.NODE_ENV === 'production'
            ? 'An unexpected error occurred'
            : err.message,
      },
    });
  });

  return app;
}
