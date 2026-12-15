import mongoose, { Schema } from 'mongoose';
import {
  IScreenTimeEntry,
  IScreenTimeSession,
  SCREEN_TIME_CATEGORIES,
  SCREEN_TIME_DURATIONS,
} from './screenTime.interface';

/**
 * Screen Time Tracker — manual daily phone-usage journal.
 * One session = a 10/15/20/30-day tracking period with a daily target.
 * Entries are date-only (YYYY-MM-DD) so no timezone shifting occurs.
 * userId is always the token-derived owner (never trusted from clients).
 */

const ScreenTimeSessionSchema: Schema = new Schema<IScreenTimeSession>(
  {
    userId: { type: String, required: true, index: true },
    durationDays: {
      type: Number,
      required: true,
      enum: SCREEN_TIME_DURATIONS as unknown as number[],
    },
    dailyTargetMinutes: { type: Number, required: true, min: 1, max: 1440 },
    startDate: { type: String, required: true, trim: true },
    endDate: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

const ScreenTimeEntrySchema: Schema = new Schema<IScreenTimeEntry>(
  {
    userId: { type: String, required: true, index: true },
    sessionId: { type: String, required: true, index: true },
    date: { type: String, required: true, trim: true },
    totalMinutes: { type: Number, required: true, min: 0, max: 1440 },
    mainCategory: {
      type: String,
      enum: SCREEN_TIME_CATEGORIES as unknown as string[],
      default: 'Other',
    },
    note: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

// One daily record per user per session per date.
ScreenTimeEntrySchema.index(
  { sessionId: 1, date: 1 },
  { unique: true },
);

export const ScreenTimeSession = mongoose.model<IScreenTimeSession>(
  'ScreenTimeSession',
  ScreenTimeSessionSchema,
);

export const ScreenTimeEntry = mongoose.model<IScreenTimeEntry>(
  'ScreenTimeEntry',
  ScreenTimeEntrySchema,
);
