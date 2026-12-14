import fs from 'fs';
import path from 'path';
import { MyDutyDaySchedule } from './myDuty.interface';

/**
 * Weekly duty schedule migrated verbatim from the standalone Duty-Times
 * app (`public/data.json`). It lives server-side next to this service
 * (copied into `dist/` by the build script) and is only served through
 * the admin-only `/api/v18/my-duty` routes — never as a public static
 * file. Edit `data.json` here to change the routine.
 */
const DATA_PATH = path.join(__dirname, 'data.json');

let cached: MyDutyDaySchedule[] | null = null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toSchedule = (value: unknown): MyDutyDaySchedule | null => {
  if (!isRecord(value)) return null;
  const { _id, day, sessions, groupMonitoring, doubleSession } = value;
  if (
    typeof _id !== 'string' ||
    typeof day !== 'string' ||
    typeof groupMonitoring !== 'string' ||
    typeof doubleSession !== 'boolean' ||
    !Array.isArray(sessions)
  ) {
    return null;
  }
  const parsedSessions = sessions.map((session) =>
    isRecord(session) && typeof session.name === 'string'
      ? { name: session.name }
      : null,
  );
  if (parsedSessions.some((session) => session === null)) return null;
  return {
    _id,
    day,
    sessions: parsedSessions as { name: string }[],
    groupMonitoring,
    doubleSession,
  };
};

export const getMyDutySchedule = (): MyDutyDaySchedule[] => {
  if (cached) return cached;

  const rawSchedule: unknown = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  if (!Array.isArray(rawSchedule)) {
    throw new Error('My Duty schedule data is not an array.');
  }
  const schedule = rawSchedule.map(toSchedule);
  if (schedule.some((entry) => entry === null)) {
    throw new Error('My Duty schedule data has an invalid record.');
  }
  cached = schedule as MyDutyDaySchedule[];
  return cached;
};
