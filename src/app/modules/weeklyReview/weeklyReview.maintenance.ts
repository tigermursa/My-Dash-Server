import { NextFunction, Request, Response, Router } from 'express';
import crypto from 'crypto';
import { runCompletedTaskCleanup } from './weeklyReview.cleanup';

/**
 * Server-only maintenance endpoint for Vercel Cron:
 *   GET/POST /api/internal/cleanup/completed-tasks
 * Auth: `Authorization: Bearer <CRON_SECRET>` (env, server-only — never
 * exposed to the frontend). Fails closed (503) when CRON_SECRET is unset.
 * Schedule lives in my-dash-backend/vercel.json (daily). This mount is
 * intentionally OUTSIDE the JWT-protected stacks in app.ts.
 */
const MainenanceRouter = Router();

const secretMatches = (provided: string, expected: string): boolean => {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const requireCronSecret = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    res.status(503).json({
      success: false,
      message: 'Cleanup cron is not configured (set CRON_SECRET).',
      code: 'CRON_NOT_CONFIGURED',
    });
    return;
  }
  const header = req.get('authorization') ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!provided || !secretMatches(provided, secret)) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }
  next();
};

const handler = async (_req: Request, res: Response): Promise<void> => {
  try {
    const report = await runCompletedTaskCleanup();
    res.status(200).json({ success: true, report });
  } catch (error) {
    console.error(
      `[cleanup] fatal: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    res.status(500).json({ success: false, message: 'Cleanup failed' });
  }
};

MainenanceRouter.get('/cleanup/completed-tasks', requireCronSecret, handler);
MainenanceRouter.post('/cleanup/completed-tasks', requireCronSecret, handler);

export default MainenanceRouter;
