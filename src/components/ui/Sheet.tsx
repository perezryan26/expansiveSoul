import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  className?: string;
}

/**
 * Bottom sheet on mobile, centered on desktop (SPEC §5.5). Native <dialog>:
 * the browser traps focus, closes on Esc and restores focus on close.
 */
export default function Sheet({ open, onClose, label, children, className = '' }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`}
      aria-label={label}
      onClose={onClose}
      // Click on the backdrop (the dialog element itself) closes.
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <button
        type="button"
        className="btn btn-icon sheet-close"
        aria-label="Close"
        onClick={onClose}
      >
        <X size={22} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {children}
    </dialog>
  );
}
