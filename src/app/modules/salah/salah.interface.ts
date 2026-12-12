import { Document } from 'mongoose';

export const PRAYER_NAMES = [
  'fajr',
  'dhuhr',
  'asr',
  'maghrib',
  'isha',
] as const;
export type PrayerName = (typeof PRAYER_NAMES)[number];

export const PRAYER_STATUSES = ['prayed', 'missed', 'not_marked'] as const;
export type PrayerStatus = (typeof PRAYER_STATUSES)[number];

export type PrayersMap = Record<PrayerName, PrayerStatus>;

export const defaultPrayers = (): PrayersMap => ({
  fajr: 'not_marked',
  dhuhr: 'not_marked',
  asr: 'not_marked',
  maghrib: 'not_marked',
  isha: 'not_marked',
});

/** One document per user per calendar day (`date` is YYYY-MM-DD, date-only). */
export interface ISalahRecord extends Document {
  userId: string;
  date: string;
  prayers: PrayersMap;
}
