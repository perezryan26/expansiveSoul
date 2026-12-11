// Client: who's here, fetched once per page after paint (SPEC §3 caching rule).
export interface Me {
  signedIn: boolean;
  isPaid: boolean;
  avatar: string | null;
}

const anon: Me = { signedIn: false, isPaid: false, avatar: null };
let pending: Promise<Me> | undefined;

export const me = () =>
  (pending ??= fetch('/api/me', { credentials: 'same-origin' })
    .then((r) => (r.ok ? (r.json() as Promise<Me>) : anon))
    .catch(() => anon));
