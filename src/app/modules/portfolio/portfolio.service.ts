import crypto from 'crypto';
import mongoose from 'mongoose';
import { PortfolioMessage, PortfolioVisitor } from './portfolio.model';
import { getAppTodayISO } from '../screenTime/screenTime.service';

/**
 * Envelope style for this module: `{ success: true, data }` for public +
 * admin stats/list reads; `{ success, portfolioMessage }` for message
 * mutations; `{ success: true, message }` for contact/delete acks.
 * (Documented in BACKEND_API_REFERENCE.md.)
 */

/** sha256(ip + salt). Salt from env PORTFOLIO_IP_SALT; falls back to a
 *  fixed constant (documented — set a real salt in production). */
export const FALLBACK_IP_SALT = 'mydash-portfolio-ip-salt-v1';

export const hashIp = (ip: string): string => {
  const salt = process.env.PORTFOLIO_IP_SALT?.trim() || FALLBACK_IP_SALT;
  return crypto.createHash('sha256').update(`${ip}${salt}`).digest('hex');
};

/** Start of today (Asia/Dhaka = UTC+6, no DST) as an instant. */
export const startOfTodayDhaka = (): Date =>
  new Date(`${getAppTodayISO()}T00:00:00+06:00`);

const DAY_MS = 86_400_000;

export interface VisitResult {
  isNewVisitor: boolean;
  yourVisitCount: number;
  totalVisitors: number;
  todayVisitors: number;
}

