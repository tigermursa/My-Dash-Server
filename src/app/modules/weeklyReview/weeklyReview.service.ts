import mongoose from 'mongoose';
import { WeeklyReview } from './weeklyReview.model';
import TasksModel from '../plan/plan.model';
import SkillModel from '../skills/skills.model';
import { ScreenTimeEntry } from '../screenTime/screenTime.model';
import { BankTransaction } from '../bank/bank.model';
import SalahRecordModel from '../salah/salah.model';
import { getPreference as getSalahPreference } from '../salah/salah.service';
import { getAppTodayISO } from '../screenTime/screenTime.service';

/** Strict YYYY-MM-DD real-calendar validation (date-only, no TZ shift). */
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

const DAY_MS = 86_400_000;
const shiftDays = (date: string, days: number): string =>
  new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** Monday (YYYY-MM-DD) of the week containing `dateISO` (Mon–Sun week). */
export const mondayOf = (dateISO: string): string => {
  const dow = new Date(`${dateISO}T00:00:00Z`).getUTCDay(); // 0 Sun..6 Sat
  const offset = (dow + 6) % 7; // days since Monday
  return shiftDays(dateISO, -offset);
};

export const isMonday = (dateISO: string): boolean =>
  new Date(`${dateISO}T00:00:00Z`).getUTCDay() === 1;

/** Calendar date (Asia/Dhaka) of an instant, for week-boundary math. */
const dhakaDateOf = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
};

export interface WeeklyReviewView {
  weekStart: string;
  accomplished: string;
  improve: string;
  focusNext: string;
  goalTaskIds: string[];
}

export const getReview = async (
  userId: string,
  weekStart: string,
): Promise<WeeklyReviewView | null> => {
  const doc = await WeeklyReview.findOne({ userId, weekStart }).lean().exec();
  if (!doc) return null;
  return {
    weekStart: doc.weekStart,
    accomplished: doc.accomplished ?? '',
    improve: doc.improve ?? '',
    focusNext: doc.focusNext ?? '',
    goalTaskIds: doc.goalTaskIds ?? [],
  };
};

export interface GoalCandidate {
  id: string;
  text: string;
  period: string;
  important: boolean;
  isCompleted: boolean;
}

/** Existing tasks eligible as next-week goals (important/incomplete first). */
export const listGoalCandidates = async (
  userId: string,
): Promise<GoalCandidate[]> => {
  const doc = await TasksModel.findOne({ userID: userId }).lean().exec();
  if (!doc) return [];
  const priority = (t: { title: string; important: boolean; isCompleted: boolean }) =>
    (t.isCompleted ? 4 : 0) +
    (!t.important ? 2 : 0) +
    (t.title === 'week' ? 0 : t.title === 'todo' ? 1 : 2);
  return [...doc.tasks]
    .filter((t) => t.title === 'week' || t.title === 'todo')
    .sort((a, b) => priority(a as unknown as { title: string; important: boolean; isCompleted: boolean }) - priority(b as unknown as { title: string; important: boolean; isCompleted: boolean }) || (b.order ?? 0) - (a.order ?? 0))
    .slice(0, 30)
    .map((t) => ({
      id: String(t._id),
      text: t.text,
      period: t.title,
      important: t.important === true,
      isCompleted: t.isCompleted === true,
    }));
};

export type UpsertResult =
  | { ok: true; review: WeeklyReviewView }
  | { ok: false; reason: 'invalid-goals'; invalidIds: string[] };

