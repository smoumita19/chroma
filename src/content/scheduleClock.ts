import { minutesUntilChange, now } from '../storage/schedule';
import type { Schedule } from '../types/settings';

/** Timers can run late after the computer sleeps, so look again at least this often. */
const MAX_WAIT_MINUTES = 5;

/** Calls back when day or night may have begun. Does nothing while no schedule is set. */
export class ScheduleClock {
  private schedule: Schedule | null = null;
  private timer = 0;

  constructor(
    private readonly onChange: () => void,
    signal: AbortSignal,
  ) {
    matchMedia('(prefers-color-scheme: dark)').addEventListener(
      'change',
      () => this.schedule?.mode === 'system' && this.onChange(),
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => this.schedule?.mode === 'time' && !document.hidden && this.onChange(),
      { signal },
    );
    signal.addEventListener('abort', () => clearTimeout(this.timer));
  }

  follow(schedule: Schedule | null): void {
    clearTimeout(this.timer);
    this.schedule = schedule;
    if (schedule?.mode !== 'time') return;
    const seconds = new Date().getSeconds();
    const wait = Math.min(minutesUntilChange(schedule, now()) * 60 - seconds, MAX_WAIT_MINUTES * 60);
    // onChange leads back here, which sets the next timer.
    this.timer = window.setTimeout(this.onChange, Math.max(1, wait) * 1000);
  }
}
