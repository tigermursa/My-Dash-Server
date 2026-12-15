import { Request, Response } from 'express';
import * as screenTimeService from './screenTime.service';
import {
  MAX_DAILY_TARGET_MINUTES,
  MAX_ENTRY_MINUTES,
  MAX_NOTE_LENGTH,
  MIN_DAILY_TARGET_MINUTES,
  SCREEN_TIME_CATEGORIES,
  SCREEN_TIME_DURATIONS,
  ScreenTimeCategory,
  ScreenTimeDuration,
} from './screenTime.interface';

/**
 * Identity is derived from the authenticated token (req.user) — a userId in
 * params/query/body is never read, so one user cannot reach another user's
 * sessions or entries. All queries scope by that id.
 */
const tokenUserId = (req: Request): string | null =>
  (req as Request & { user?: { _id?: { toString(): string } } }).user?._id?.toString() ??
  null;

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

const isIntInRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' &&
  Number.isInteger(v) &&
  v >= min &&
  v <= max;

export const listSessionsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const sessions = await screenTimeService.listSessions(userId);
    res.status(200).json({ message: 'Screen time sessions fetched successfully', sessions });
  } catch (error) {
    serverError(res, error);
  }
};

export const getSessionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(400).json({ message: 'Invalid session id' });
      return;
    }
    const session = await screenTimeService.getSession(userId, id);
    if (!session) {
      res.status(404).json({ message: 'Screen time session not found' });
      return;
    }
    res.status(200).json({ message: 'Screen time session fetched successfully', session });
  } catch (error) {
    serverError(res, error);
  }
};

export const createSessionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const body = (req.body ?? {}) as {
      durationDays?: unknown;
      dailyTargetMinutes?: unknown;
    };
    if (
      !(SCREEN_TIME_DURATIONS as readonly unknown[]).includes(body.durationDays)
    ) {
      res.status(400).json({
        message: `durationDays must be one of: ${SCREEN_TIME_DURATIONS.join(', ')}`,
      });
      return;
    }
    if (
      !isIntInRange(
        body.dailyTargetMinutes,
        MIN_DAILY_TARGET_MINUTES,
        MAX_DAILY_TARGET_MINUTES,
      )
    ) {
      res.status(400).json({
        message: `dailyTargetMinutes must be an integer between ${MIN_DAILY_TARGET_MINUTES} and ${MAX_DAILY_TARGET_MINUTES}`,
      });
      return;
    }
    const session = await screenTimeService.createSession(
      userId,
      body.durationDays as ScreenTimeDuration,
      body.dailyTargetMinutes,
    );
    res.status(201).json({ message: 'Screen time session created successfully', session });
  } catch (error) {
    serverError(res, error);
  }
};

export const upsertEntryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id } = req.params;
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(400).json({ message: 'Invalid session id' });
      return;
    }
    const session = await screenTimeService.getSession(userId, id);
    if (!session) {
      res.status(404).json({ message: 'Screen time session not found' });
      return;
    }
    const body = (req.body ?? {}) as {
      date?: unknown;
      totalMinutes?: unknown;
      mainCategory?: unknown;
      note?: unknown;
    };
    if (!screenTimeService.isValidDateString(body.date)) {
      res.status(400).json({ message: 'date must be a valid YYYY-MM-DD date' });
      return;
    }
    if (body.date < session.startDate || body.date > session.endDate) {
      res.status(400).json({
        message: 'date must be within the tracking session period',
      });
      return;
    }
    if (body.date > screenTimeService.getAppTodayISO()) {
      res.status(400).json({ message: 'Future dates cannot have screen-time records' });
      return;
    }
    if (!isIntInRange(body.totalMinutes, 0, MAX_ENTRY_MINUTES)) {
      res.status(400).json({
        message: `totalMinutes must be an integer between 0 and ${MAX_ENTRY_MINUTES}`,
      });
      return;
    }
    const mainCategory = (body.mainCategory ?? 'Other') as ScreenTimeCategory;
    if (!(SCREEN_TIME_CATEGORIES as readonly unknown[]).includes(mainCategory)) {
      res.status(400).json({
        message: `mainCategory must be one of: ${SCREEN_TIME_CATEGORIES.join(', ')}`,
      });
      return;
    }
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    if (note.length > MAX_NOTE_LENGTH) {
      res.status(400).json({
        message: `note must be at most ${MAX_NOTE_LENGTH} characters`,
      });
      return;
    }
    const updated = await screenTimeService.upsertEntry(userId, id, {
      date: body.date,
      totalMinutes: body.totalMinutes,
      mainCategory,
      note,
    });
    if (!updated) {
      res.status(404).json({ message: 'Screen time session not found' });
      return;
    }
    res.status(200).json({ message: 'Daily screen time saved successfully', session: updated });
  } catch (error) {
    serverError(res, error);
  }
};
