import { NextFunction, Request, Response } from 'express';
import { User } from '../modules/user/user.model';
import TasksModel from '../modules/plan/plan.model';
import PersonalNoteModel from '../modules/notes/notes.model';
import NotepadModel from '../modules/notepad/notepad.model';
import { defaultContentNotePad } from '../data/defaultNotepadData';

/**
 * Demo-account authorization.
 *
 * Identity is derived ONLY from the server-side user record loaded by
 * `authenticateToken` (req.user): the internal `isDemo` flag, or the legacy
 * `role: 'demo'`. Client-supplied email/role/userId/demo hints are never
 * trusted. Demo users may read everything they own, but persistent writes
 * are rejected with 403 + code DEMO_RESTRICTED — except the two allowances
 * below, enforced atomically on the user document:
 *  - Todo (plan): only `title: 'todo'` tasks, max 4 active (counter claim).
 *  - Notes: ONE shared slot across PersonalNotes (v16, text+drawing+mixed)
 *    and the legacy Notepad text content (v4), claimed atomically.
 * Theme is local-storage only in the frontend and needs no API access.
 */

export const DEMO_RESTRICTED_MESSAGE =
  'This action is not available in Demo Mode. Create your own account to unlock this feature.';
export const DEMO_TODO_LIMIT_MESSAGE =
  'Demo Mode allows a maximum of 4 active daily tasks. You have reached the limit.';
export const DEMO_NOTE_LIMIT_MESSAGE =
  'Demo Mode allows only one active note, including text and drawing notes.';
export const DEMO_TODO_PERIOD_MESSAGE =
  'Only Daily Todo is available in Demo Mode.';

export const DEMO_MAX_TODOS = 4;

export const isDemoUser = (user: unknown): boolean => {
  if (!user || typeof user !== 'object') return false;
  const u = user as { isDemo?: unknown; role?: unknown };
  return u.isDemo === true || u.role === 'demo';
};

const denyDemo = (res: Response, message: string, code: string): void => {
  res.status(403).json({ success: false, message, code });
};

/** Simple per-user write rate limit for demo accounts (in-process). */
const writeWindows = new Map<string, { start: number; count: number }>();
const DEMO_WRITE_LIMIT = 120;
const DEMO_WRITE_WINDOW_MS = 60_000;

const demoWriteRateLimited = (userId: string): boolean => {
  const now = Date.now();
  const win = writeWindows.get(userId);
  if (!win || now - win.start >= DEMO_WRITE_WINDOW_MS) {
    writeWindows.set(userId, { start: now, count: 1 });
    return false;
  }
  win.count += 1;
  return win.count > DEMO_WRITE_LIMIT;
};

/**
 * Blocks every persistent write by demo accounts. GET/HEAD/OPTIONS pass.
 * Mount after authenticateToken on read-only feature routers.
 */
/**
 * Blocks demo accounts from a feature entirely (reads included) with the
 * standard DEMO_RESTRICTED response. Used for Screen Time Tracker, which
 * is unavailable to demo users on both reads and writes.
 */
export const blockDemoAccess = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const user = (req as any).user;
  if (user && isDemoUser(user)) {
    denyDemo(res, DEMO_RESTRICTED_MESSAGE, 'DEMO_RESTRICTED');
    return;
  }
  next();
};

export const blockDemoWrites = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const user = (req as any).user;
  if (!user || !isDemoUser(user)) {
    next();
    return;
  }
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  if (demoWriteRateLimited(user._id.toString())) {
    res.status(429).json({
      success: false,
      message: 'Too many demo requests. Please slow down and try again.',
      code: 'DEMO_RATE_LIMITED',
    });
    return;
  }
  denyDemo(res, DEMO_RESTRICTED_MESSAGE, 'DEMO_RESTRICTED');
};

/* ---------------- Todo (plan) atomic claims ---------------- */

const countActiveDemoTodos = async (userId: string): Promise<number> => {
  const doc = await TasksModel.findOne({ userID: userId }).lean();
  if (!doc) return 0;
  return doc.tasks.filter((t) => t.title === 'todo' && !t.isCompleted).length;
};

