const WEEKDAY_SHORT: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export const GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export function zoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const bag: Record<string, string> = {};
  for (const part of dtf.formatToParts(date)) bag[part.type] = part.value;
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  const asUtc = Date.UTC(
    Number(bag.year),
    Number(bag.month) - 1,
    Number(bag.day),
    hour,
    Number(bag.minute),
    Number(bag.second),
  );
  return asUtc - date.getTime();
}

export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const asIfUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  const offset1 = zoneOffsetMs(new Date(asIfUtc), timeZone);
  let utc = asIfUtc - offset1;
  const offset2 = zoneOffsetMs(new Date(utc), timeZone);
  if (offset2 !== offset1) utc = asIfUtc - offset2;
  return new Date(utc);
}

export function calendarParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const bag: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)) {
    bag[part.type] = part.value;
  }
  return { year: Number(bag.year), month: Number(bag.month), day: Number(bag.day) };
}

export function isoWeekday(date: Date, timeZone: string): number {
  const short = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(date);
  const weekday = WEEKDAY_SHORT[short];
  if (!weekday) throw new Error(`unknown weekday ${short}`);
  return weekday;
}

export function parseTimeLocal(value: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function parseWeekdays(value: string): number[] {
  const days = value
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  return [...new Set(days)].sort((a, b) => a - b);
}

export function localInputToUtc(value: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match || !validTimeZone(timeZone)) return null;
  const date = zonedTimeToUtc(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    timeZone,
  );
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export function formatLocalInput(date: Date, timeZone: string): string {
  const bag: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date)) {
    bag[part.type] = part.value;
  }
  const hour = bag.hour === "24" ? "00" : bag.hour;
  return `${bag.year}-${bag.month}-${bag.day}T${hour}:${bag.minute}`;
}

export function formatWhen(date: Date, timeZone: string): string {
  const formatted = new Intl.DateTimeFormat("zh-CN", {
    timeZone,
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return formatted.replace("24:", "00:");
}

function validTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

function addDays(year: number, month: number, day: number, delta: number) {
  const date = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

function slotsInWindow(args: {
  now: Date;
  weekdays: number[];
  timeLocal: string;
  timeZone: string;
  daysBack: number;
  daysForward: number;
}): Date[] {
  const clock = parseTimeLocal(args.timeLocal);
  if (!clock || args.weekdays.length === 0 || !validTimeZone(args.timeZone)) return [];
  const today = calendarParts(args.now, args.timeZone);
  const found: Date[] = [];
  for (let offset = -args.daysBack; offset <= args.daysForward; offset += 1) {
    const day = addDays(today.year, today.month, today.day, offset);
    const noon = zonedTimeToUtc(day.year, day.month, day.day, 12, 0, args.timeZone);
    if (!args.weekdays.includes(isoWeekday(noon, args.timeZone))) continue;
    found.push(zonedTimeToUtc(day.year, day.month, day.day, clock.hour, clock.minute, args.timeZone));
  }
  return found;
}

/** The latest slot that has already arrived, within the catch-up window. One slot, never a backlog. */
export function latestDueSlot(args: {
  now: Date;
  weekdays: number[];
  timeLocal: string;
  timeZone: string;
  graceMs?: number;
}): Date | null {
  const grace = args.graceMs ?? GRACE_MS;
  const days = Math.ceil(grace / 86_400_000) + 1;
  let best: Date | null = null;
  for (const slot of slotsInWindow({ ...args, daysBack: days, daysForward: 0 })) {
    const age = args.now.getTime() - slot.getTime();
    if (age < 0 || age > grace) continue;
    if (!best || slot.getTime() > best.getTime()) best = slot;
  }
  return best;
}

export function upcomingSlot(args: {
  now: Date;
  weekdays: number[];
  timeLocal: string;
  timeZone: string;
}): Date | null {
  let best: Date | null = null;
  for (const slot of slotsInWindow({ ...args, daysBack: 0, daysForward: 8 })) {
    if (slot.getTime() <= args.now.getTime()) continue;
    if (!best || slot.getTime() < best.getTime()) best = slot;
  }
  return best;
}
