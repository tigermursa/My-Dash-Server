import { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

/**
 * Lightweight in-memory rate limiter for authentication endpoints.
 */
export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  message?: string;
  keyFn?: (req: Request) => string;
}) {
  const store = new Map<string, RateLimitEntry>();
  const {
    windowMs,
    maxRequests,
    message = 'Too many requests. Please try again later.',
    keyFn,
  } = options;

  return (req: Request, res: Response, next: NextFunction): void => {
    const key =
      keyFn?.(req) || req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = store.get(key);

    if (!existing || now > existing.resetAt) {
      store.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        message,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
