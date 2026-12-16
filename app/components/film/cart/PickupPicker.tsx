import {useEffect, useId, useState, type RefObject} from 'react';
import type {FetcherWithComponents} from 'react-router';
import {CartForm} from '@shopify/hydrogen';
import {PICKUP_FETCHER, type SavedPickup} from './usePickup';
import type {PickupWindow} from '~/lib/pickup';

// Pickup day and time (PORTING-DECISIONS.md · D.9), as two rows of radio chips. Choosing both
// saves them on the cart through /cart, which checks them again. Without JavaScript the same form
// has a Save button (film.css hides it once motion runs).

export function PickupPicker({
  window: pickup,
  limited,
  saved,
  message,
  onUnsaved,
  firstRef,
}: {
  window: PickupWindow;
  /** The dishes in the cart not made every day, and their days (empty: none open). */
  limited: {name: string; when: string}[];
  saved: SavedPickup;
  /** What's wrong, if anything: not chosen, closed since, or not saved. */
  message: string | null;
  /** The day was changed to one without the chosen time, so the cart still has the old pickup. */
  onUnsaved: (unsaved: boolean) => void;
  firstRef: RefObject<HTMLInputElement>;
}) {
  const id = useId();
  const [date, setDate] = useState(saved.date);
  // The cart can change elsewhere (another tab, then a reload of the data here).
  useEffect(() => setDate(saved.date), [saved.date]);
  const chosen = pickup.days.find((day) => day.date === date);

  // Slots can differ by date. Before a day is chosen, show every one.
  const slots = chosen?.slots ?? [
    ...new Set(pickup.days.flatMap((day) => day.slots)),
  ];
  const made = limited.map(({name, when}) => `${name} (${when})`);

  if (!pickup.days.length) {
    const none = limited.filter(({when}) => !when).map(({name}) => name);
    if (none.length) {
      return (
        <p className="fb-pickup__message" role="status">
          Orders are closed for {sentence(none)}. Take{' '}
          {none.length === 1 ? 'it' : 'them'} out to order the rest.
        </p>
      );
    }
    if (limited.length) {
      return (
        <p className="fb-pickup__message" role="status">
          Nothing in your box shares a pickup day: {sentence(made)}. Take one
          out and order it separately.
        </p>
      );
    }
    return (
      <p className="fb-pickup__message" role="status">
        No pickup days are open right now. Message us on WhatsApp and
        we&rsquo;ll sort it out.
      </p>
    );
  }

  return (
    <CartForm
      route="/cart"
      fetcherKey={PICKUP_FETCHER}
      action={CartForm.ACTIONS.AttributesUpdateInput}
    >
      {(fetcher: FetcherWithComponents<unknown>) => (
        <div
          className="fb-pickup"
          aria-busy={fetcher.state !== 'idle' || undefined}
          onChange={(event) => {
            const {form} = event.target as HTMLInputElement;
            if (!form) return;
            const values = new FormData(form);
            const day = pickup.days.find(
              (d) => d.date === values.get('pickupDate'),
            );
            setDate(day?.date ?? null);
            const complete = day?.slots.includes(
              String(values.get('pickupSlot')),
            );
            onUnsaved(!complete);
            if (complete) form.requestSubmit();
          }}
        >
          <p className="fb-pickup__intro">
            {pickup.leadDays !== null && (
              <>
                Smoked to order, so we need {pickup.leadDays}{' '}
                {pickup.leadDays === 1 ? 'day' : 'days'}.{' '}
              </>
            )}
            Next pickup: <strong>{pickup.days[0].label}</strong>.
            {pickup.closed.length > 0 && (
              <> Orders are closed for {sentence(pickup.closed)}.</>
            )}
            {limited.length > 0 && <> Only made some days: {sentence(made)}.</>}
          </p>

          <fieldset className="fb-pickup__group">
            <legend className="fb-yanone">Pickup day</legend>
            <div className="fb-pickup__chips">
              {pickup.days.map((day, i) => (
                <label key={day.date} className="fb-pickup__chip">
                  <input
                    ref={i === 0 ? firstRef : undefined}
                    type="radio"
                    name="pickupDate"
                    value={day.date}
                    defaultChecked={day.date === saved.date}
                    aria-describedby={`${id}-by`}
                    required
                  />
                  <span>{day.label}</span>
                </label>
              ))}
            </div>
            <p id={`${id}-by`} className="fb-pickup__by" aria-live="polite">
              {chosen
                ? `For ${chosen.label}, order by ${chosen.orderBy}.`
                : 'Pick a day to see when its orders close.'}
            </p>
          </fieldset>

          <fieldset className="fb-pickup__group">
            <legend className="fb-yanone">Pickup time</legend>
            <div className="fb-pickup__chips">
              {slots.map((slot) => (
                <label key={slot} className="fb-pickup__chip">
                  <input
                    type="radio"
                    name="pickupSlot"
                    value={slot}
                    defaultChecked={slot === saved.slot}
                    required
                  />
                  <span>{slot}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <button type="submit" className="fb-cta fb-cta--s fb-pickup__save">
            Save pickup
          </button>
          <p className="fb-pickup__message" role="status">
            {message}
          </p>
        </div>
      )}
    </CartForm>
  );
}

/** A, B and C */
function sentence(items: string[]) {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
