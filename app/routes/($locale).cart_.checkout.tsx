import {redirect} from 'react-router';
import type {Route} from './+types/($locale).cart_.checkout';
import {cartRules, checkPickup, savedPickup, windowFor} from '~/lib/pickup';
import {loadPickup} from '~/lib/pickup.server';

// /cart/checkout: the only way from this site to Shopify's checkout (D.9). The order window is
// checked again here, against the clock, because a cart can sit open past its closing time.
// Then the customer signs in: Shopify's login page, which comes back here. Link to it with a plain
// <a>: it redirects to another site.

export async function loader({context}: Route.LoaderArgs) {
  const {cart: cartApi, customerAccount, storefront} = context;
  const [cart, rules] = await Promise.all([
    cartApi.get(),
    loadPickup(storefront, {fresh: true}),
  ]);
  const headers = {'Cache-Control': 'no-store'};
  if (!cart?.totalQuantity || !cart.checkoutUrl) {
    return redirect('/cart', {headers});
  }
  const pickup = checkPickup(
    savedPickup(cart.attributes),
    windowFor(rules, cartRules(cart)),
  );
  if (pickup !== 'ok') return redirect(`/cart?pickup=${pickup}`, {headers});
  if (!(await customerAccount.isLoggedIn())) {
    return redirect('/account/login?return_to=/cart/checkout', {headers});
  }
  // Puts the signed-in customer on the cart (Hydrogen adds their token), which may have been
  // started before they signed in. If it fails, Shopify's checkout asks them to sign in itself.
  const {errors, userErrors} = await cartApi.updateBuyerIdentity({});
  if (errors || userErrors?.length) console.error(errors ?? userErrors);
  return redirect(cart.checkoutUrl, {headers});
}
