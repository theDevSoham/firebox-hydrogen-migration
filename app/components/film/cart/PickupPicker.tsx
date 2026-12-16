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
  saved,
  message,
  firstRef,
}: {
  window: PickupWindow;
  saved: SavedPickup;
  /** What's wrong, if anything: not chosen, closed since, or not saved. */
  message: string | null;
  firstRef: RefObject<HTMLInputElement>;
}) {
  const id = useId();
  const [date, setDate] = useState(saved.date);
  // The cart can change elsewhere (another tab, then a reload of the data here).
  useEffect(() => setDate(saved.date), [saved.date]);
  const chosen = pickup.days.find((day) => day.date === date);

  if (!pickup.days.length) {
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
            setDate((values.get('pickupDate') as string | null) ?? null);
            if (values.get('pickupDate') && values.get('pickupSlot')) {
              form.requestSubmit();
            }
          }}
        >
          <p className="fb-pickup__intro">
            Smoked to order, so we need {pickup.leadDays}{' '}
            {pickup.leadDays === 1 ? 'day' : 'days'}. Next pickup:{' '}
            <strong>{pickup.days[0].label}</strong>.
            {pickup.closed.length > 0 && (
              <> Orders are closed for {sentence(pickup.closed)}.</>
            )}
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
              {pickup.slots.map((slot) => (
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
