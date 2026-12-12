import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULE, isNight, minutesUntilChange, sanitizeSchedule } from '../../src/storage/schedule';
import { allSitesThemeId, DEFAULT_SETTINGS, resolveThemeId, sanitizeSettings, withCustomTheme, withoutCustomTheme, withTheme } from '../../src/storage/settings';
import type { Schedule } from '../../src/types/settings';

const at = (time: string, systemDark = false) => ({
  minutes: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)),
  systemDark,
});
const timed: Schedule = { mode: 'time', day: 'sage', night: 'coffee', dayStart: '07:00', nightStart: '20:00' };

describe('isNight', () => {
  it.each([['19:59', false], ['20:00', true], ['23:59', true], ['00:00', true], ['06:59', true], ['07:00', false]])(
    'night from 20:00 to 07:00: %s is %s', (time, night) => expect(isNight(timed, at(time))).toBe(night),
  );

  it('handles a night that does not cross midnight, and no night at all', () => {
    const early = { ...timed, nightStart: '01:00', dayStart: '05:00' };
    expect(isNight(early, at('03:00'))).toBe(true);
    expect(isNight(early, at('05:00'))).toBe(false);
    expect(isNight(early, at('23:00'))).toBe(false);
    expect(isNight({ ...timed, nightStart: '07:00' }, at('07:00'))).toBe(false);
  });

  it('follows the system', () => {
    expect(isNight({ ...timed, mode: 'system' }, at('12:00', true))).toBe(true);
    expect(isNight({ ...timed, mode: 'system' }, at('23:00', false))).toBe(false);
  });
});

it('finds the next change', () => {
  expect(minutesUntilChange(timed, at('19:00'))).toBe(60);
  expect(minutesUntilChange(timed, at('20:00'))).toBe(11 * 60);
  expect(minutesUntilChange(timed, at('23:30'))).toBe(7.5 * 60);
});

describe('settings with a schedule', () => {
  const settings = { ...DEFAULT_SETTINGS, globalThemeId: 'rose', sites: { 'a.com': 'peach' }, schedule: timed };

  it('replaces the all-sites theme but not a site’s own', () => {
    expect(resolveThemeId(settings, 'b.com', at('12:00'))).toBe('sage');
    expect(resolveThemeId(settings, 'b.com', at('22:00'))).toBe('coffee');
    expect(resolveThemeId(settings, 'a.com', at('22:00'))).toBe('peach');
    expect(allSitesThemeId({ ...settings, schedule: { ...timed, mode: 'off' } }, at('22:00'))).toBe('rose');
  });

  it('picking an all-sites theme changes the half in effect', () => {
    const next = withTheme(settings, 'global', null, 'nordic', at('22:00'));
    expect(next.schedule).toMatchObject({ day: 'sage', night: 'nordic' });
    expect(next.globalThemeId).toBe('rose');
  });

  it('forgets a deleted theme', () => {
    const theme = { id: 'custom-x', name: 'X', palette: {} as never };
    const using = withCustomTheme({ ...settings, schedule: { ...timed, night: 'custom-x' } }, theme);
    expect(withoutCustomTheme(using, 'custom-x').schedule.night).toBe('original');
  });

  it('cleans bad data', () => {
    const id = (v: unknown) => (v === 'rose' ? 'rose' : null);
    expect(sanitizeSchedule({ mode: 'moon', day: 'rose', night: 'gone', dayStart: '25:00', nightStart: 5 }, id)).toEqual({
      mode: 'off', day: 'rose', night: 'original', dayStart: '07:00', nightStart: '20:00',
    });
    expect(sanitizeSettings({}).schedule).toEqual(DEFAULT_SCHEDULE);
  });
});
