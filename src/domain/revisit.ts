import { z } from 'zod';
import type { Agent } from './contracts';

const minute = 60_000;
const day = 24 * 60 * minute;

function localClock(timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    calendar: 'iso8601',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

export const revisitPreferencesSchema = z.strictObject({
  enabled: z.boolean(),
  notify: z.boolean(),
  cadenceDays: z.number().int().min(1).max(90),
  localTime: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/),
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((zone) => {
      if (/^[+-]/.test(zone)) return false;
      try {
        localClock(zone);
        return true;
      } catch {
        return false;
      }
    }),
});
export type RevisitPreferences = z.infer<typeof revisitPreferencesSchema>;

export const revisitScheduleSchema = revisitPreferencesSchema.extend({
  enabledAt: z.iso.datetime(),
  snoozedUntil: z.iso.datetime().nullable(),
  revision: z.number().int().positive(),
});
export type RevisitSchedule = z.infer<typeof revisitScheduleSchema>;

function wallMinute(instant: number, clock: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(
    clock.formatToParts(instant).map(({ type, value }) => [type, value]),
  );
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
}

/** Add calendar days in the chosen zone, then resolve the configured wall time. */
export function revisitAt(anchor: number, days: number, localTime: string, timeZone: string) {
  const clock = localClock(timeZone);
  const localDay = Math.floor(wallMinute(anchor, clock) / day) * day;
  const [hours, minutes] = localTime.split(':').map(Number);
  const target = localDay + days * day + (hours! * 60 + minutes!) * minute;
  // Sample both sides of a possible transition. Check the earlier instant
  // first when the wall time occurs twice.
  const candidates = [-2 * day, 2 * day]
    .map((offset) => {
      const sample = target + offset;
      return target - (wallMinute(sample, clock) - sample);
    })
    .sort((a, b) => a - b);
  const valid = candidates.find((instant) => wallMinute(instant, clock) === target);
  if (valid !== undefined) return valid;
  // A skipped wall time falls between the two offset interpretations.
  // Find the first valid minute after the gap.
  let [before, after] = candidates as [number, number];
  while (after - before > minute) {
    const middle = Math.floor((before + after) / (2 * minute)) * minute;
    if (wallMinute(middle, clock) < target) before = middle;
    else after = middle;
  }
  return after;
}

export function revisitDue(agent: Agent, schedule: RevisitSchedule | undefined): number | null {
  if (!schedule?.enabled || agent.archived) return null;
  if (schedule.snoozedUntil) return Date.parse(schedule.snoozedUntil);
  return revisitAt(
    Date.parse(agent.last_discussed_at ?? schedule.enabledAt),
    schedule.cadenceDays,
    schedule.localTime,
    schedule.timeZone,
  );
}

export function formatRevisitDate(instant: number, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(instant);
}
