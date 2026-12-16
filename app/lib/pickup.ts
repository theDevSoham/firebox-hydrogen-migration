// The order window (PORTING-DECISIONS.md · D.9): which pickup days and slots a customer can choose
// right now. Everything is smoked to order, so a pickup day closes `leadDays` calendar days ahead:
// with 4, Friday is the last day to order for Tuesday. The owner sets the rules in Shopify
// (the pickup_settings entry); this file only does the date maths. No imports, so the setup
// script and the tests share it.
//
// Days are 'YYYY-MM-DD' strings in India time. The server runs in UTC, so never read a day off a
// plain Date.

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Monday first, as the admin lists them. */
export const WEEKDAY_CHOICES = [...WEEKDAYS.slice(1), WEEKDAYS[0]];

export type PickupSettings = {
  /** Calendar days between the order and the earliest pickup. */
  leadDays: number;
  /** 'HH:MM' on the last day to order; null is the end of that day. */
  cutoffTime: string | null;
  openDays: string[];
  blockedDates: string[];
  slots: string[];
  /** How many days ahead a customer can book. */
  bookingDays: number;
};

/**
 * What the store starts with, and what an empty field falls back to (D.2.5). The open days and
 * slots are placeholders until the kitchen confirms them.
 */
export const PICKUP_DEFAULTS: PickupSettings = {
  leadDays: 4,
  cutoffTime: null,
  openDays: WEEKDAY_CHOICES.filter((day) => day !== 'Sunday'),
  blockedDates: [],
  slots: ['12 pm – 3 pm', '3 pm – 6 pm', '6 pm – 9 pm'],
  bookingDays: 14,
};

/** The cart attributes, which Shopify copies onto the order for staff (and WhatsApp) to read. */
export const PICKUP_KEYS = {
  /** 2026-12-22: sorts, and is what the checks read. */
  date: 'Pickup date',
  /** Tuesday 22 December: the same day, for people. */
  day: 'Pickup day',
  slot: 'Pickup slot',
} as const;

export type PickupDay = {
  date: string;
  /** Tue 22 Dec */
  label: string;
  /** Fri 18 Dec, 11:59 pm */
  orderBy: string;
};

export type PickupWindow = {
  leadDays: number;
  days: PickupDay[];
  /** Open days coming up that can no longer be ordered for. */
  closed: string[];
  slots: string[];
};

type Attribute = {key: string; value?: string | null};
type Field = {value?: string | null} | null | undefined;

// ---------- days ----------

const DAY_MS = 86_400_000;
const INDIA_OFFSET_MS = 5.5 * 3_600_000; // No daylight saving.

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const addDays = (day: string, n: number) =>
  new Date(toDate(day).getTime() + n * DAY_MS).toISOString().slice(0, 10);

/** The day and 'HH:MM' on a clock in Kolkata. */
function indiaNow(now: Date) {
  const iso = new Date(now.getTime() + INDIA_OFFSET_MS).toISOString();
  return {day: iso.slice(0, 10), time: iso.slice(11, 16)};
}

const weekday = (day: string) => WEEKDAYS[toDate(day).getUTCDay()];

/** Tue 22 Dec */
function shortDay(day: string) {
  const d = toDate(day);
  return `${weekday(day).slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`;
}

