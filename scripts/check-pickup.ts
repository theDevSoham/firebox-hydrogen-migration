// The order window's date rules (app/lib/pickup.ts):  npm test

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  PICKUP_DEFAULTS,
  checkPickup,
  pickupWindow,
  savedPickup,
  toPickupSettings,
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
