// Sign out of Cloudflare Access, by hand or after ADMIN_IDLE_MS without activity.
// ponytail: idle is tracked in the browser, so it guards an unattended screen, not a stolen
// token; the Access session duration is the hard limit.
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ADMIN_IDLE_MS, ADMIN_IDLE_WARN_MS } from '../../config';
import Sheet from '../ui/Sheet';

/** Last activity (epoch ms), shared by every admin tab. Removed on sign-out. */
const KEY = 'es.admin_active';
const ACTIVITY = ['pointerdown', 'pointermove', 'keydown', 'scroll'] as const;
const stayActive = () => localStorage.setItem(KEY, String(Date.now()));

/** `signedInAt`: when Access issued this session (ms); 0 under `astro dev`, which has no Access. */
export default function SignOut({ signedInAt }: { signedInAt: number }) {
  const [warning, setWarning] = useState(false);

  const signOut = () => {
    localStorage.removeItem(KEY);
    location.assign(
      signedInAt
        ? `/cdn-cgi/access/logout?returnTo=${encodeURIComponent(`${location.origin}/`)}`
        : '/',
    );
  };

  useEffect(() => {
    if (!signedInAt) return;
    // Activity from before this sign-in doesn't count against it.
    if (Number(localStorage.getItem(KEY)) < signedInAt) stayActive();

    // Compares clock times, so a sleeping laptop or throttled tab still signs out on wake.
    // A missing key means another tab signed out.
    const idleMs = () => Date.now() - Number(localStorage.getItem(KEY));
    const check = () => {
      const idle = idleMs();
      if (idle >= ADMIN_IDLE_MS) signOut();
      else setWarning(idle >= ADMIN_IDLE_MS - ADMIN_IDLE_WARN_MS);
    };
    const onActivity = () => {
      const idle = idleMs();
      // Once the warning is due, only an explicit "Stay signed in" counts.
      if (idle >= ADMIN_IDLE_MS - ADMIN_IDLE_WARN_MS) check();
      else if (idle > 1000) stayActive();
    };
    check();
    const timer = setInterval(check, 1000);
    addEventListener('storage', check);
    document.addEventListener('visibilitychange', check);
    for (const type of ACTIVITY)
      addEventListener(type, onActivity, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      removeEventListener('storage', check);
      document.removeEventListener('visibilitychange', check);
      for (const type of ACTIVITY) removeEventListener(type, onActivity, { capture: true });
    };
  }, [signedInAt]);

  const stay = () => {
    stayActive();
    setWarning(false);
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-icon admin-signout"
        aria-label="Sign out"
        title="Sign out"
        onClick={signOut}
      >
        <LogOut size={20} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <Sheet open={warning} onClose={stay} label="Still there?" className="confirm-sheet">
        <div className="stack" style={{ ['--stack' as string]: 'var(--s-5)' }}>
          <h2 className="h3">Still there?</h2>
          <p className="muted">
            You’ll be signed out in under a minute because there’s been no activity. Anything you
            haven’t saved will be lost.
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn btn-secondary" onClick={signOut}>
              Sign out
            </button>
            <button type="button" className="btn btn-primary" onClick={stay}>
              Stay signed in
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
