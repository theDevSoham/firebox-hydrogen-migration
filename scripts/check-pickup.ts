// The order window's date rules (app/lib/pickup.ts):  npm test

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  PICKUP_DEFAULTS,
  checkPickup,
  limitedTo,
  nextPickup,
  pickupWindow,
  rulesFor,
  savedPickup,
  toDishRules,
  toPickup,
  toPickupSettings,
  windowFor,
  withPickup,
  type PickupSettings,
} from '../app/lib/pickup';

const everyDay: PickupSettings = {
  ...PICKUP_DEFAULTS,
  openDays: [...PICKUP_DEFAULTS.openDays, 'Sunday'],
};
/** A moment in India. 2026-12-18 is a Friday. */
const india = (day: string, time = '12:00') =>
  new Date(`${day}T${time}:00+05:30`);
const first = (day: string, time?: string, settings = everyDay) =>
  pickupWindow(settings, india(day, time)).days[0];

const dish = (id: string, days: string | null = null, lead?: string) =>
  toDishRules({id, pickupDays: {value: days}, pickupLeadDays: {value: lead}});

void test('the client’s examples', () => {
  // Friday is the last day for Tuesday.
  assert.equal(first('2026-12-18').date, '2026-12-22');
  assert.equal(first('2026-12-18').orderBy, 'Fri 18 Dec, 11:59 pm');
  // On Saturday that Tuesday is gone; the one after is open.
  const saturday = pickupWindow(everyDay, india('2026-12-19'));
  assert.ok(saturday.closed.includes('Tue 22 Dec'));
  assert.ok(!saturday.days.some((d) => d.date === '2026-12-22'));
  assert.ok(saturday.days.some((d) => d.date === '2026-12-29'));
  // Monday for that Friday, and for next Monday.
  const monday = pickupWindow(everyDay, india('2026-12-21')).days;
  assert.equal(monday[0].date, '2026-12-25');
  assert.ok(monday.some((d) => d.date === '2026-12-28'));
});

void test('the day turns over at midnight in India, not UTC', () => {
  assert.equal(first('2026-12-18', '23:59').date, '2026-12-22');
  assert.equal(first('2026-12-19', '00:00').date, '2026-12-23');
});

void test('a closing time moves later orders to the next day', () => {
  const six = {...everyDay, cutoffTime: '18:00'};
  assert.equal(first('2026-12-18', '17:59', six).date, '2026-12-22');
  assert.equal(first('2026-12-18', '18:00', six).date, '2026-12-23');
  assert.equal(first('2026-12-18', '12:00', six).orderBy, 'Fri 18 Dec, 6 pm');
});

void test('closed days, blocked dates and the booking limit', () => {
  // Wed 16 Dec + 4 is Sunday.
  assert.equal(
    first('2026-12-16', '12:00', PICKUP_DEFAULTS).date,
    '2026-12-21',
  );
  const blocked = {...PICKUP_DEFAULTS, blockedDates: ['2026-12-21']};
  assert.equal(first('2026-12-16', '12:00', blocked).date, '2026-12-22');
  const last = pickupWindow(everyDay, india('2026-12-18')).days.at(-1);
  assert.equal(last?.date, '2027-01-01');
});

void test('every weekday can always be booked', () => {
  for (let d = 14; d <= 20; d++) {
    const {days} = pickupWindow(everyDay, india(`2026-12-${d}`, '23:30'));
    const names = new Set(days.map((day) => day.label.slice(0, 3)));
    assert.equal(names.size, 7, `ordering on 2026-12-${d}`);
  }
});

void test('a dish’s own days and wait', () => {
  const days = (dishes: Parameters<typeof rulesFor>[1], day = '2026-12-16') =>
    pickupWindow(rulesFor(everyDay, dishes), india(day)).days;
  const any = dish('any');
  const tuesday = dish('tue', '["Tuesday"]');
  const friday = dish('fri', '["Friday","Nopeday"]');
  const slow = dish('slow', null, '10');

  // Nothing set: the kitchen's rules.
  assert.deepEqual(rulesFor(everyDay, [any]), everyDay);
  // Tuesdays only: open on Friday, a week later on Saturday.
  assert.equal(days([tuesday], '2026-12-18')[0].date, '2026-12-22');
  assert.equal(days([tuesday], '2026-12-19')[0].date, '2026-12-29');
  assert.ok(days([tuesday]).every((d) => d.label.startsWith('Tue')));
  // Together: the shared days and the longest wait.
  assert.equal(days([any, tuesday])[0].date, '2026-12-22');
  assert.equal(days([tuesday, slow])[0].date, '2026-12-29');
  assert.deepEqual(days([tuesday, friday]), []);
  // One day a week with a long wait still has a date, whatever day it's ordered on.
  const slowFriday = {...friday, leadDays: 30};
  for (let d = 14; d <= 20; d++) {
    assert.ok(days([slowFriday], `2026-12-${d}`).length > 0);
  }
  // A day the kitchen is closed stays closed.
  const sunday = dish('sun', '["Sunday"]');
  assert.deepEqual(rulesFor(PICKUP_DEFAULTS, [sunday]).openDays, []);
});

