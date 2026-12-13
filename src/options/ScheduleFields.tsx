import { isTime } from '../storage/schedule';
import { BUILTIN_THEMES, ORIGINAL_THEME_ID } from '../themes/builtin';
import type { Schedule } from '../types/settings';
import type { Theme } from '../types/theme';

const MODES: readonly { mode: Schedule['mode']; label: string }[] = [
  { mode: 'off', label: 'One theme' },
  { mode: 'system', label: 'Match system light and dark' },
  { mode: 'time', label: 'Day and night at set times' },
];
const SLOTS = [
  { slot: 'day', start: 'dayStart', label: 'Day' },
  { slot: 'night', start: 'nightStart', label: 'Night' },
] as const;

interface Props {
  schedule: Schedule;
  custom: readonly Theme[];
  /** Only what changed: `schedule` may be out of date while an earlier change is being saved. */
  onChange(change: Partial<Schedule>): void;
}

export function ScheduleFields({ schedule, custom, onChange }: Props) {
  return (
    <div className="schedule">
      <fieldset className="schedule__modes" aria-label="When to change the theme">
        {MODES.map(({ mode, label }) => (
          <label key={mode}>
            <input type="radio" name="mode" checked={schedule.mode === mode} onChange={() => onChange({ mode })} />
            {label}
          </label>
        ))}
      </fieldset>
      {schedule.mode !== 'off' && (
        <div className="schedule__slots">
          {SLOTS.map(({ slot, start, label }) => (
            <div key={slot} className="schedule__slot">
              <b>{label}</b>
              <select
                value={schedule[slot]}
                aria-label={`${label} theme`}
                onChange={(event) => onChange({ [slot]: event.target.value })}
              >
                <option value={ORIGINAL_THEME_ID}>Original (no theme)</option>
                {[...custom, ...BUILTIN_THEMES].map((theme) => (
                  <option key={theme.id} value={theme.id}>
                    {theme.name}
                  </option>
                ))}
              </select>
              {schedule.mode === 'time' && (
                <>
                  <span>from</span>
                  <input
                    type="time"
                    value={schedule[start]}
                    aria-label={`${label} starts at`}
                    onChange={(event) => isTime(event.target.value) && onChange({ [start]: event.target.value })}
                  />
                </>
              )}
            </div>
          ))}
          {schedule.mode === 'time' && schedule.dayStart === schedule.nightStart && (
            <p className="schedule__error">Both start at the same time, so only the day theme is used.</p>
          )}
        </div>
      )}
    </div>
  );
}
