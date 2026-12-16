import type {Storefront} from '@shopify/hydrogen';
import {PICKUP_QUERY} from '~/lib/film/query';
import {toPickup, type Pickup} from '~/lib/pickup';

/**
 * The kitchen's pickup rules, the calendar's dates, and the time now. Throws when Shopify can't be reached, rather than
 * falling back to the defaults: those could let an order through that the real settings wouldn't.
 * Showing the days may read a briefly cached copy (D.3.2); checking an order must be `fresh`.
 */
export async function loadPickup(
  storefront: Storefront,
  {fresh = false}: {fresh?: boolean} = {},
): Promise<Pickup> {
  const {pickup, dates, errors} = await storefront.query(PICKUP_QUERY, {
    cache: fresh ? storefront.CacheNone() : storefront.CacheShort(),
  });
  if (errors) throw errors;
  return toPickup(pickup, dates.nodes, Date.now());
}