void test('specials follow the calendar', () => {
  // 15:30 UTC is 9 pm in India. The second entry leaves the UTC mark out, as Shopify may.
  const entries = [
    {
      date: {value: '2026-12-22'},
      orders_open: {value: '2026-12-14T04:30:00Z'},
      orders_close: {value: '2026-12-18T15:30:00Z'},
      dishes: {value: '["ribs","brisket"]'},
      // 7 pm and, given first, 8:30 pm in India.
      slot_times: {value: '["2026-12-22T15:00:00Z","2026-12-22T13:30:00Z"]'},
    },
    {
      date: {value: '2027-01-12'},
      orders_close: {value: '2027-01-08T18:30:00'},
      dishes: {value: '["ribs"]'},
    },
    // A Sunday, when the kitchen's weekly days are closed.
    {
      date: {value: '2026-12-27'},
      orders_close: {value: '2026-12-20T15:30:00Z'},
      dishes: {value: '["sunday"]'},
    },
    // No closing time: never open, and never on the weekly days either.
    {date: {value: '2026-12-29'}, dishes: {value: '["broken"]'}},
  ];
  const at = (day: string, time?: string, blocked = '[]') =>
    toPickup(
      {blocked_dates: {value: blocked}},
      entries,
      india(day, time).getTime(),
    );
  const dates = (pickup: ReturnType<typeof at>, ...ids: string[]) =>
    windowFor(
      pickup,
      ids.map((id) => dish(id)),
    ).days.map((d) => d.date);
  const ribs = dish('ribs');
  const open = at('2026-12-18', '20:59');
  const shut = at('2026-12-18', '21:00');

  // Before it opens, the card says when.
  const before = nextPickup(at('2026-12-13'), dish('brisket'));
  assert.equal(before.day, null);
  assert.equal(before.opens, 'Mon 14 Dec, 10 am');
  // Closes to the minute, then moves on to the next date by itself.
  assert.equal(nextPickup(open, ribs).day, 'Tue 22 Dec');
  assert.equal(nextPickup(open, ribs).orderBy, 'Fri 18 Dec, 9 pm');
  assert.equal(nextPickup(shut, ribs).day, 'Tue 12 Jan');
  assert.equal(nextPickup(shut, ribs).orderBy, 'Fri 8 Jan, 11:59 pm');
  assert.deepEqual(windowFor(shut, [ribs]).closed, ['Tue 22 Dec']);
  // With no date left it doesn't go back to the weekly days, even once its entry is past.
  assert.deepEqual(dates(shut, 'brisket'), []);
  assert.deepEqual(dates(at('2027-02-01'), 'ribs'), []);
  assert.deepEqual(dates(open, 'broken'), []);
  assert.equal(limitedTo(shut, dish('brisket')), '');
  assert.equal(limitedTo(open, ribs), 'Tue 22 Dec, Tue 12 Jan');
  // The calendar opens a weekday the weekly rules don't; a closed date beats the calendar.
  assert.deepEqual(dates(open, 'sunday'), ['2026-12-27']);
  assert.deepEqual(dates(at('2026-12-18', '12:00', '["2026-12-22"]'), 'ribs'), [
    '2027-01-12',
  ]);

  // Together: shared dates only, the special's slots, and the earlier closing time.
  assert.deepEqual(dates(open, 'ribs', 'brisket'), ['2026-12-22']);
  assert.deepEqual(dates(open, 'ribs', 'sunday'), []);
  const mixed = windowFor(open, [ribs, dish('weekly')]).days;
  assert.deepEqual(
    mixed.map((d) => d.date),
    ['2026-12-22', '2027-01-12'],
  );
  assert.deepEqual(mixed[0].slots, ['7 pm', '8:30 pm']);
  assert.equal(mixed[0].orderBy, 'Fri 18 Dec, 9 pm');
  const slow = windowFor(open, [ribs, dish('slow', null, '6')]).days;
  assert.deepEqual(
    slow.map((d) => d.orderBy),
    ['Wed 6 Jan, 11:59 pm'],
  );
  // The slot must belong to the date.
  const window = windowFor(open, [ribs]);
  const check = (date: string, slot: string) =>
    checkPickup({date, slot}, window);
  assert.equal(check('2026-12-22', '7 pm'), 'ok');
  assert.equal(check('2026-12-22', '12 pm – 3 pm'), 'closed');
  assert.equal(check('2027-01-12', '12 pm – 3 pm'), 'ok');
  // Dishes not on the calendar keep the weekly rules.
  assert.equal(dates(open, 'weekly')[0], '2026-12-22');
  assert.equal(windowFor(open, [dish('weekly')]).days.length > 5, true);
});

