import {useEffect} from 'react';
import {useRevalidator} from 'react-router';

const STALE_AFTER_MS = 30_000;

/**
 * Reloads the page's data when someone comes back to it (another tab, or Back from checkout), so
 * pickup days changed in Shopify or closed since don't linger on an open page.
 */
export function useFreshData() {
  const {revalidate} = useRevalidator();
  useEffect(() => {
    let loadedAt = Date.now();
    const refresh = () => {
      loadedAt = Date.now();
      void revalidate();
    };
    const onVisible = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - loadedAt > STALE_AFTER_MS
      ) {
        refresh();
      }
    };
    // Back from checkout can restore the page exactly as it was left.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onShow);
    };
  }, [revalidate]);
}
