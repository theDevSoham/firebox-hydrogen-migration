import {useFetcher, useRouteLoaderData} from 'react-router';
import type {RootLoader} from '~/root';
import {checkPickup, savedPickup} from '~/lib/pickup';

export const PICKUP_FETCHER = 'cart-pickup';
export type SavedPickup = ReturnType<typeof savedPickup>;

const MESSAGES = {
  ok: null,
  missing: null,
  closed:
    'Orders for the pickup you chose have closed. Please pick another day or time.',
};

/** The order window, the cart's pickup, and whether it can go to checkout. */
export function usePickup(attributes: Parameters<typeof savedPickup>[0]) {
  const window = useRouteLoaderData<RootLoader>('root')?.pickup ?? null;
  const fetcher = useFetcher<{errors?: {message: string}[] | null}>({
    key: PICKUP_FETCHER,
  });
  const saved = savedPickup(attributes);
  const status = window ? checkPickup(saved, window) : 'missing';
  const error = fetcher.data?.errors?.[0]?.message ?? null;
  const saving = fetcher.state !== 'idle';
  return {
    window,
    saved,
    saving,
    // After a refused change the chips show a pickup the cart doesn't have.
    ready: status === 'ok' && !saving && !error,
    message: saving ? null : (error ?? MESSAGES[status]),
  };
}

/** The first day an order placed now can be collected. */
export function useNextPickup() {
  return useRouteLoaderData<RootLoader>('root')?.pickup?.days[0] ?? null;
}
