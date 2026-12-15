import mongoose, { Schema } from 'mongoose';
import { IWeeklyReview } from './weeklyReview.interface';

const WeeklyReviewSchema: Schema = new Schema<IWeeklyReview>(
  {
    userId: { type: String, required: true, index: true },
    weekStart: { type: String, required: true, trim: true },
    accomplished: { type: String, default: '', trim: true, maxlength: 2000 },
    improve: { type: String, default: '', trim: true, maxlength: 2000 },
    focusNext: { type: String, default: '', trim: true, maxlength: 2000 },
    goalTaskIds: {
      type: [String],
      default: [],
      validate: {
        validator: (v: string[]) => Array.isArray(v) && v.length <= 3,
        message: 'At most 3 goals may be selected',
      },
    },
  },
  { timestamps: true },
);

// One review per user per week.
WeeklyReviewSchema.index({ userId: 1, weekStart: 1 }, { unique: true });

export const WeeklyReview = mongoose.model<IWeeklyReview>(
  'WeeklyReview',
  WeeklyReviewSchema,
);
