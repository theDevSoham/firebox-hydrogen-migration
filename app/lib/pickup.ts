// The order window (PORTING-DECISIONS.md · D.9): which pickup days and slots a customer can choose
// right now. Everything is smoked to order, so a pickup day closes `leadDays` calendar days ahead:
// with 4, Friday is the last day to order for Tuesday. The owner sets the rules in Shopify: the
// kitchen's in the pickup_settings entry, and a dish's own (its pickup days, its days needed) on
// the product. A special has calendar dates instead (pickup_date entries), each with its own
// opening and closing time. This file only does the date maths. No imports, so the setup script and the tests
// share it.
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

/** A dish's own rules, from its product. Empty ones follow the kitchen's. */
export type DishRules = {
  /** The product's id, which calendar dates are linked to. */
  id: string;
  /** The weekdays it can be collected on. Empty: every pickup day. */
  days: string[];
  /** Replaces the kitchen's leadDays. Null: the same as the kitchen's. */
  leadDays: number | null;
};

/** A day from the calendar (a pickup_date entry has one or more), for the dishes linked to it. */
export type CalendarDate = {
  date: string;
  /** When ordering starts. Null: already open. */
  opensAt: number | null;
  closesAt: number;
  dishes: string[];
  /** Empty: the kitchen's slots. */
  slots: string[];
};

/** Every rule and the server's clock: what the browser needs to work out any window. */
export type Pickup = {
  settings: PickupSettings;
  /** The calendar's dates from today on. */
  calendar: CalendarDate[];
  /** Every dish ever linked to a calendar date. The weekly rules never apply to these. */
  specials: string[];
  now: number;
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
  closesAt: number;
  /** Fri 18 Dec, 11:59 pm */
  orderBy: string;
  slots: string[];
};

