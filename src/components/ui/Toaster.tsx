import { useSyncExternalStore } from 'react';
import { $toasts, dismissToast } from './toast';

/** Mount once per page as an island. Announces politely. */
export default function Toaster() {
  const toasts = useSyncExternalStore($toasts.listen, $toasts.get, $toasts.get);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map(({ id, message, action }) => (
        <div key={id} className="toast glass">
          <span>{message}</span>
          {action && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                action.onClick();
                dismissToast(id);
              }}
            >
              {action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
