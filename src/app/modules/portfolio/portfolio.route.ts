import { Router } from 'express';
import {
  contactHandler,
  deleteMessageHandler,
  deleteVisitorHandler,
  getAdminStatsHandler,
  listMessagesHandler,
  listVisitorsHandler,
  publicStatsHandler,
  recordVisitHandler,
  setMessageReadHandler,
  unreadCountHandler,
} from './portfolio.controller';
import { createRateLimiter } from '../../middleware/rateLimiter';
import {
  authenticateToken,
  requireAdmin,
  requireApproved,
} from '../../middleware/authMiddleware';

const PortfolioRouter = Router();

// Public endpoints (no auth) — per-IP in-memory limits via the shared
// limiter factory. Note: limits are per server instance (as elsewhere).
const visitLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  message: 'Too many visit pings. Please try again shortly.',
});
const publicStatsLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  message: 'Too many requests. Please try again shortly.',
});
const contactMinuteLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 3,
  message: 'Too many messages sent. Please wait a minute.',
});
const contactHourLimiter = createRateLimiter({
  windowMs: 60 * 60_000,
  maxRequests: 10,
  message: 'Too many messages sent. Please try again later.',
});

// ---- Public (portfolio client, different origin, no credentials) ----
PortfolioRouter.post('/visit', visitLimiter, recordVisitHandler);
PortfolioRouter.get('/public-stats', publicStatsLimiter, publicStatsHandler);
PortfolioRouter.post(
  '/contact',
  contactMinuteLimiter,
  contactHourLimiter,
  contactHandler,
);

// ---- Admin (owner inbox in MY DASH) ----
const adminOnly = [authenticateToken, requireApproved, requireAdmin];
PortfolioRouter.get('/stats', ...adminOnly, getAdminStatsHandler);
PortfolioRouter.get('/visitors', ...adminOnly, listVisitorsHandler);
PortfolioRouter.delete('/visitors/:id', ...adminOnly, deleteVisitorHandler);
PortfolioRouter.get('/messages', ...adminOnly, listMessagesHandler);
PortfolioRouter.get('/messages/unread-count', ...adminOnly, unreadCountHandler);
PortfolioRouter.patch('/messages/:id/read', ...adminOnly, setMessageReadHandler);
PortfolioRouter.delete('/messages/:id', ...adminOnly, deleteMessageHandler);

export default PortfolioRouter;
