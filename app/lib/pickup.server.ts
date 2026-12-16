import type {Storefront} from '@shopify/hydrogen';
import {PICKUP_QUERY} from '~/lib/film/query';
import {pickupWindow, toPickupSettings, type PickupWindow} from '~/lib/pickup';

/**
 * The order window right now. Throws when Shopify can't be reached, rather than falling back to
 * the defaults: those could let an order through that the real settings wouldn't. Showing the
 * days may read a minute-old cache (D.3.2); checking an order must be `fresh`.
 */
export async function loadPickupWindow(
  storefront: Storefront,
  {fresh = false}: {fresh?: boolean} = {},
): Promise<PickupWindow> {
  const {pickup, errors} = await storefront.query(PICKUP_QUERY, {
    cache: fresh ? storefront.CacheNone() : storefront.CacheShort(),
  });
  if (errors) throw errors;
  return pickupWindow(toPickupSettings(pickup), new Date());
}