/** Atomically claim one of the 4 active-todo slots. False when full. */
export const claimDemoTodoSlot = async (userId: string): Promise<boolean> => {
  // Legacy docs may lack the counter; initialize it from the real count once.
  await User.updateOne(
    { _id: userId, demoTodoCount: { $exists: false } },
    { $set: { demoTodoCount: await countActiveDemoTodos(userId) } },
  );
  const claimed = await User.findOneAndUpdate(
    { _id: userId, demoTodoCount: { $lt: DEMO_MAX_TODOS } },
    { $inc: { demoTodoCount: 1 } },
  ).lean();
  return claimed !== null;
};

export const releaseDemoTodoSlot = async (userId: string): Promise<void> => {
  await User.updateOne(
    { _id: userId, demoTodoCount: { $gt: 0 } },
    { $inc: { demoTodoCount: -1 } },
  );
};

/** Load a demo user's task; returns the subdocument (lean) or null. */
export const findDemoTask = async (
  userId: string,
  taskId: string,
): Promise<{ title: string; isCompleted: boolean } | null> => {
  const doc = await TasksModel.findOne({ userID: userId }).lean();
  const task = doc?.tasks.find((t) => t._id.toString() === taskId);
  return task ? { title: task.title, isCompleted: task.isCompleted } : null;
};

/* ---------------- Shared single-note slot ---------------- */

/**
 * Every provisioned user gets the seeded default notepad text, so only
 * content that differs from that seed counts as a real legacy note.
 */
const hasLegacyNotepadContent = async (userId: string): Promise<boolean> => {
  const doc = await NotepadModel.findOne({ userId }).lean();
  const content = doc?.contentNotePad?.trim() ?? '';
  return content.length > 0 && content !== defaultContentNotePad.trim();
};

/**
 * Atomically claim the single shared note slot. A legacy Notepad text note
 * counts as occupying the slot. False when already taken.
 */
export const claimDemoNoteSlot = async (userId: string): Promise<boolean> => {
  if (await hasLegacyNotepadContent(userId)) {
    await User.updateOne({ _id: userId }, { $set: { demoNoteSlot: true } });
    return false;
  }
  const claimed = await User.findOneAndUpdate(
    { _id: userId, demoNoteSlot: { $ne: true } },
    { $set: { demoNoteSlot: true } },
  ).lean();
  return claimed !== null;
};

export const releaseDemoNoteSlot = async (userId: string): Promise<void> => {
  await User.updateOne({ _id: userId }, { $set: { demoNoteSlot: false } });
};

/**
 * Demo guard for plan (Todo) mutation routes. Non-demo users pass through.
 * Allowed for demo: create/edit/complete/delete/reorder of `todo` tasks
 * only, within the 4-active limit. Everything else is DEMO_RESTRICTED.
 */
export const demoPlanGuard = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = (req as any).user;
    if (!user || !isDemoUser(user)) {
      next();
      return;
    }
    const userId = user._id.toString();
    if (demoWriteRateLimited(userId)) {
      res.status(429).json({
        success: false,
        message: 'Too many demo requests. Please slow down and try again.',
        code: 'DEMO_RATE_LIMITED',
      });
      return;
    }

    const path = req.path;
    const body = (req.body ?? {}) as Record<string, any>;

    // Release a just-claimed slot if the handler ends in an error.
    const releaseOnError = () => {
      res.on('finish', () => {
        if (res.statusCode >= 400) void releaseDemoTodoSlot(userId);
      });
    };

    if (req.method === 'POST') {
      // create
      if (body?.task?.title !== 'todo') {
        denyDemo(res, DEMO_TODO_PERIOD_MESSAGE, 'DEMO_TODO_PERIOD_READ_ONLY');
        return;
      }
      if (!(await claimDemoTodoSlot(userId))) {
        denyDemo(res, DEMO_TODO_LIMIT_MESSAGE, 'DEMO_TODO_LIMIT_REACHED');
        return;
      }
      releaseOnError();
      next();
      return;
    }

    if (req.method === 'DELETE') {
      const task = body.taskId ? await findDemoTask(userId, String(body.taskId)) : null;
      if (!task || task.title !== 'todo') {
        denyDemo(res, DEMO_RESTRICTED_MESSAGE, 'DEMO_RESTRICTED');
        return;
      }
      if (!task.isCompleted) {
        res.on('finish', () => {
          if (res.statusCode < 400) void releaseDemoTodoSlot(userId);
        });
      }
      next();
      return;
    }

    if (req.method === 'PATCH' && path.includes('/completed')) {
      const task = body.taskId ? await findDemoTask(userId, String(body.taskId)) : null;
      if (!task || task.title !== 'todo') {
        denyDemo(res, DEMO_RESTRICTED_MESSAGE, 'DEMO_RESTRICTED');
        return;
      }
      // Toggling completed -> active needs a free slot; active -> completed frees one.
      if (task.isCompleted) {
        if (!(await claimDemoTodoSlot(userId))) {
          denyDemo(res, DEMO_TODO_LIMIT_MESSAGE, 'DEMO_TODO_LIMIT_REACHED');
          return;
        }
        releaseOnError();
      }
      if (!task.isCompleted) {
        res.on('finish', () => {
          if (res.statusCode < 400) void releaseDemoTodoSlot(userId);
        });
      }
      next();
      return;
    }

    if (req.method === 'PATCH' && path.includes('/reorder')) {
      const ids: unknown[] = Array.isArray(body.orderedIds) ? body.orderedIds : [];
      for (const id of ids) {
        const task = await findDemoTask(userId, String(id));
        if (!task || task.title !== 'todo') {
          denyDemo(res, DEMO_RESTRICTED_MESSAGE, 'DEMO_RESTRICTED');
          return;
        }
      }
      next();
      return;
    }

    if (req.method === 'PATCH') {
      // important / text edits: own daily todos only
      const task = body.taskId ? await findDemoTask(userId, String(body.taskId)) : null;
      if (!task || task.title !== 'todo') {
        denyDemo(res, DEMO_RESTRICTED_MESSAGE, 'DEMO_RESTRICTED');
        return;
      }
      next();
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
};

