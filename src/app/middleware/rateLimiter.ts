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

  // Entries are kept per client key; prune expired ones periodically so a
  // long-running process does not grow the map without bound.
  let lastSweep = 0;
  const sweep = (now: number) => {
    if (now - lastSweep < Math.min(windowMs, 60_000)) return;
    lastSweep = now;
    for (const [key, entry] of store) {
      if (now > entry.resetAt) store.delete(key);
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const key =
      keyFn?.(req) || req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    sweep(now);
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
