import SalahRecordModel from './salah.model';
import { User } from '../user/user.model';
import { NavItem } from '../nav-items/nav-item.modal';
import { ensureFeatureNavItems } from '../nav-items/nav-item.service';

export const SALAH_NAV_HREF = '/salah-tracker';
import {
  PrayersMap,
  PrayerName,
  PrayerStatus,
  defaultPrayers,
} from './salah.interface';

/** Merge stored prayers over defaults so every read returns all five. */
const normalizePrayers = (stored?: Partial<PrayersMap> | null): PrayersMap => ({
  ...defaultPrayers(),
  ...(stored ?? {}),
});

const withNormalizedPrayers = <T extends { prayers?: Partial<PrayersMap> }>(
  record: T,
): T & { prayers: PrayersMap } => ({
  ...record,
  prayers: normalizePrayers(record.prayers),
});

export interface SalahDayView {
  date: string;
  prayers: PrayersMap;
}

export const getRecord = async (
  userId: string,
  date: string,
): Promise<SalahDayView> => {
  const record = await SalahRecordModel.findOne({ userId, date })
    .select('date prayers')
    .lean()
    .exec();
  if (!record) return { date, prayers: defaultPrayers() };
  return withNormalizedPrayers(record) as unknown as SalahDayView;
};

/**
 * Upsert a single prayer's status. Only the targeted prayer path is $set,
 * so other prayers (and other dates) are never overwritten. The unique
 * {userId, date} index prevents duplicate daily records.
 */
export const updatePrayer = async (
  userId: string,
  date: string,
  prayer: PrayerName,
  status: PrayerStatus,
): Promise<SalahDayView> => {
  const record = await SalahRecordModel.findOneAndUpdate(
    { userId, date },
    {
      $set: { [`prayers.${prayer}`]: status },
      $setOnInsert: { userId, date },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  )
    .select('date prayers')
    .lean()
    .exec();
  return withNormalizedPrayers(record) as unknown as SalahDayView;
};

export const getHistory = async (
  userId: string,
  from: string,
  to: string,
): Promise<SalahDayView[]> => {
  const records = await SalahRecordModel.find({
    userId,
    date: { $gte: from, $lte: to },
  })
    .select('date prayers')
    .sort({ date: 1 })
    .lean()
    .exec();
  return records.map(
    (r) => withNormalizedPrayers(r) as unknown as SalahDayView,
  );
};

/**
 * Feature visibility now lives on the Salah Tracker NavItem (`isShow`),
 * managed from the Settings nav table like every other item. Missing row
 * falls back to the legacy User.salahTrackerEnabled field (missing = on).
 */
export const getPreference = async (userId: string): Promise<boolean> => {
  const item = await NavItem.findOne({ userId, href: SALAH_NAV_HREF })
    .select('isShow')
    .lean()
    .exec();
  if (item) return item.isShow !== false;
  const user = await User.findById(userId)
    .select('salahTrackerEnabled')
    .lean()
    .exec();
  return user?.salahTrackerEnabled !== false;
};

export const setPreference = async (
  userId: string,
  enabled: boolean,
): Promise<boolean> => {
  await ensureFeatureNavItems(userId);
  await NavItem.findOneAndUpdate(
    { userId, href: SALAH_NAV_HREF },
    { $set: { isShow: enabled } },
    { new: true },
  ).exec();
  // Keep the legacy field in sync for any older clients still reading it.
  await User.findByIdAndUpdate(userId, {
    $set: { salahTrackerEnabled: enabled },
  }).exec();
  return enabled;
};
