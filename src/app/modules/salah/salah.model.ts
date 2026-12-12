import mongoose, { Schema } from 'mongoose';
import { ISalahRecord } from './salah.interface';

const statusField = {
  type: String,
  enum: ['prayed', 'missed', 'not_marked'],
  default: 'not_marked',
};

const PrayersSchema = new Schema(
  {
    fajr: statusField,
    dhuhr: statusField,
    asr: statusField,
    maghrib: statusField,
    isha: statusField,
  },
  { _id: false },
);

const SalahRecordSchema: Schema = new Schema<ISalahRecord>(
  {
    userId: { type: String, required: true, index: true },
    // Date-only string (YYYY-MM-DD) — no timezone shifting.
    date: { type: String, required: true, trim: true },
    prayers: { type: PrayersSchema, default: () => ({}) },
  },
  { timestamps: true },
);

// One record per user per day.
SalahRecordSchema.index({ userId: 1, date: 1 }, { unique: true });

export default mongoose.model<ISalahRecord>(
  'DailySalahRecord',
  SalahRecordSchema,
);