/** Demo guard for creating a PersonalNote (v16): one shared slot total. */
export const demoNoteCreateGuard = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = (req as any).user;
    if (!user || !isDemoUser(user)) {
      next();
      return;
    }
    const userId = user._id.toString();
    if (demoWriteRateLimited(userId)) {
      res.status(429).json({
        success: false,
        message: 'Too many demo requests. Please slow down and try again.',
        code: 'DEMO_RATE_LIMITED',
      });
      return;
    }
    if (!(await claimDemoNoteSlot(userId))) {
      denyDemo(res, DEMO_NOTE_LIMIT_MESSAGE, 'DEMO_NOTE_LIMIT_REACHED');
      return;
    }
    res.on('finish', () => {
      if (res.statusCode >= 400) void releaseDemoNoteSlot(userId);
    });
    next();
  } catch (error) {
    next(error);
  }
};

/** Releases the shared note slot after a successful demo note deletion. */
export const demoNoteDeleteGuard = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const user = (req as any).user;
  if (user && isDemoUser(user)) {
    const userId = user._id.toString();
    // Deleting a legacy notepad note has no PersonalNote row; the slot is
    // derived from remaining content, so only free it when nothing remains.
    res.on('finish', async () => {
      if (res.statusCode >= 400) return;
      const count = await PersonalNoteModel.countDocuments({ userId });
      if (count === 0 && !(await hasLegacyNotepadContent(userId))) {
        await releaseDemoNoteSlot(userId);
      }
    });
  }
  next();
};

/**
 * Demo guard for the legacy Notepad text-content PATCH (v4): editing the
 * existing text note is allowed; creating it requires the shared slot.
 */
export const demoNotepadWriteGuard = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const user = (req as any).user;
    if (!user || !isDemoUser(user)) {
      next();
      return;
    }
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const userId = user._id.toString();
    const isClear = req.path.includes('/clear');
    if (isClear) {
      res.on('finish', async () => {
        if (res.statusCode >= 400) return;
        const count = await PersonalNoteModel.countDocuments({ userId });
        if (count === 0) await releaseDemoNoteSlot(userId);
      });
      next();
      return;
    }
    if (await hasLegacyNotepadContent(userId)) {
      // Editing the demo user's own legacy text note — allowed only while
      // no PersonalNote occupies the shared slot.
      const personalCount = await PersonalNoteModel.countDocuments({ userId });
      if (personalCount > 0) {
        denyDemo(res, DEMO_NOTE_LIMIT_MESSAGE, 'DEMO_NOTE_LIMIT_REACHED');
        return;
      }
      next();
      return;
    }
    if (!(await claimDemoNoteSlot(userId))) {
      denyDemo(res, DEMO_NOTE_LIMIT_MESSAGE, 'DEMO_NOTE_LIMIT_REACHED');
      return;
    }
    res.on('finish', () => {
      if (res.statusCode >= 400) void releaseDemoNoteSlot(userId);
    });
    next();
  } catch (error) {
    next(error);
  }
};
