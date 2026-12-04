import { useEffect, useState } from 'react';

const INDIA = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * A moment as the office says it: "Wed 11 Nov · 08:50".
 * Always in India time, whatever the device it is read on is set to.
 */
export function officeTime(moment: Date | string): string {
  const found = INDIA.formatToParts(new Date(moment));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    found.find((each) => each.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')} · ${part('hour')}:${part('minute')}`;
}

/**
 * Office's time, as the server told it. The screen never asks the device what time it is: a phone
 * with a wrong clock would show a wrong time. Between two answers of the server the screen counts
 * on from the last one. On the test bench the clock can stand at a moment; then nothing is counted.
 */
export function useOfficeTime(time: { now: string; stands: boolean }): Date {
  const [counted, setCounted] = useState({ from: time.now, ms: 0 });

  useEffect(() => {
    if (time.stands) return undefined;
    const started = performance.now();
    const timer = setInterval(
      () => setCounted({ from: time.now, ms: performance.now() - started }),
      10_000,
    );
    return () => clearInterval(timer);
  }, [time.now, time.stands]);

  const ms = !time.stands && counted.from === time.now ? counted.ms : 0;
  return new Date(new Date(time.now).getTime() + ms);
}

/** A day with no time, as the office says it: "11 Nov 2026". */
export function officeDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const names = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${date ?? ''} ${names[(month ?? 1) - 1] ?? ''} ${year ?? ''}`;
}

/** Today in India as the server told it, as year-month-day: what a date box starts at. */
export const officeToday = (time: { now: string }): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(time.now));