/** Tuesday 22 December */
function longDay(day: string) {
  const d = toDate(day);
  return `${weekday(day)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** 18:00 → 6 pm; null → 11:59 pm */
function clock(time: string | null) {
  const [h, m] = (time ?? '23:59').split(':').map(Number);
  const minutes = m ? `:${String(m).padStart(2, '0')}` : '';
  return `${h % 12 || 12}${minutes} ${h < 12 ? 'am' : 'pm'}`;
}

// ---------- settings ----------

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function list(field: Field): string[] {
  try {
    const value: unknown = JSON.parse(field?.value ?? '[]');
    return Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string' && v !== '')
      : [];
  } catch {
    return [];
  }
}

function count(field: Field, fallback: number) {
  const value = Number.parseInt(field?.value ?? '', 10);
  return value > 0 ? value : fallback;
}

/** The pickup_settings entry, with the defaults for anything empty or missing. */
export function toPickupSettings(
  entry:
    | {
        lead_days?: Field;
        cutoff_time?: Field;
        open_days?: Field;
        blocked_dates?: Field;
        slots?: Field;
        booking_days?: Field;
      }
    | null
    | undefined,
): PickupSettings {
  const or = (value: string[], fallback: string[]) =>
    value.length ? value : fallback;
  const cutoff = entry?.cutoff_time?.value ?? '';
  return {
    leadDays: count(entry?.lead_days, PICKUP_DEFAULTS.leadDays),
    cutoffTime: TIME.test(cutoff) ? cutoff : PICKUP_DEFAULTS.cutoffTime,
    openDays: or(
      list(entry?.open_days).filter((day) =>
        (WEEKDAYS as readonly string[]).includes(day),
      ),
      PICKUP_DEFAULTS.openDays,
    ),
    blockedDates: list(entry?.blocked_dates).filter((d) => DATE.test(d)),
    slots: or([...new Set(list(entry?.slots))], PICKUP_DEFAULTS.slots),
    bookingDays: count(entry?.booking_days, PICKUP_DEFAULTS.bookingDays),
  };
}

// ---------- the window ----------

/** The days and slots that can be booked at this moment. */
export function pickupWindow(
  settings: PickupSettings,
  now: Date,
): PickupWindow {
  const {day: today, time} = indiaNow(now);
  // Past the closing time, an order counts as tomorrow's.
  const late = settings.cutoffTime !== null && time >= settings.cutoffTime;
  const earliest = settings.leadDays + (late ? 1 : 0);

  const days: PickupDay[] = [];
  const closed: string[] = [];
  for (let n = 1; n <= settings.bookingDays; n++) {
    const date = addDays(today, n);
    if (!settings.openDays.includes(weekday(date))) continue;
    if (settings.blockedDates.includes(date)) continue;
    if (n < earliest) {
      closed.push(shortDay(date));
    } else {
      days.push({
        date,
        label: shortDay(date),
        orderBy: `${shortDay(addDays(date, -settings.leadDays))}, ${clock(settings.cutoffTime)}`,
      });
    }
  }
  return {leadDays: settings.leadDays, days, closed, slots: settings.slots};
}

/** The day and slot saved on a cart, whether or not they can still be booked. */
export function savedPickup(attributes: Attribute[] | null | undefined) {
  const read = (key: string) =>
    attributes?.find((a) => a.key === key)?.value || null;
  return {date: read(PICKUP_KEYS.date), slot: read(PICKUP_KEYS.slot)};
}

/** 'missing': not chosen yet. 'closed': chosen, but that day or slot can't be booked (any more). */
export function checkPickup(
  {date, slot}: {date: string | null; slot: string | null},
  window: PickupWindow,
): 'ok' | 'missing' | 'closed' {
  if (!date || !slot) return 'missing';
  return window.days.some((d) => d.date === date) && window.slots.includes(slot)
    ? 'ok'
    : 'closed';
}

/** The cart's attributes with this pickup set (Shopify replaces the whole list on every save). */
export function withPickup(
  attributes: Attribute[] | null | undefined,
  date: string,
  slot: string,
): {key: string; value: string}[] {
  const ours: string[] = Object.values(PICKUP_KEYS);
  return [
    ...(attributes ?? [])
      .filter((a) => !ours.includes(a.key))
      .map((a) => ({key: a.key, value: a.value ?? ''})),
    {key: PICKUP_KEYS.date, value: date},
    {key: PICKUP_KEYS.day, value: longDay(date)},
    {key: PICKUP_KEYS.slot, value: slot},
  ];
}
