import { Request, Response } from 'express';
import * as salahService from './salah.service';
import {
  PRAYER_NAMES,
  PRAYER_STATUSES,
  PrayerName,
  PrayerStatus,
} from './salah.interface';

/**
 * Identity is derived from the authenticated token (req.user, set by
 * authenticateToken) — a userId in params/query/body is never read, so one
 * user cannot access another user's records. All queries scope by userId.
 */
const tokenUserId = (req: Request): string | null =>
  (req as Request & { user?: { _id?: { toString(): string } } }).user?._id?.toString() ??
  null;

/** Strict YYYY-MM-DD validation against real calendar components (no TZ shift). */
export const isValidDateString = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
  );
};

const daysBetween = (from: string, to: string): number => {
  const ms =
    new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime();
  return Math.round(ms / 86_400_000);
};

const serverError = (res: Response, error: unknown) =>
  res.status(500).json({
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred',
  });

const requireUserId = (req: Request, res: Response): string | null => {
  const userId = tokenUserId(req);
  if (!userId) {
    res.status(401).json({ message: 'Unauthorized' });
    return null;
  }
  return userId;
};

export const getRecordForDate = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { date } = req.params;
    if (!isValidDateString(date)) {
      res.status(400).json({ message: 'Date must be a valid YYYY-MM-DD date' });
      return;
    }
    const record = await salahService.getRecord(userId, date);
    res.status(200).json({ message: 'Salah record fetched successfully', record });
  } catch (error) {
    serverError(res, error);
  }
};

export const updatePrayerStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { date } = req.params;
    if (!isValidDateString(date)) {
      res.status(400).json({ message: 'Date must be a valid YYYY-MM-DD date' });
      return;
    }
    const { prayer, status } = (req.body ?? {}) as {
      prayer?: unknown;
      status?: unknown;
    };
    if (!(PRAYER_NAMES as readonly unknown[]).includes(prayer)) {
      res.status(400).json({
        message: `Prayer must be one of: ${PRAYER_NAMES.join(', ')}`,
      });
      return;
    }
    if (!(PRAYER_STATUSES as readonly unknown[]).includes(status)) {
      res.status(400).json({
        message: `Status must be one of: ${PRAYER_STATUSES.join(', ')}`,
      });
      return;
    }
    const record = await salahService.updatePrayer(
      userId,
      date,
      prayer as PrayerName,
      status as PrayerStatus,
    );
    res.status(200).json({ message: 'Salah record updated successfully', record });
  } catch (error) {
    serverError(res, error);
  }
};

export const getHistory = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { from, to } = req.query as { from?: unknown; to?: unknown };
    if (!isValidDateString(from) || !isValidDateString(to)) {
      res
        .status(400)
        .json({ message: 'Query from/to must be valid YYYY-MM-DD dates' });
      return;
    }
    if (daysBetween(from, to) < 0 || daysBetween(from, to) > 366) {
      res
        .status(400)
        .json({ message: 'Date range must be ascending and at most 366 days' });
      return;
    }
    const records = await salahService.getHistory(userId, from, to);
    res.status(200).json({ message: 'Salah history fetched successfully', records });
  } catch (error) {
    serverError(res, error);
  }
};

export const getPreference = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const enabled = await salahService.getPreference(userId);
    res.status(200).json({
      message: 'Salah Tracker preference fetched successfully',
      salahTrackerEnabled: enabled,
    });
  } catch (error) {
    serverError(res, error);
  }
};

export const updatePreference = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { enabled } = (req.body ?? {}) as { enabled?: unknown };
    if (typeof enabled !== 'boolean') {
      res.status(400).json({ message: 'enabled must be a boolean' });
      return;
    }
    const salahTrackerEnabled = await salahService.setPreference(userId, enabled);
    res.status(200).json({
      message: 'Salah Tracker preference updated successfully',
      salahTrackerEnabled,
    });
  } catch (error) {
    serverError(res, error);
  }
};
