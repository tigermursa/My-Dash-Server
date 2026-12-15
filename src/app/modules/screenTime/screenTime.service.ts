import { ScreenTimeEntry, ScreenTimeSession } from './screenTime.model';
import {
  ScreenTimeCategory,
  ScreenTimeDuration,
  ScreenTimeSessionStatus,
} from './screenTime.interface';

const DAY_MS = 86_400_000;

/** Today as YYYY-MM-DD in Asia/Dhaka (matches the frontend's app timezone). */
export const getAppTodayISO = (): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

/** Strict YYYY-MM-DD validation against real calendar components (no TZ shift). */
export const isValidDateString = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

/** Add whole days to a YYYY-MM-DD date-only string (UTC math, no TZ shift). */
export const addDays = (date: string, days: number): string => {
  const t = new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
};

export interface ScreenTimeSessionView {
  _id: string;
  durationDays: ScreenTimeDuration;
  dailyTargetMinutes: number;
  startDate: string;
  endDate: string;
  status: ScreenTimeSessionStatus;
  createdAt?: Date;
  entries: Array<{
    _id: string;
    date: string;
    totalMinutes: number;
    mainCategory: ScreenTimeCategory;
    note: string;
  }>;
}

const toView = (
  session: {
    _id: unknown;
    durationDays: ScreenTimeDuration;
    dailyTargetMinutes: number;
    startDate: string;
    endDate: string;
    createdAt?: Date;
  },
  entries: Array<{
    _id: unknown;
    date: string;
    totalMinutes: number;
    mainCategory: ScreenTimeCategory;
    note: string;
  }>,
): ScreenTimeSessionView => ({
  _id: String(session._id),
  durationDays: session.durationDays,
  dailyTargetMinutes: session.dailyTargetMinutes,
  startDate: session.startDate,
  endDate: session.endDate,
  // Completed once today is past the inclusive end date.
  status: getAppTodayISO() > session.endDate ? 'completed' : 'active',
  ...(session.createdAt ? { createdAt: session.createdAt } : {}),
  entries: entries.map((e) => ({
    _id: String(e._id),
    date: e.date,
    totalMinutes: e.totalMinutes,
    mainCategory: e.mainCategory,
    note: e.note ?? '',
  })),
});

const entriesFor = async (userId: string, sessionId: string) =>
  ScreenTimeEntry.find({ userId, sessionId })
    .select('date totalMinutes mainCategory note')
    .sort({ date: 1 })
    .lean()
    .exec();

export const listSessions = async (
  userId: string,
): Promise<ScreenTimeSessionView[]> => {
  const sessions = await ScreenTimeSession.find({ userId })
    .sort({ createdAt: -1, startDate: -1 })
    .lean()
    .exec();
  const views: ScreenTimeSessionView[] = [];
  for (const s of sessions) {
    views.push(toView(s, await entriesFor(userId, String(s._id))));
  }
  return views;
};

export const getSession = async (
  userId: string,
  sessionId: string,
): Promise<ScreenTimeSessionView | null> => {
  const session = await ScreenTimeSession.findOne({
    _id: sessionId,
    userId,
  })
    .lean()
    .exec();
  if (!session) return null;
  return toView(session, await entriesFor(userId, String(session._id)));
};

export const createSession = async (
  userId: string,
  durationDays: ScreenTimeDuration,
  dailyTargetMinutes: number,
): Promise<ScreenTimeSessionView> => {
  const startDate = getAppTodayISO();
  const created = await ScreenTimeSession.create({
    userId,
    durationDays,
    dailyTargetMinutes,
    startDate,
    endDate: addDays(startDate, durationDays - 1),
  });
  return toView(created.toObject(), []);
};

export interface UpsertEntryInput {
  date: string;
  totalMinutes: number;
  mainCategory: ScreenTimeCategory;
  note: string;
}

/**
 * Upsert the single daily entry for (session, date). Scoped by
 * {_id/userId} via the session lookup done by the caller; the unique
 * {sessionId, date} index makes duplicates impossible.
 */
export const upsertEntry = async (
  userId: string,
  sessionId: string,
  input: UpsertEntryInput,
): Promise<ScreenTimeSessionView | null> => {
  const session = await ScreenTimeSession.findOne({
    _id: sessionId,
    userId,
  })
    .lean()
    .exec();
  if (!session) return null;
  await ScreenTimeEntry.findOneAndUpdate(
    { sessionId, date: input.date, userId },
    {
      $set: {
        totalMinutes: input.totalMinutes,
        mainCategory: input.mainCategory,
        note: input.note,
      },
      $setOnInsert: { sessionId, date: input.date, userId },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).exec();
  return toView(session, await entriesFor(userId, sessionId));
};
