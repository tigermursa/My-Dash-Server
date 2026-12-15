import { Request, Response } from 'express';
import * as weeklyReviewService from './weeklyReview.service';
import { MAX_GOALS, MAX_REFLECTION_LENGTH } from './weeklyReview.interface';

/**
 * Identity is derived ONLY from the verified token (req.user). Reflections
 * are private per-user records; a client-supplied userId is never read.
 * Demo accounts are blocked at the mount (blockDemoAccess) because a
 * shared demo account must not store personal reflections.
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

/** Parse + validate the :weekStart param (must be a Monday, YYYY-MM-DD). */
const parseWeekStart = (req: Request, res: Response): string | null => {
  const { weekStart } = req.params;
  if (!weeklyReviewService.isValidDateString(weekStart)) {
    res.status(400).json({ message: 'weekStart must be a valid YYYY-MM-DD date' });
    return null;
  }
  if (!weeklyReviewService.isMonday(weekStart)) {
    res.status(400).json({ message: 'weekStart must be a Monday' });
    return null;
  }
  return weekStart;
};

export const getWeekHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const weekStart = parseWeekStart(req, res);
    if (!weekStart) return;
    const [review, summary, goalCandidates] = await Promise.all([
      weeklyReviewService.getReview(userId, weekStart),
      weeklyReviewService.getWeeklySummary(userId, weekStart),
      weeklyReviewService.listGoalCandidates(userId),
    ]);
    res.status(200).json({
      message: 'Weekly review fetched successfully',
      weekStart,
      weekEnd: summary.weekEnd,
      currentWeekStart: weeklyReviewService.currentWeekStart(),
      review,
      summary,
      goalCandidates,
    });
  } catch (error) {
    serverError(res, error);
  }
};

const cleanReflection = (
  v: unknown,
  field: string,
  res: Response,
): string | null => {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || v.trim().length > MAX_REFLECTION_LENGTH) {
    res.status(400).json({
      message: `${field} must be a string of at most ${MAX_REFLECTION_LENGTH} characters`,
    });
    return null;
  }
  return v.trim();
};

export const putWeekHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const weekStart = parseWeekStart(req, res);
    if (!weekStart) return;
    const body = (req.body ?? {}) as Record<string, unknown>;

    const accomplished = cleanReflection(body.accomplished, 'accomplished', res);
    if (accomplished === null) return;
    const improve = cleanReflection(body.improve, 'improve', res);
    if (improve === null) return;
    const focusNext = cleanReflection(body.focusNext, 'focusNext', res);
    if (focusNext === null) return;

    let goalTaskIds: string[] = [];
    if (body.goalTaskIds !== undefined) {
      if (!Array.isArray(body.goalTaskIds)) {
        res.status(400).json({ message: 'goalTaskIds must be an array' });
        return;
      }
      if (body.goalTaskIds.length > MAX_GOALS) {
        res.status(400).json({
          message: `At most ${MAX_GOALS} goals may be selected`,
        });
        return;
      }
      if (body.goalTaskIds.some((id) => typeof id !== 'string')) {
        res.status(400).json({ message: 'goalTaskIds must contain task id strings' });
        return;
      }
      goalTaskIds = body.goalTaskIds as string[];
    }

    const result = await weeklyReviewService.upsertReview(userId, weekStart, {
      accomplished,
      improve,
      focusNext,
      goalTaskIds,
    });
    if (!result.ok) {
      res.status(400).json({
        message: 'Some selected goals do not belong to your tasks',
        code: 'INVALID_GOAL_TASKS',
        invalidIds: result.invalidIds,
      });
      return;
    }
    res.status(200).json({
      message: 'Weekly review saved successfully',
      review: result.review,
    });
  } catch (error) {
    serverError(res, error);
  }
};
