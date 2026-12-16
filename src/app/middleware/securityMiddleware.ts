import { NextFunction, Request, Response } from 'express';

/**
 * Normalize an origin to exactly what a browser sends in `Origin`:
 * lowercase scheme/host, no trailing slash and no path. Browsers NEVER
 * send a trailing slash, so `http://localhost:5174/` in an env var would
 * silently never match (real prod CORS bug, 2026-12-16).
 */
export const normalizeOrigin = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return '';
  try {
    const url = new URL(trimmed);
    if (url.origin && url.origin !== 'null') {
      return url.origin;
    }
    // Custom standard schemes (e.g. Electron's `app://my-dash`) report
    // `url.origin === 'null'` in Node's WHATWG URL parser.
    if (url.protocol && url.host) {
      return `${url.protocol}//${url.host}`.toLowerCase();
    }
  } catch {
    /* fall through */
  }
  return trimmed.replace(/\/+$/, '');
};

/**
 * Public portfolio site origins (env PORTFOLIO_ORIGIN, comma-separated).
 * The portfolio is a public client of /api/v22/portfolio (no auth), so its
 * origin must be in BOTH the CORS allowlist and the CSRF origin guard —
 * both read CORS_ORIGINS below. Owner sets this once the portfolio deploys.
 */
export const PORTFOLIO_ORIGINS: string[] = (process.env.PORTFOLIO_ORIGIN ?? '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

export const CORS_ORIGINS = [
  'https://my-dash-ten.vercel.app',
  'https://my-duty.vercel.app',
  'https://mrdocz.vercel.app',
  'https://mrwebz.vercel.app',
  'http://localhost:5173',
  // Electron desktop renderer (custom standard scheme, see docs/ELECTRON_DESKTOP.md)
  'app://my-dash',
  ...PORTFOLIO_ORIGINS,
]
  .map(normalizeOrigin)
  .filter(Boolean);

/**
 * Baseline security headers for API responses (no helmet dependency).
 * CSP allows no scripts; inline style kept only for the static status page.
 */
export const securityHeaders = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  // Authenticated API responses are private: never store them in HTTP caches.
  // Without this, Express' ETag + heuristic caching makes browsers (notably
  // Electron's custom-scheme renderer) surface empty 304 responses to fetch().
  if (req.path.startsWith('/api')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()',
  );
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
  }
  next();
};

/**
 * CSRF defense-in-depth for cookie-authenticated APIs: state-changing
 * requests carrying an Origin header must come from a trusted ORIGINs list.
 * Requests without an Origin (curl/native apps) are unaffected; the JSON-only
 * API + CORS allowlist already block classic cross-site form posts.
 */
export const csrfOriginGuard = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  if (origin && !CORS_ORIGINS.includes(normalizeOrigin(origin))) {
    res.status(403).json({ message: 'Forbidden: Untrusted origin.' });
    return;
  }
  next();
};

const hasOperatorKey = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(hasOperatorKey);
  if (value && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).some(
      ([key, v]) => key.startsWith('$') || key.includes('.') || hasOperatorKey(v),
    );
  }
  return false;
};

/**
 * Rejects MongoDB operator / dotted-path keys anywhere in the request body
 * (e.g. {"$set": {...}}, {"a.b": 1}) and nested objects in the query string
 * (e.g. ?email[$ne]=x). Legitimate API payloads never use such keys.
 */
export const rejectOperatorKeys = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (req.body && typeof req.body === 'object' && hasOperatorKey(req.body)) {
    res.status(400).json({ message: 'Invalid request body.' });
    return;
  }
  const queryValues = Object.values(req.query);
  if (
    queryValues.some(
      (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
    )
  ) {
    res.status(400).json({ message: 'Invalid query parameters.' });
    return;
  }
  next();
};