export const upsertReview = async (
  userId: string,
  weekStart: string,
  input: {
    accomplished: string;
    improve: string;
    focusNext: string;
    goalTaskIds: string[];
  },
): Promise<UpsertResult> => {
  const uniqueGoalIds = [...new Set(input.goalTaskIds)];
  if (uniqueGoalIds.length > 0) {
    const doc = await TasksModel.findOne({ userID: userId })
      .select('tasks._id')
      .lean()
      .exec();
    const owned = new Set(
      (doc?.tasks ?? []).map((t) => String((t as { _id: unknown })._id)),
    );
    const invalidIds = uniqueGoalIds.filter(
      (id) =>
        !mongoose.Types.ObjectId.isValid(id) || !owned.has(id),
    );
    if (invalidIds.length > 0) {
      return { ok: false, reason: 'invalid-goals', invalidIds };
    }
  }
  const saved = await WeeklyReview.findOneAndUpdate(
    { userId, weekStart },
    {
      $set: {
        accomplished: input.accomplished,
        improve: input.improve,
        focusNext: input.focusNext,
        goalTaskIds: uniqueGoalIds,
      },
      $setOnInsert: { userId, weekStart },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).exec();
  return {
    ok: true,
    review: {
      weekStart: saved.weekStart,
      accomplished: saved.accomplished ?? '',
      improve: saved.improve ?? '',
      focusNext: saved.focusNext ?? '',
      goalTaskIds: saved.goalTaskIds ?? [],
    },
  };
};

/* ---------------- Weekly summary (actual records only) ---------------- */

export interface WeeklySummary {
  weekStart: string;
  weekEnd: string;
  productivity: {
    createdInWeek: number;
    completedInWeek: number;
    /** Created in week and still incomplete now. */
    pendingFromWeek: number;
    /** Null: tasks have no due dates, so overdue is not tracked. */
    overdue: number | null;
    /** completedInWeek / createdInWeek; null when nothing was created. */
    completionRatePercent: number | null;
    /** True when some completed tasks predate completedAt tracking. */
    completionDataIncomplete: boolean;
  };
  financial: {
    available: false;
    reason: string;
    bankActivity: {
      depositsMinor: number;
      withdrawalsMinor: number;
      netMinor: number;
      transactionCount: number;
    };
  };
  skills: {
    currentlyLearning: Array<{ skillName: string; level: string }>;
    completedThisWeek: string[];
    upcomingDeadlines: Array<{ skillName: string; targetDate: string }>;
  };
  wellness: {
    screenTime: {
      recordedDays: number;
      totalMinutes: number;
      averageMinutes: number | null;
    };
    salah: {
      enabled: boolean;
      prayed: number;
      missed: number;
      /** prayed/(prayed+missed) over marked prayers; null if none marked. */
      completionPercent: number | null;
      hasRecords: boolean;
    };
  };
}

export const getWeeklySummary = async (
  userId: string,
  weekStart: string,
): Promise<WeeklySummary> => {
  const weekEnd = shiftDays(weekStart, 6);
  const inWeek = (dISO: string) => dISO >= weekStart && dISO <= weekEnd;

  /* Productivity — Plan tasks by creation/completion instants (Dhaka dates). */
  const tasksDoc = await TasksModel.findOne({ userID: userId }).lean().exec();
  const tasks = tasksDoc?.tasks ?? [];
  let createdInWeek = 0;
  let completedInWeek = 0;
  let pendingFromWeek = 0;
  let completionDataIncomplete = false;
  for (const t of tasks) {
    const createdISO = t.createdAt ? dhakaDateOf(new Date(t.createdAt)) : null;
    const wasCreated = createdISO ? inWeek(createdISO) : false;
    if (wasCreated) {
      createdInWeek += 1;
      if (!t.isCompleted) pendingFromWeek += 1;
    }
    if (t.completedAt) {
      if (inWeek(dhakaDateOf(new Date(t.completedAt)))) completedInWeek += 1;
    } else if (t.isCompleted) {
      // Completed before completedAt tracking existed — not counted above.
      completionDataIncomplete = true;
    }
  }

  /* Bank activity (clearly labelled; never presented as income/expenses). */
  const bankTxs = await BankTransaction.find({
    userId,
    date: { $gte: weekStart, $lte: weekEnd },
  })
    .select('type amountMinor')
    .lean()
    .exec();
  let depositsMinor = 0;
  let withdrawalsMinor = 0;
  for (const tx of bankTxs) {
    if (tx.type === 'deposit') depositsMinor += tx.amountMinor;
    else if (tx.type === 'withdrawal') withdrawalsMinor += -tx.amountMinor;
  }

  /* Skills — status-based; no fabricated completion dates. */
  const skills = await SkillModel.find({ userID: userId })
    .select('skillName level learningStatus targetDate updatedAt')
    .lean()
    .exec();
  const currentlyLearning = skills
    .filter((s) => s.learningStatus === 'learning')
    .map((s) => ({ skillName: s.skillName, level: s.level ?? '' }));
  const completedThisWeek = skills
    .filter(
      (s) =>
        s.learningStatus === 'completed' &&
        s.updatedAt &&
        inWeek(dhakaDateOf(new Date(s.updatedAt))),
    )
    .map((s) => s.skillName);
  const deadlineHorizon = shiftDays(weekEnd, 30);
  const upcomingDeadlines = skills
    .filter(
      (s) =>
        s.targetDate &&
        s.targetDate > weekEnd &&
        s.targetDate <= deadlineHorizon &&
        s.learningStatus !== 'completed',
    )
    .sort((a, b) => String(a.targetDate).localeCompare(String(b.targetDate)))
    .map((s) => ({ skillName: s.skillName, targetDate: String(s.targetDate) }));

  /* Wellness — screen time (recorded days only) + salah (marked only). */
  const screenEntries = await ScreenTimeEntry.find({
    userId,
    date: { $gte: weekStart, $lte: weekEnd },
  })
    .select('totalMinutes')
    .lean()
    .exec();
  const screenTotal = screenEntries.reduce(
    (sum, e) => sum + e.totalMinutes,
    0,
  );

  const salahEnabled = await getSalahPreference(userId);
  const salahRecords = salahEnabled
    ? await SalahRecordModel.find({
        userId,
        date: { $gte: weekStart, $lte: weekEnd },
      })
        .select('prayers')
        .lean()
        .exec()
    : [];
  let prayed = 0;
  let missed = 0;
  for (const r of salahRecords) {
    for (const status of Object.values(r.prayers ?? {})) {
      if (status === 'prayed') prayed += 1;
      else if (status === 'missed') missed += 1;
    }
  }
  const marked = prayed + missed;

  return {
    weekStart,
    weekEnd,
    productivity: {
      createdInWeek,
      completedInWeek,
      pendingFromWeek,
      overdue: null,
      completionRatePercent:
        createdInWeek > 0
          ? Math.min(
              100,
              Math.round((completedInWeek / createdInWeek) * 100),
            )
          : null,
      completionDataIncomplete,
    },
    financial: {
      available: false,
      reason:
        'Income, expense and savings modules are not tracked in MY DASH yet. Bank activity below is shown separately and is not income or expenses.',
      bankActivity: {
        depositsMinor,
        withdrawalsMinor,
        netMinor: depositsMinor - withdrawalsMinor,
        transactionCount: bankTxs.length,
      },
    },
    skills: { currentlyLearning, completedThisWeek, upcomingDeadlines },
    wellness: {
      screenTime: {
        recordedDays: screenEntries.length,
        totalMinutes: screenTotal,
        averageMinutes:
          screenEntries.length > 0
            ? Math.round(screenTotal / screenEntries.length)
            : null,
      },
      salah: {
        enabled: salahEnabled,
        prayed,
        missed,
        completionPercent:
          marked > 0 ? Math.round((prayed / marked) * 100) : null,
        hasRecords: salahRecords.length > 0,
      },
    },
  };
};

/** Monday of the current week (Asia/Dhaka). */
export const currentWeekStart = (): string => mondayOf(getAppTodayISO());
