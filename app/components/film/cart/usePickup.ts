import {useFetcher, useRouteLoaderData} from 'react-router';
import type {CartApiQueryFragment} from 'storefrontapi.generated';
import type {RootLoader} from '~/root';
import {
  cartRules,
  checkPickup,
  limitedTo,
  nextPickup,
  savedPickup,
  toDishRules,
  windowFor,
  type DishRules,
} from '~/lib/pickup';

export const PICKUP_FETCHER = 'cart-pickup';
export type SavedPickup = ReturnType<typeof savedPickup>;

const MESSAGES = {
  ok: null,
  missing: null,
  closed:
    'The pickup you chose isn\u2019t open for everything in your box. Pick another day or time.',
};

const useRules = () => useRouteLoaderData<RootLoader>('root')?.pickup ?? null;

/** What this cart can be booked for, its saved pickup, and whether it can go to checkout. */
export function usePickup(cart: CartApiQueryFragment | null) {
  const rules = useRules();
  const window = rules && windowFor(rules, cartRules(cart));
  const fetcher = useFetcher<{errors?: {message: string}[] | null}>({
    key: PICKUP_FETCHER,
  });
  const saved = savedPickup(cart?.attributes);
  const status = window ? checkPickup(saved, window) : 'missing';
  const error = fetcher.data?.errors?.[0]?.message ?? null;
  const saving = fetcher.state !== 'idle';
  // The dishes not made every pickup day, for saying why a day isn't there.
  const limited = (rules ? (cart?.lines?.nodes ?? []) : []).flatMap(
    ({merchandise: {product}}) => {
      const when = limitedTo(rules!, toDishRules(product));
      return when === null ? [] : [{name: product.title, when}];
    },
  );
  return {
    window,
    limited,
    saved,
    saving,
    // After a refused change the chips show a pickup the cart doesn't have.
    ready: status === 'ok' && !saving && !error,
    message: saving ? null : (error ?? MESSAGES[status]),
  };
}

/** A dish's next pickup day, or when its orders open. Null: the rules didn't load. */
export function useDishPickup(dish: DishRules) {
  const rules = useRules();
  return rules && nextPickup(rules, dish);
}
