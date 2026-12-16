import {redirect} from 'react-router';
import type {Route} from './+types/($locale).cart_.checkout';
import {checkPickup, savedPickup} from '~/lib/pickup';
import {loadPickupWindow} from '~/lib/pickup.server';

// /cart/checkout: the only way from this site to Shopify's checkout (D.9). The order window is
// checked again here, against the clock, because a cart can sit open past its closing time.
// Link to it with a plain <a>: it redirects to another site.

export async function loader({context}: Route.LoaderArgs) {
  const {cart: cartApi, storefront} = context;
  const [cart, window] = await Promise.all([
    cartApi.get(),
    loadPickupWindow(storefront, {fresh: true}),
  ]);
  const headers = {'Cache-Control': 'no-store'};
  if (!cart?.totalQuantity || !cart.checkoutUrl) {
    return redirect('/cart', {headers});
  }
  const pickup = checkPickup(savedPickup(cart.attributes), window);
  if (pickup !== 'ok') return redirect(`/cart?pickup=${pickup}`, {headers});
  return redirect(cart.checkoutUrl, {headers});
}
