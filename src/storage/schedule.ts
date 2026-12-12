import type { Schedule } from '../types/settings';

/** What the schedule depends on. Passed in, so the logic can be tested. */
export interface Moment {
  /** Minutes since local midnight. */
  minutes: number;
  systemDark: boolean;
}

export const DEFAULT_SCHEDULE: Schedule = {
  mode: 'off',
  day: 'original',
  night: 'midnight',
  dayStart: '07:00',
  nightStart: '20:00',
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MINUTES = 24 * 60;

export const isTime = (value: unknown): value is string => typeof value === 'string' && TIME.test(value);

const toMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function now(): Moment {
  const date = new Date();
  return {
    minutes: date.getHours() * 60 + date.getMinutes(),
    systemDark: typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches,
  };
}

/** Night may run past midnight. Equal times mean there is no night. */
export function isNight(schedule: Schedule, { minutes, systemDark }: Moment): boolean {
  if (schedule.mode === 'off') return false;
  if (schedule.mode === 'system') return systemDark;
  const night = toMinutes(schedule.nightStart);
  const day = toMinutes(schedule.dayStart);
  return night <= day ? minutes >= night && minutes < day : minutes >= night || minutes < day;
}

/** Minutes until day or night begins, 1 to 1440. */
export function minutesUntilChange(schedule: Schedule, { minutes }: Moment): number {
  const until = (time: string) => (toMinutes(time) - minutes + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
  return Math.min(until(schedule.dayStart), until(schedule.nightStart));
}

export function sanitizeSchedule(value: unknown, themeId: (value: unknown) => string | null): Schedule {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  return {
    mode: raw.mode === 'system' || raw.mode === 'time' ? raw.mode : 'off',
    day: themeId(raw.day) ?? DEFAULT_SCHEDULE.day,
    // A missing value gets the default; a theme that no longer exists does not.
    night: themeId(raw.night) ?? (raw.night === undefined ? DEFAULT_SCHEDULE.night : 'original'),
    dayStart: isTime(raw.dayStart) ? raw.dayStart : DEFAULT_SCHEDULE.dayStart,
    nightStart: isTime(raw.nightStart) ? raw.nightStart : DEFAULT_SCHEDULE.nightStart,
  };
}
