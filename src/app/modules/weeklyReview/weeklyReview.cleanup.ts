import mongoose from 'mongoose';
import TasksModel from '../plan/plan.model';
import { WeeklyReview } from './weeklyReview.model';
import {
  computeWeekProductivity,
  dhakaDateOf,
  mondayOf,
} from './weeklyReview.service';

/**
 * Completed-task retention cleanup (daily, server-side cron):
 * - Completed tasks stay in DB max 10 days after `completedAt` (7-day
 *   visible history in the UI + 3-day grace). After that: permanent delete.
 * - ONLY isCompleted===true with a valid completedAt older than cutoff.
 *   Legacy null completedAt, pending, and reopened tasks are never touched.
 * - BEFORE deleting, the affected weeks' productivity counts + goal
 *   titles are snapshotted onto the WeeklyReview doc (idempotent:
 *   existing snapshots are never overwritten). If snapshotting fails for
 *   a user, that user's deletions are skipped entirely.
 * - Batched by user doc (_id cursor, 50/run-batch, looped), per-user
 *   scoped pulls only. Logs counts only — never task content.
 */

export const RETENTION_DAYS = 10;
const BATCH_SIZE = 50;

export interface CleanupReport {
  usersProcessed: number;
  tasksDeleted: number;
  snapshotsWritten: number;
  usersSkippedOnSnapshotError: number;
  errors: number;
}

interface EligibleTask {
  _id: mongoose.Types.ObjectId;
  text?: string;
  isCompleted?: boolean;
  createdAt?: Date | string | null;
  completedAt?: Date | string | null;
}

const ensureWeekSnapshot = async (
  userId: string,
  weekStart: string,
  tasks: EligibleTask[],
): Promise<boolean> => {
  const existing = await WeeklyReview.findOne({ userId, weekStart })
    .select('productivitySnapshot goalSnapshots goalTaskIds')
    .lean()
    .exec();
  // Already frozen AND goals captured (or no goals): nothing to do.
  if (
    existing?.productivitySnapshot &&
    ((existing.goalSnapshots?.length ?? 0) > 0 ||
      (existing.goalTaskIds?.length ?? 0) === 0)
  ) {
    return false;
  }

  const productivity = computeWeekProductivity(
    tasks as Array<{
      isCompleted?: boolean;
      createdAt?: Date | string | null;
      completedAt?: Date | string | null;
    }>,
    weekStart,
  );

  // Resolve goal titles from current tasks before any deletion.
  const byId = new Map(tasks.map((t) => [String(t._id), t]));
  const priorGoalSnaps = new Map(
    (existing?.goalSnapshots ?? []).map((g) => [g.taskId, g]),
  );
  const goalTaskIds = existing?.goalTaskIds ?? [];
  const goalSnapshots = goalTaskIds.map((id) => {
    const task = byId.get(id);
    const prior = priorGoalSnaps.get(id);
    return {
      taskId: id,
      text: task?.text ?? prior?.text ?? '',
      isCompleted: task ? task.isCompleted === true : prior?.isCompleted ?? false,
    };
  });

  const $set: Record<string, unknown> = { goalSnapshots };
  // Never overwrite an existing productivity snapshot.
  if (!existing?.productivitySnapshot) {
    $set.productivitySnapshot = { ...productivity, snapshotAt: new Date() };
  }
  await WeeklyReview.findOneAndUpdate(
    { userId, weekStart },
    { $set, $setOnInsert: { userId, weekStart } },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  ).exec();
  return true;
};

export const runCompletedTaskCleanup = async (
  now = new Date(),
): Promise<CleanupReport> => {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86_400_000);
  const report: CleanupReport = {
    usersProcessed: 0,
    tasksDeleted: 0,
    snapshotsWritten: 0,
    usersSkippedOnSnapshotError: 0,
    errors: 0,
  };

  let lastId: mongoose.Types.ObjectId | null = null;
  // Batched cursor over user docs that contain at least one eligible task.
  for (;;) {
    // $type:'date' is essential: null sorts BELOW dates in BSON order, so
    // a bare $lt would match legacy null completedAt rows (must preserve).
    const filter: Record<string, unknown> = {
      'tasks.isCompleted': true,
      'tasks.completedAt': { $type: 'date', $lt: cutoff },
    };
    if (lastId) filter._id = { $gt: lastId };
    const docs = await TasksModel.find(filter)
      .sort({ _id: 1 })
      .limit(BATCH_SIZE)
      .select('userID tasks')
      .lean()
      .exec();
    if (docs.length === 0) break;
    lastId = docs[docs.length - 1]._id as mongoose.Types.ObjectId;

    for (const doc of docs) {
      report.usersProcessed += 1;
      try {
        const userId = String(doc.userID);
        const tasks = (doc.tasks ?? []) as unknown as EligibleTask[];
        const eligible = tasks.filter(
          (t) =>
            t.isCompleted === true &&
            t.completedAt != null &&
            new Date(t.completedAt).getTime() < cutoff.getTime(),
        );
        if (eligible.length === 0) continue;

        // 1) Snapshot every affected week FIRST (creation + completion).
        const weeks = new Set<string>();
        for (const t of eligible) {
          if (t.createdAt) weeks.add(mondayOf(dhakaDateOf(new Date(t.createdAt))));
          if (t.completedAt) weeks.add(mondayOf(dhakaDateOf(new Date(t.completedAt))));
        }
        let snapshotOk = true;
        for (const weekStart of weeks) {
          try {
            if (await ensureWeekSnapshot(userId, weekStart, tasks)) {
              report.snapshotsWritten += 1;
            }
          } catch (err) {
            snapshotOk = false;
            console.error(
              `[cleanup] snapshot failed user=${userId} week=${weekStart}: ${(err as Error).message}`,
            );
          }
        }
        if (!snapshotOk) {
          report.usersSkippedOnSnapshotError += 1;
          continue; // never delete without preserved history
        }

        // 2) Delete only the eligible ids, scoped to this one user doc.
        const ids = eligible.map((t) => t._id);
        const res = await TasksModel.updateOne(
          { _id: doc._id, userID: doc.userID },
          { $pull: { tasks: { _id: { $in: ids } } } },
        ).exec();
        report.tasksDeleted += res.modifiedCount > 0 ? eligible.length : 0;
      } catch (err) {
        report.errors += 1;
        console.error(
          `[cleanup] user=${String(doc.userID)} error: ${(err as Error).message}`,
        );
      }
    }
    if (docs.length < BATCH_SIZE) break;
  }

  console.log(
    `[cleanup] done users=${report.usersProcessed} deleted=${report.tasksDeleted} snapshots=${report.snapshotsWritten} skipped=${report.usersSkippedOnSnapshotError} errors=${report.errors}`,
  );
  return report;
};