export const recordVisit = async (input: {
  visitorId: string;
  isOwner: boolean;
  ipHash: string;
  userAgent: string;
  referrer: string;
}): Promise<VisitResult> => {
  const now = new Date();
  const doc = await PortfolioVisitor.findOneAndUpdate(
    { visitorId: input.visitorId },
    {
      $set: { lastSeenAt: now, isOwner: input.isOwner },
      // NOTE: no visitCount in $setOnInsert — it conflicts with $inc.
      // On insert, $inc creates visitCount=1 (=> isNewVisitor check).
      $setOnInsert: {
        firstSeenAt: now,
        ipHash: input.ipHash,
        userAgent: input.userAgent,
        referrer: input.referrer,
      },
      $inc: { visitCount: 1 },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).exec();

  const todayStart = startOfTodayDhaka();
  const [totalVisitors, todayVisitors] = await Promise.all([
    PortfolioVisitor.countDocuments({ isOwner: false }).exec(),
    PortfolioVisitor.countDocuments({
      isOwner: false,
      firstSeenAt: { $gte: todayStart },
    }).exec(),
  ]);

  return {
    isNewVisitor: doc.visitCount === 1,
    yourVisitCount: doc.visitCount,
    totalVisitors,
    todayVisitors,
  };
};

export const getPublicStats = async (): Promise<{
  totalVisitors: number;
  todayVisitors: number;
}> => {
  const todayStart = startOfTodayDhaka();
  const [totalVisitors, todayVisitors] = await Promise.all([
    PortfolioVisitor.countDocuments({ isOwner: false }).exec(),
    PortfolioVisitor.countDocuments({
      isOwner: false,
      firstSeenAt: { $gte: todayStart },
    }).exec(),
  ]);
  return { totalVisitors, todayVisitors };
};

export interface CreateMessageInput {
  name: string;
  email: string;
  subject: string;
  message: string;
  ipHash: string;
  userAgent: string;
  referrer: string;
  visitorId: string;
}

export const createMessage = async (input: CreateMessageInput) =>
  PortfolioMessage.create({ ...input, read: false, readAt: null });

/* ---------------- Admin ---------------- */

export const getAdminStats = async () => {
  const todayStart = startOfTodayDhaka();
  const weekStart = new Date(todayStart.getTime() - 6 * DAY_MS);
  const [
    totalUniqueVisitors,
    visitAgg,
    todayVisitors,
    weekVisitors,
    totalMessages,
    unreadMessages,
    todayMessages,
    ownerVisits,
  ] = await Promise.all([
    PortfolioVisitor.countDocuments({ isOwner: false }).exec(),
    PortfolioVisitor.aggregate<{ total: number }>([
      { $match: { isOwner: false } },
      { $group: { _id: null, total: { $sum: '$visitCount' } } },
    ]),
    PortfolioVisitor.countDocuments({
      isOwner: false,
      firstSeenAt: { $gte: todayStart },
    }).exec(),
    PortfolioVisitor.countDocuments({
      isOwner: false,
      firstSeenAt: { $gte: weekStart },
    }).exec(),
    PortfolioMessage.countDocuments({}).exec(),
    PortfolioMessage.countDocuments({ read: false }).exec(),
    PortfolioMessage.countDocuments({ createdAt: { $gte: todayStart } }).exec(),
    PortfolioVisitor.countDocuments({ isOwner: true }).exec(),
  ]);
  return {
    totalUniqueVisitors,
    totalVisitPings: visitAgg[0]?.total ?? 0,
    todayVisitors,
    weekVisitors,
    totalMessages,
    unreadMessages,
    todayMessages,
    ownerVisits,
  };
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const listVisitors = async (input: {
  page: number;
  limit: number;
  includeOwner: boolean;
}) => {
  const filter: Record<string, unknown> = input.includeOwner
    ? {}
    : { isOwner: false };
  const [visitors, total] = await Promise.all([
    PortfolioVisitor.find(filter)
      .sort({ lastSeenAt: -1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean()
      .exec(),
    PortfolioVisitor.countDocuments(filter).exec(),
  ]);
  return {
    visitors: visitors.map((v) => ({
      _id: String(v._id),
      visitorId: v.visitorId,
      firstSeenAt: v.firstSeenAt,
      lastSeenAt: v.lastSeenAt,
      visitCount: v.visitCount,
      isOwner: v.isOwner === true,
      referrer: v.referrer ?? '',
      userAgent: v.userAgent ?? '',
      // ipHash intentionally NOT exposed to any client.
    })),
    total,
    page: input.page,
    limit: input.limit,
  };
};

export type MessageFilter = 'all' | 'read' | 'unread';

export const listMessages = async (input: {
  page: number;
  limit: number;
  read: MessageFilter;
  search?: string;
}) => {
  const filter: Record<string, unknown> = {};
  if (input.read === 'read') filter.read = true;
  else if (input.read === 'unread') filter.read = false;
  if (input.search) {
    const rx = new RegExp(escapeRegExp(input.search), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { subject: rx }, { message: rx }];
  }
  const [messages, total, unreadCount] = await Promise.all([
    PortfolioMessage.find(filter)
      .sort({ createdAt: -1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean()
      .exec(),
    PortfolioMessage.countDocuments(filter).exec(),
    PortfolioMessage.countDocuments({ read: false }).exec(),
  ]);
  return {
    messages: messages.map((m) => ({
      _id: String(m._id),
      name: m.name,
      email: m.email,
      subject: m.subject ?? '',
      message: m.message,
      referrer: m.referrer ?? '',
      visitorId: m.visitorId ?? '',
      read: m.read === true,
      readAt: m.readAt ?? null,
      createdAt: m.createdAt,
    })),
    total,
    page: input.page,
    limit: input.limit,
    unreadCount,
  };
};

export const getUnreadCount = async (): Promise<number> =>
  PortfolioMessage.countDocuments({ read: false }).exec();

export const setMessageRead = async (id: string, read: boolean) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const doc = await PortfolioMessage.findByIdAndUpdate(
    id,
    { $set: { read, readAt: read ? new Date() : null } },
    { new: true },
  ).exec();
  if (!doc) return null;
  return {
    _id: String(doc._id),
    read: doc.read === true,
    readAt: doc.readAt ?? null,
  };
};

export const deleteMessage = async (id: string): Promise<boolean> => {
  if (!mongoose.Types.ObjectId.isValid(id)) return false;
  const res = await PortfolioMessage.findByIdAndDelete(id).exec();
  return res != null;
};

export const deleteVisitor = async (id: string): Promise<boolean> => {
  if (!mongoose.Types.ObjectId.isValid(id)) return false;
  const res = await PortfolioVisitor.findByIdAndDelete(id).exec();
  return res != null;
};
