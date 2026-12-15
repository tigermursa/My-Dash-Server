import { Document } from 'mongoose';

export const SCREEN_TIME_DURATIONS = [10, 15, 20, 30] as const;
export type ScreenTimeDuration = (typeof SCREEN_TIME_DURATIONS)[number];

export const SCREEN_TIME_CATEGORIES = [
  'Social Media',
  'YouTube / Videos',
  'Gaming',
  'Browsing',
  'Work / Study',
  'Communication',
  'Other',
] as const;
export type ScreenTimeCategory = (typeof SCREEN_TIME_CATEGORIES)[number];

export const MIN_DAILY_TARGET_MINUTES = 1;
export const MAX_DAILY_TARGET_MINUTES = 24 * 60;
export const MIN_ENTRY_MINUTES = 0;
export const MAX_ENTRY_MINUTES = 24 * 60;
export const MAX_NOTE_LENGTH = 500;

export type ScreenTimeSessionStatus = 'active' | 'completed';

export interface IScreenTimeSession extends Document {
  userId: string;
  durationDays: ScreenTimeDuration;
  dailyTargetMinutes: number;
  startDate: string; // YYYY-MM-DD (date-only)
  endDate: string; // YYYY-MM-DD inclusive
}

export interface IScreenTimeEntry extends Document {
  userId: string;
  sessionId: string;
  date: string; // YYYY-MM-DD (date-only)
  totalMinutes: number;
  mainCategory: ScreenTimeCategory;
  note: string;
}
