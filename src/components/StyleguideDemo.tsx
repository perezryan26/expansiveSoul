import { useState } from 'react';
import ProgressRing from './ui/ProgressRing';
import SegmentedControl from './ui/SegmentedControl';
import Sheet from './ui/Sheet';
import Toaster from './ui/Toaster';
import { toast } from './ui/toast';

const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'status', label: 'Status' },
] as const;

export default function StyleguideDemo() {
  const [open, setOpen] = useState(false);
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('newest');
  const [progress, setProgress] = useState(0.35);

  return (
    <div className="stack" style={{ ['--stack' as string]: '24px' }}>
      <SegmentedControl label="Sort" options={SORTS} value={sort} onChange={setSort} />
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn btn-secondary" onClick={() => setOpen(true)}>
          Open sheet
        </button>
        <button
          className="btn btn-secondary"
          onClick={() => toast('Saved', { label: 'Undo', onClick: () => toast('Undone') })}
        >
          Show toast
        </button>
        <button
          className="btn btn-secondary"
          onClick={() => setProgress((p) => (p >= 1 ? 0 : p + 0.25))}
        >
          Advance ring
        </button>
        <ProgressRing value={progress} label="Course progress" />
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} label="Example sheet">
        <div className="stack">
          <h2 className="h3">A calm sheet</h2>
          <p className="muted">
            Bottom sheet on mobile, centered on desktop. Esc closes; focus returns to the button.
          </p>
          <div className="field">
            <label htmlFor="sg-email">Email</label>
            <input id="sg-email" className="input" type="email" placeholder="you@example.com" />
          </div>
          <button className="btn btn-primary" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>
      </Sheet>
      <Toaster />
    </div>
  );
}
