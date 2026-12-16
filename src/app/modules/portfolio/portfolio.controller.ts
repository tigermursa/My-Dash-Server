import { Request, Response } from 'express';
import * as portfolioService from './portfolio.service';
import { notifyNewMessage, notifyNewVisitor } from './portfolio.discord';
import {
  EMAIL_RE,
  MESSAGE_MAX,
  MESSAGE_MIN,
  NAME_MAX,
  REFERRER_MAX,
  SUBJECT_MAX,
  USER_AGENT_MAX,
  VISITOR_ID_RE,
} from './portfolio.interface';

/**
 * Envelope: `{ success: true, data }` for visit/public-stats/admin reads,
 * `{ success: true, message }` for contact/delete acks,
 * `{ success: true, portfolioMessage }` for mark-read.
 * Public endpoints are unauthenticated (rate-limited in the router);
 * admin endpoints sit behind authenticateToken+requireApproved+requireAdmin.
 * Raw IPs are never stored or returned — only sha256(ip+salt) hashes.
 */

const serverError = (res: Response, error: unknown) =>
  res.status(500).json({
    success: false,
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred',
  });

const trunc = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : '';

const clientMeta = (req: Request) => ({
  ipHash: portfolioService.hashIp(req.ip ?? ''),
  userAgent: trunc(req.get('user-agent'), USER_AGENT_MAX),
  referrer: trunc(req.get('referer') ?? req.get('referrer'), REFERRER_MAX),
});

/* ---------------- Public ---------------- */

export const recordVisitHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim() : '';
    if (!VISITOR_ID_RE.test(visitorId)) {
      res.status(400).json({
        success: false,
        message: 'visitorId (UUID v4) is required',
      });
      return;
    }
    const isOwner = body.isOwner === true;
    const meta = clientMeta(req);
    const result = await portfolioService.recordVisit({
      visitorId,
      isOwner,
      ...meta,
    });

    // First-ever visit only, never the owner. AWAITED BEFORE responding:
    // Vercel freezes the function once the response is sent, so an
    // unawaited webhook can be killed mid-flight. Failure never affects
    // the API result (notify* catches internally; double-guarded here).
    if (result.isNewVisitor && !isOwner) {
      try {
        await notifyNewVisitor({
          totalVisitors: result.totalVisitors,
          todayVisitors: result.todayVisitors,
          referrer: meta.referrer,
          userAgent: meta.userAgent,
        });
      } catch (err) {
        console.error('[portfolio-webhook] failed:', (err as Error)?.message);
      }
    }

    res.status(200).json({
      success: true,
      data: { ...result, isOwner },
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const publicStatsHandler = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const data = await portfolioService.getPublicStats();
    res.status(200).json({ success: true, data });
  } catch (error) {
    serverError(res, error);
  }
};

export const contactHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    // Honeypot: bots fill the hidden `website` field. Pretend success.
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      res.status(200).json({ success: true, message: 'Message sent successfully' });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (name.length < 1 || name.length > NAME_MAX) {
      res.status(400).json({ success: false, message: `Name is required (max ${NAME_MAX} characters)` });
      return;
    }
    // Email is OPTIONAL: empty/missing is accepted and stored as '';
    // a provided value must still be a valid address.
    if (email.length > 0 && (!EMAIL_RE.test(email) || email.length > 254)) {
      res.status(400).json({
        success: false,
        message: 'Email must be a valid email address',
      });
      return;
    }
    if (subject.length > SUBJECT_MAX) {
      res.status(400).json({ success: false, message: `Subject must be at most ${SUBJECT_MAX} characters` });
      return;
    }
    if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) {
      res.status(400).json({
        success: false,
        message: `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters`,
      });
      return;
    }

    const meta = clientMeta(req);
    const visitorId =
      typeof body.visitorId === 'string' && VISITOR_ID_RE.test(body.visitorId.trim())
        ? body.visitorId.trim()
        : '';
    const saved = await portfolioService.createMessage({
      name,
      email,
      subject,
      message,
      ...meta,
      visitorId,
    });

    // AWAITED BEFORE responding (Vercel serverless freeze fix): ~0.3–0.8s
    // extra latency is fine; the message must actually reach Discord.
    // notifyNewMessage catches its own errors (3s abort cap), and this
    // try/catch guarantees the API still returns 200 on any failure.
    try {
      await notifyNewMessage({
        name: saved.name,
        email: saved.email ?? '',
        subject: saved.subject ?? '',
        message: saved.message,
      });
    } catch (err) {
      console.error('[portfolio-webhook] failed:', (err as Error)?.message);
    }

    res.status(200).json({ success: true, message: 'Message sent successfully' });
  } catch (error) {
    serverError(res, error);
  }
};

/* ---------------- Admin ---------------- */

const parsePagination = (req: Request): { page: number; limit: number } => {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, parseInt(String(req.query.limit ?? '20'), 10) || 20),
  );
  return { page, limit };
};

export const getAdminStatsHandler = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const data = await portfolioService.getAdminStats();
    res.status(200).json({ success: true, data });
  } catch (error) {
    serverError(res, error);
  }
};

export const listVisitorsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { page, limit } = parsePagination(req);
    const includeOwner = req.query.includeOwner === 'true';
    const data = await portfolioService.listVisitors({ page, limit, includeOwner });
    res.status(200).json({ success: true, data });
  } catch (error) {
    serverError(res, error);
  }
};

export const listMessagesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { page, limit } = parsePagination(req);
    const readParam = String(req.query.read ?? 'all');
    const read: portfolioService.MessageFilter =
      readParam === 'read' || readParam === 'unread' ? readParam : 'all';
    const search =
      typeof req.query.search === 'string' && req.query.search.trim()
        ? req.query.search.trim().slice(0, 100)
        : undefined;
    const data = await portfolioService.listMessages({ page, limit, read, search });
    res.status(200).json({ success: true, data });
  } catch (error) {
    serverError(res, error);
  }
};

export const unreadCountHandler = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const unreadCount = await portfolioService.getUnreadCount();
    res.status(200).json({ success: true, data: { unreadCount } });
  } catch (error) {
    serverError(res, error);
  }
};

export const setMessageReadHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { read } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof read !== 'boolean') {
      res.status(400).json({ success: false, message: 'read must be a boolean' });
      return;
    }
    const portfolioMessage = await portfolioService.setMessageRead(
      req.params.id,
      read,
    );
    if (!portfolioMessage) {
      res.status(404).json({ success: false, message: 'Message not found' });
      return;
    }
    res.status(200).json({ success: true, portfolioMessage });
  } catch (error) {
    serverError(res, error);
  }
};

export const deleteMessageHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const ok = await portfolioService.deleteMessage(req.params.id);
    if (!ok) {
      res.status(404).json({ success: false, message: 'Message not found' });
      return;
    }
    res.status(200).json({ success: true, message: 'Message deleted' });
  } catch (error) {
    serverError(res, error);
  }
};

export const deleteVisitorHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const ok = await portfolioService.deleteVisitor(req.params.id);
    if (!ok) {
      res.status(404).json({ success: false, message: 'Visitor not found' });
      return;
    }
    res.status(200).json({ success: true, message: 'Visitor deleted' });
  } catch (error) {
    serverError(res, error);
  }
};
