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
    productivitySnapshot: {
      type: {
        createdInWeek: { type: Number, required: true },
        completedInWeek: { type: Number, required: true },
        pendingFromWeek: { type: Number, required: true },
        completionRatePercent: { type: Number, default: null },
        completionDataIncomplete: { type: Boolean, default: false },
        snapshotAt: { type: Date, required: true },
      },
      default: null,
    },
    goalSnapshots: {
      type: [
        {
          _id: false,
          taskId: { type: String, required: true },
          text: { type: String, required: true },
          isCompleted: { type: Boolean, default: false },
        },
      ],
      default: [],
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