export type PickupWindow = {
  /** Null with a special in the cart: its dates follow the calendar, not a wait. */
  leadDays: number | null;
  days: PickupDay[];
  /** Open days coming up that can no longer be ordered for. */
  closed: string[];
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

/** 18:00 → 6 pm */
function clock(time: string) {
  const [h, m] = time.split(':').map(Number);
  const minutes = m ? `:${String(m).padStart(2, '0')}` : '';
  return `${h % 12 || 12}${minutes} ${h < 12 ? 'am' : 'pm'}`;
}

/** A moment as Fri 18 Dec, 9 pm. Midnight reads as the end of the day before. */
function moment(at: number) {
  const {time} = indiaNow(new Date(at));
  const shown = indiaNow(new Date(time === '00:00' ? at - 60_000 : at));
  return `${shortDay(shown.day)}, ${clock(shown.time)}`;
}

const indiaTime = (day: string, time: string) =>
  Date.parse(`${day}T${time}:00+05:30`);

const pickupDay = (
  date: string,
  closesAt: number,
  slots: string[],
): PickupDay => ({
  date,
  label: shortDay(date),
  closesAt,
  orderBy: moment(closesAt),
  slots,
});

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

/** A Shopify date and time. Shopify sends UTC, sometimes without saying so. */
function instant(field: Field): number | null {
  const value = field?.value;
  if (!value) return null;
  const at = Date.parse(
    /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`,
  );
  return Number.isNaN(at) ? null : at;
}

/** Slots can run from the pickup date to this many days after it. */
const SLOT_RANGE_DAYS = 4;

/**
 * A calendar entry's days, each with its times in order. Slots outside the range, or already past,
 * are left out. An entry with no slots set is its pickup date, at the kitchen's usual times.
 */
function slotDays(date: string, times: string[], now: number) {
  if (!times.length) return new Map<string, string[]>([[date, []]]);
  const last = addDays(date, SLOT_RANGE_DAYS);
  const days = new Map<string, string[]>();
  const moments = times
    .map((value) => instant({value}))
    .filter((at): at is number => at !== null && at > now)
    .sort((a, b) => a - b);
  for (const at of new Set(moments)) {
    const {day, time} = indiaNow(new Date(at));
    if (day < date || day > last) continue;
    days.set(day, [...(days.get(day) ?? []), clock(time)]);
  }
  return days;
}

/**
 * Everything the owner set, as of now. A calendar entry with no usable date or closing time offers
 * nothing, but its dishes still count as specials, so a mistake never opens them all week.
 */
export function toPickup(
  entry: Parameters<typeof toPickupSettings>[0],
  dates: {
    date?: Field;
    orders_open?: Field;
    orders_close?: Field;
    dishes?: Field;
    slot_times?: Field;
  }[],
  now: number,
): Pickup {
  const today = indiaNow(new Date(now)).day;
  const calendar: CalendarDate[] = [];
  for (const entry of dates) {
    const date = entry.date?.value ?? '';
    const closesAt = instant(entry.orders_close);
    if (!DATE.test(date) || closesAt === null) continue;
    for (const [day, slots] of slotDays(date, list(entry.slot_times), now)) {
      if (day < today) continue;
      calendar.push({
        date: day,
        opensAt: instant(entry.orders_open),
        closesAt,
        dishes: list(entry.dishes),
        slots,
      });
    }
  }
  return {
    settings: toPickupSettings(entry),
    calendar: calendar.sort((a, b) => a.date.localeCompare(b.date)),
    specials: [...new Set(dates.flatMap((entry) => list(entry.dishes)))],
    now,
  };
}

type ProductFields = {id: string; pickupDays?: Field; pickupLeadDays?: Field};

/** A dish's id, firebox.pickup_days and firebox.pickup_lead_days. */
export function toDishRules(product: ProductFields): DishRules {
  const chosen = list(product.pickupDays);
  return {
    id: product.id,
    days: WEEKDAY_CHOICES.filter((day) => chosen.includes(day)),
    leadDays: count(product.pickupLeadDays, 0) || null,
  };
}

/** The rules of every dish in a cart. */
export function cartRules(
  cart:
    | {
        lines?: {
          nodes: {merchandise: {product: ProductFields}}[];
        };
      }
    | null
    | undefined,
): DishRules[] {
  return (cart?.lines?.nodes ?? []).map(({merchandise: {product}}) =>
    toDishRules(product),
  );
}

/**
 * The rules for dishes collected together: only the days they all share, and the longest wait.
 * Booking always reaches a full week past the wait, so a dish made one day a week has a date.
 */
export function rulesFor(
  settings: PickupSettings,
  dishes: DishRules[],
): PickupSettings {
  const leadDays = dishes.length
    ? Math.max(...dishes.map((dish) => dish.leadDays ?? settings.leadDays))
    : settings.leadDays;
  return {
    ...settings,
    leadDays,
    openDays: settings.openDays.filter((day) =>
      dishes.every((dish) => !dish.days.length || dish.days.includes(day)),
    ),
    bookingDays: Math.max(settings.bookingDays, leadDays + 7),
  };
}

/** A special's calendar: the dates to order for now, those closed, and when the next one opens. */
function calendarFor({settings, calendar, now}: Pickup, dish: DishRules) {
  const open = new Map<string, PickupDay>();
  const closed = new Set<string>();
  let opensAt: number | null = null;
  for (const entry of calendar) {
    // The kitchen's closed dates win over the calendar.
    if (!entry.dishes.includes(dish.id)) continue;
    if (settings.blockedDates.includes(entry.date)) continue;
    if (now >= entry.closesAt) {
      closed.add(entry.date);
    } else if (entry.opensAt !== null && now < entry.opensAt) {
      opensAt = Math.min(opensAt ?? Infinity, entry.opensAt);
    } else {
      // Two entries can share a day: offer both their slots, and close with the first to close.
      const other = open.get(entry.date);
      const slots = entry.slots.length ? entry.slots : settings.slots;
      open.set(
        entry.date,
        pickupDay(
          entry.date,
          Math.min(entry.closesAt, other?.closesAt ?? Infinity),
          [...new Set([...(other?.slots ?? []), ...slots])],
        ),
      );
    }
  }
  return {
    days: [...open.values()],
    closed: [...closed].filter((date) => !open.has(date)).map(shortDay),
    opensAt,
  };
}

/**
 * What these dishes can be booked for together, at the moment the server read the rules: the days
 * every one of them has, each closing when the first of them closes.
 */
export function windowFor(pickup: Pickup, dishes: DishRules[]): PickupWindow {
  const {settings, now} = pickup;
  const specials = dishes.filter((dish) => pickup.specials.includes(dish.id));
  const weekly = dishes.filter((dish) => !pickup.specials.includes(dish.id));
  const rules = rulesFor(settings, weekly);
  if (!specials.length) return pickupWindow(rules, new Date(now));

  const calendars = specials.map((dish) => calendarFor(pickup, dish));
  const sets = calendars.map(({days}) => days);
  if (weekly.length) {
    // The calendar can reach further ahead than weekly booking does.
    const last = pickup.calendar.at(-1)?.date;
    const ahead = last
      ? Math.ceil((indiaTime(last, '23:59') - now) / DAY_MS)
      : 0;
    sets.push(
      pickupWindow(
        {...rules, bookingDays: Math.max(rules.bookingDays, ahead)},
        new Date(now),
      ).days,
    );
  }
  const days = sets[0].flatMap((first) => {
    const same = sets.map((set) => set.find((day) => day.date === first.date));
    if (!same.every((day) => day !== undefined)) return [];
    // Weekly dishes go with the special's slots.
    const slots = same
      .slice(0, specials.length)
      .reduce(
        (all, day) => all.filter((s) => day.slots.includes(s)),
        first.slots,
      );
    const closesAt = Math.min(...same.map((day) => day.closesAt));
    return slots.length ? [pickupDay(first.date, closesAt, slots)] : [];
  });
  return {
    leadDays: null,
    days,
    closed: [...new Set(calendars.flatMap(({closed}) => closed))],
  };
}

/** For a dish card: its first open day, or when ordering next opens. */
export function nextPickup(pickup: Pickup, dish: DishRules) {
  const next = windowFor(pickup, [dish]).days[0];
  const opensAt = next ? null : calendarFor(pickup, dish).opensAt;
  return {
    day: next?.label ?? null,
    orderBy: next?.orderBy ?? null,
    special: pickup.specials.includes(dish.id),
    opens: opensAt === null ? null : moment(opensAt),
  };
}

/**
 * The days a dish is limited to, in words: 'Tuesdays', or a special's dates, 'Tue 22 Dec'. Null:
 * any pickup day. Empty: a special with nothing open.
 */
export function limitedTo(pickup: Pickup, dish: DishRules): string | null {
  if (!pickup.specials.includes(dish.id)) {
    return dish.days.length ? dayNames(dish.days) : null;
  }
  return calendarFor(pickup, dish)
    .days.slice(0, 3)
    .map((day) => day.label)
    .join(', ');
}

/** ['Tuesday', 'Friday'] → Tue & Fri; ['Tuesday'] → Tuesdays */
export function dayNames(days: string[]) {
  if (days.length === 1) return `${days[0]}s`;
  const short = days.map((day) => day.slice(0, 3));
  return `${short.slice(0, -1).join(', ')} & ${short.at(-1)}`;
}

// ---------- the window ----------

/** The days and slots the weekly rules offer at this moment. */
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
      const closes = indiaTime(
        addDays(date, -settings.leadDays),
        settings.cutoffTime ?? '23:59',
      );
      days.push(pickupDay(date, closes, settings.slots));
    }
  }
  return {leadDays: settings.leadDays, days, closed};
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
  return window.days.some((d) => d.date === date && d.slots.includes(slot))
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
