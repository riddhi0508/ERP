import { useCallback, useEffect, useRef, useState } from 'react';

interface AsyncListState<T> {
  items: T[];
  loading: boolean;
  error: boolean;
}

export function useAsyncList<T>(
  fetcher: () => Promise<T[]>,
  identity: (a: T, b: T) => boolean,
): AsyncListState<T> & {
  reload: () => void;
  setItem: (next: T) => void;
} {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const mounted = useRef(true);
  // Pages pass small inline functions such as `() => materialRepository.list()`.
  // Keeping the latest function in a ref prevents its new identity on each render
  // from retriggering the initial-load effect.
  const fetcherRef = useRef(fetcher);
  const identityRef = useRef(identity);
  fetcherRef.current = fetcher;
  identityRef.current = identity;

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    fetcherRef.current()
      .then((data) => mounted.current && setItems(data))
      .catch(() => mounted.current && setError(true))
      .finally(() => mounted.current && setLoading(false));
  }, []);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const setItem = useCallback(
    (next: T) => {
      setItems((prev) =>
        prev.map((it) => (identityRef.current(it, next) ? next : it)),
      );
    },
    [],
  );

  return { items, loading, error, reload: load, setItem };
}
