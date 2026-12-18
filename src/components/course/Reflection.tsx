/** @jsxImportSource preact */
import { useState } from 'preact/hooks';
import { saveResponse } from '../../lib/course';

const STATUS = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Not saved yet. We’ll try again as you type.',
} as const;

/** Journal prompt; autosaves (debounced) to the user's account. */
export default function Reflection({
  blockId,
  prompt,
  initial,
}: {
  blockId: string;
  prompt: string;
  initial: string;
}) {
  const [status, setStatus] = useState<keyof typeof STATUS>(initial ? 'saved' : 'idle');
  const id = `r-${blockId}`;
  return (
    <div class="reflection stack" style="--stack: var(--s-3)">
      <label class="h3 serif" for={id}>
        {prompt}
      </label>
      <textarea
        id={id}
        class="input"
        rows={5}
        maxLength={5000}
        placeholder="Write as much or as little as you like. Only you can see this."
        defaultValue={initial}
        onInput={(e) => saveResponse(blockId, { text: e.currentTarget.value }, setStatus)}
      />
      <p class="caption" aria-live="polite">
        {STATUS[status]}
      </p>
    </div>
  );
}
