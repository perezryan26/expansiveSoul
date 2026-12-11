import { atom } from 'nanostores';

export interface Toast {
  id: number;
  message: string;
  action?: { label: string; onClick: () => void };
}

export const $toasts = atom<Toast[]>([]);
let seq = 0;

export function dismissToast(id: number) {
  $toasts.set($toasts.get().filter((t) => t.id !== id));
}

/** Show a toast. Optional action (e.g. Undo). Auto-dismisses. */
export function toast(message: string, action?: Toast['action'], ms = 5000) {
  const id = ++seq;
  $toasts.set([...$toasts.get(), { id, message, action }]);
  setTimeout(() => dismissToast(id), ms);
  return id;
}
