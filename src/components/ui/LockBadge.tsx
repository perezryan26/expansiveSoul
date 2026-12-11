import { Lock } from 'lucide-react';

export default function LockBadge({ label = 'Members' }: { label?: string }) {
  return (
    <span className="badge">
      <Lock size={13} strokeWidth={1.75} aria-hidden="true" />
      {label}
    </span>
  );
}