void test('slots run up to 4 days after the pickup date', () => {
  const at = (day: string, time?: string) =>
    toPickup(
      null,
      [
        {
          date: {value: '2026-12-22'},
          orders_close: {value: '2026-12-25T18:30:00Z'},
          dishes: {value: '["ribs"]'},
          slot_times: {
            value: JSON.stringify([
              '2026-12-21T06:30:00Z', // Mon 21, noon: the day before
              '2026-12-21T18:30:00Z', // Tue 22, midnight in India
              '2026-12-23T11:30:00Z', // Wed 23, 5 pm
              '2026-12-26T11:30:00Z', // Sat 26, 5 pm: the last day
              '2026-12-26T18:30:00Z', // Sun 27, midnight: too late
            ]),
          },
        },
        {
          date: {value: '2026-12-23'},
          orders_close: {value: '2026-12-19T15:30:00Z'},
          dishes: {value: '["ribs"]'},
          slot_times: {value: '["2026-12-23T12:30:00Z"]'},
        },
        {
          date: {value: '2026-12-22'},
          orders_close: {value: '2026-12-19T15:30:00Z'},
          dishes: {value: '["wrong"]'},
          slot_times: {value: '["2027-01-22T12:30:00Z"]'},
        },
      ],
      india(day, time).getTime(),
    );
  const days = (pickup: ReturnType<typeof at>, id = 'ribs') =>
    windowFor(pickup, [dish(id)]).days.map((d) => [d.label, ...d.slots]);

  // Two entries share the 23rd, until one of them closes.
  const both = at('2026-12-18');
  assert.deepEqual(days(both), [
    ['Tue 22 Dec', '12 am'],
    ['Wed 23 Dec', '5 pm', '6 pm'],
    ['Sat 26 Dec', '5 pm'],
  ]);
  assert.equal(
    windowFor(both, [dish('ribs')]).days[1].orderBy,
    'Sat 19 Dec, 9 pm',
  );
  // Past slots go, and later ones stay after the pickup date itself.
  assert.deepEqual(days(at('2026-12-23', '16:59')), [
    ['Wed 23 Dec', '5 pm'],
    ['Sat 26 Dec', '5 pm'],
  ]);
  assert.deepEqual(days(at('2026-12-23', '17:00')), [['Sat 26 Dec', '5 pm']]);
  // Slots all out of range offer nothing, not the usual times.
  assert.deepEqual(days(both, 'wrong'), []);
});

void test('a cart’s pickup is re-checked against now', () => {
  const slot = everyDay.slots[0];
  const cart = withPickup([{key: 'Gift', value: 'yes'}], '2026-12-22', slot);
  assert.deepEqual(cart, [
    {key: 'Gift', value: 'yes'},
    {key: 'Pickup date', value: '2026-12-22'},
    {key: 'Pickup day', value: 'Tuesday 22 December'},
    {key: 'Pickup slot', value: slot},
  ]);
  assert.equal(withPickup(cart, '2026-12-23', slot).length, 4);

  const friday = pickupWindow(everyDay, india('2026-12-18'));
  const saturday = pickupWindow(everyDay, india('2026-12-19'));
  assert.equal(checkPickup(savedPickup(cart), friday), 'ok');
  assert.equal(checkPickup(savedPickup(cart), saturday), 'closed');
  assert.equal(checkPickup(savedPickup([]), friday), 'missing');
  assert.equal(
    checkPickup({date: '2026-12-22', slot: 'midnight'}, friday),
    'closed',
  );
});

void test('empty or broken settings fall back to the defaults', () => {
  assert.deepEqual(toPickupSettings(null), PICKUP_DEFAULTS);
  assert.deepEqual(
    toPickupSettings({
      lead_days: {value: '0'},
      cutoff_time: {value: '6pm'},
      open_days: {value: 'nope'},
      slots: {value: '[]'},
    }),
    PICKUP_DEFAULTS,
  );
  assert.deepEqual(
    toPickupSettings({
      lead_days: {value: '5'},
      cutoff_time: {value: '18:00'},
      open_days: {value: '["Tuesday"]'},
      blocked_dates: {value: '["2026-12-25"]'},
      slots: {value: '["5 pm – 6 pm"]'},
      booking_days: {value: '21'},
    }),
    {
      leadDays: 5,
      cutoffTime: '18:00',
      openDays: ['Tuesday'],
      blockedDates: ['2026-12-25'],
      slots: ['5 pm – 6 pm'],
      bookingDays: 21,
    },
  );
});
