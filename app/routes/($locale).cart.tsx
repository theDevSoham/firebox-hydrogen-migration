import {
  useActionData,
  useLoaderData,
  useSearchParams,
  data,
  type HeadersFunction,
} from 'react-router';
import type {Route} from './+types/cart';
import type {CartQueryDataReturn} from '@shopify/hydrogen';
import {CartForm} from '@shopify/hydrogen';
import {CartContents} from '~/components/film/cart/CartContents';
import {SiteNav} from '~/components/film/site/SiteNav';
import {cartRules, checkPickup, windowFor, withPickup} from '~/lib/pickup';
import {loadPickup} from '~/lib/pickup.server';
import {useFreshData} from '~/lib/useFreshData';
import filmStyles from '~/styles/film.css?url';

// The cart page, in the film's look (`handle.film` drops the skeleton's chrome, app/root.tsx).
// The film opens the drawer instead; this page is for links, no-JavaScript visits, and the
// "back to cart" link from Shopify's checkout.
export const handle = {film: true};

export const links: Route.LinksFunction = () => [
  {rel: 'stylesheet', href: filmStyles},
];

export const meta: Route.MetaFunction = () => {
  return [
    {title: 'Your box · The Firebox'},
    {name: 'robots', content: 'noindex'},
    {name: 'theme-color', content: '#160B06'},
  ];
};

export const headers: HeadersFunction = ({actionHeaders}) => actionHeaders;

export async function action({request, context}: Route.ActionArgs) {
  const {cart} = context;

  const formData = await request.formData();

  const {action, inputs} = CartForm.getFormInput(formData);

  if (!action) {
    throw new Error('No action provided');
  }

  let status = 200;
  let result: CartQueryDataReturn;

  switch (action) {
    case CartForm.ACTIONS.LinesAdd:
      result = await cart.addLines(inputs.lines);
      break;
    case CartForm.ACTIONS.LinesUpdate:
      result = await cart.updateLines(inputs.lines);
      break;
    case CartForm.ACTIONS.LinesRemove:
      result = await cart.removeLines(inputs.lineIds);
      break;
    case CartForm.ACTIONS.DiscountCodesUpdate: {
      const formDiscountCode = inputs.discountCode;

      // User inputted discount code
      const discountCodes = (
        formDiscountCode ? [formDiscountCode] : []
      ) as string[];

      // Combine discount codes already applied on cart
      discountCodes.push(...inputs.discountCodes);

      result = await cart.updateDiscountCodes(discountCodes);
      break;
    }
    case CartForm.ACTIONS.GiftCardCodesAdd: {
      const formGiftCardCode = inputs.giftCardCode;

      const giftCardCodes = (
        formGiftCardCode ? [formGiftCardCode] : []
      ) as string[];

      result = await cart.addGiftCardCodes(giftCardCodes);
      break;
    }
    case CartForm.ACTIONS.GiftCardCodesRemove: {
      const appliedGiftCardIds = inputs.giftCardCodes as string[];
      result = await cart.removeGiftCardCodes(appliedGiftCardIds);
      break;
    }
    case CartForm.ACTIONS.BuyerIdentityUpdate: {
      result = await cart.updateBuyerIdentity({
        ...inputs.buyerIdentity,
      });
      break;
    }
    case CartForm.ACTIONS.AttributesUpdateInput: {
      // The pickup day and slot (D.9): the only attributes a customer sets.
      const date = String(inputs.pickupDate ?? '');
      const slot = String(inputs.pickupSlot ?? '');
      const [current, rules] = await Promise.all([
        cart.get(),
        loadPickup(context.storefront, {fresh: true}),
      ]);
      const pickup = checkPickup(
        {date, slot},
        windowFor(rules, cartRules(current)),
      );
      if (pickup !== 'ok') {
        return data(
          {
            cart: current,
            errors: [
              {
                message:
                  pickup === 'missing'
                    ? 'Pick a day and a time.'
                    : 'That pickup isn’t open for everything in your box. Pick another day or time.',
              },
            ],
            warnings: [],
            analytics: {cartId: current?.id},
          },
          {status: 400},
        );
      }
      result = await cart.updateAttributes(
        withPickup(current?.attributes, date, slot),
      );
      break;
    }
    default:
      throw new Error(`${action} cart action is not defined`);
  }

  const cartId = result?.cart?.id;
  const headers = cartId ? cart.setCartId(result.cart.id) : new Headers();
  const {cart: cartResult, errors, warnings} = result;

  const redirectTo = formData.get('redirectTo') ?? null;
  if (typeof redirectTo === 'string') {
    status = 303;
    headers.set('Location', redirectTo);
  }

  return data(
    {
      cart: cartResult,
      errors,
      warnings,
      analytics: {
        cartId,
      },
    },
    {status, headers},
  );
}

export async function loader({context}: Route.LoaderArgs) {
  const {cart} = context;
  return await cart.get();
}

export default function Cart() {
  const cart = useLoaderData<typeof loader>();
  useFreshData();
  // Set by /cart/checkout when it turns a cart back, or (without JavaScript) by a refused pickup.
  const refused = Boolean(useActionData<typeof action>()?.errors?.length);
  const turnedBack = useSearchParams()[0].has('pickup') || refused;

  return (
    <div className="fb-cart-page">
      <SiteNav home="/" />
      <main id="content" className="fb-cart">
        <h1 className="fb-anton fb-cart__title">Your box</h1>
        <CartContents
          cart={cart ?? null}
          onBrowse={{href: '/#menu'}}
          askForPickup={turnedBack}
        />
      </main>
    </div>
  );
}
