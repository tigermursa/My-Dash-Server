import { Document } from 'mongoose';

export const MAX_GOALS = 3;
export const MAX_REFLECTION_LENGTH = 2000;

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
  createdAt?: Date;
  updatedAt?: Date;
}
