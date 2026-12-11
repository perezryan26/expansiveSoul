/** @jsxImportSource preact */
import { srcSet } from '../../lib/images';
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { useRef } from 'preact/hooks';

/** Scroll-snap carousel: swipe on touch, arrows for pointer and keyboard. */
export default function Gallery({
  images,
  name,
  eager = false,
}: {
  images: string[];
  name: string;
  eager?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const step = (dir: number) => {
    const el = track.current;
    if (!el) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
  };
  return (
    <div class="gallery">
      <div
        class="gallery-track"
        ref={track}
        tabindex={0}
        role="region"
        aria-label={`${name}: photos`}
      >
        {images.map((src, i) => (
          <img
            key={src}
            src={src}
            srcset={srcSet(src)}
            sizes="(min-width: 960px) 50vw, 100vw"
            alt={`${name}, photo ${i + 1} of ${images.length}`}
            width={800}
            height={800}
            loading={eager && i === 0 ? 'eager' : 'lazy'}
            decoding="async"
          />
        ))}
      </div>
      {images.length > 1 && (
        <div class="gallery-nav">
          <button
            type="button"
            class="btn btn-icon glass"
            aria-label="Previous photo"
            onClick={() => step(-1)}
          >
            <ChevronLeft size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            class="btn btn-icon glass"
            aria-label="Next photo"
            onClick={() => step(1)}
          >
            <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
