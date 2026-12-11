import type { ReadableAtom } from 'nanostores';
import { useEffect, useState } from 'preact/hooks';
import { me, type Me } from '../../lib/me';

export function useStore<T>(store: ReadableAtom<T>) {
  const [value, set] = useState(store.get());
  useEffect(() => store.subscribe(set), [store]);
  return value;
}

/** Null until /api/me answers; render the anonymous view meanwhile. */
export function useMe() {
  const [value, set] = useState<Me | null>(null);
  useEffect(() => void me().then(set), []);
  return value;
}
