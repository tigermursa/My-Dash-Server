import { Document } from 'mongoose';

export const MAX_GOALS = 3;
export const MAX_REFLECTION_LENGTH = 2000;

export interface ProductivitySnapshot {
  createdInWeek: number;
  completedInWeek: number;
  pendingFromWeek: number;
  completionRatePercent: number | null;
  completionDataIncomplete: boolean;
  snapshotAt: Date;
}

export interface GoalSnapshot {
  taskId: string;
  text: string;
  isCompleted: boolean;
}

/** One private Weekly Review per user per Monday-start week (Asia/Dhaka). */
export interface IWeeklyReview extends Document {
  userId: string;
  /** Monday of the reviewed week, YYYY-MM-DD (date-only). */
  weekStart: string;
  accomplished: string;
  improve: string;
  focusNext: string;
  /** Up to 3 existing Plan task ids selected as next-week goals. */
  goalTaskIds: string[];
  /**
   * Productivity frozen by the retention cleanup BEFORE deleting the
   * underlying completed tasks (>10d old), so history survives deletion.
   * Null until a cleanup run touches this week.
   */
  productivitySnapshot: ProductivitySnapshot | null;
  /** Goal titles/status captured so goals survive task deletion. */
  goalSnapshots: GoalSnapshot[];
  createdAt?: Date;
  updatedAt?: Date;
}
