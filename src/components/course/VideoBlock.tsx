/** @jsxImportSource preact */
import { useEffect, useRef, useState } from 'preact/hooks';
import { saveProgress } from '../../lib/course';

interface Props {
  /** A video block id, or 'trailer'. */
  block: string;
  title: string;
  /** Set for the lesson's main video when the viewer is paid: remember the position. */
  lessonId?: string;
  resumeAt?: number;
}

const BUNNY = 'https://iframe.mediadelivery.net';

/**
 * Bunny embed (SPEC §8.4). Hydrates near the viewport, then asks the server for a
 * signed, short-lived URL (paid blocks are entitlement-checked there). While the
 * video is on screen the background holds still (SPEC §8.3).
 */
export default function VideoBlock({ block, title, lessonId, resumeAt = 0 }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    fetch(`/api/course/video?block=${encodeURIComponent(block)}`, { credentials: 'same-origin' })
      .then((r) => r.json() as Promise<{ ok: boolean; url?: string }>)
      .then((d) => (d.ok && d.url ? setSrc(d.url) : setFailed(true)))
      .catch(() => setFailed(true));
  }, [block]);

  // Pause the breathing background while the video is in view.
  useEffect(() => {
    const el = box.current;
    const body = document.body;
    if (!el) return;
    const before = body.dataset.breath;
    const io = new IntersectionObserver(
      ([e]) => {
        body.dataset.breath = e?.isIntersecting ? 'static' : before;
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      body.dataset.breath = before;
    };
  }, []);

  // ponytail: minimal player.js protocol (Bunny speaks it) for resume + position;
  // swap for the player.js library if we need more than timeupdate/seek.
  useEffect(() => {
    if (!lessonId || !src) return;
    let lastSaved = resumeAt;
    const send = (method: string, value?: unknown) =>
      frame.current?.contentWindow?.postMessage(
        JSON.stringify({ context: 'player.js', version: '0.0.11', method, value }),
        BUNNY,
      );
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== BUNNY || e.source !== frame.current?.contentWindow) return;
      let m: { event?: string; value?: { seconds?: number } };
      try {
        m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (m.event === 'ready') {
        send('addEventListener', 'timeupdate');
        if (resumeAt > 5) send('setCurrentTime', resumeAt);
      }
      const s = Math.floor(m.value?.seconds ?? -1);
      if (m.event === 'timeupdate' && s >= 0 && Math.abs(s - lastSaved) >= 10) {
        lastSaved = s;
        saveProgress(lessonId, { videoPositionS: s });
      }
    };
    addEventListener('message', onMessage);
    return () => removeEventListener('message', onMessage);
  }, [src, lessonId, resumeAt]);

  return (
    <div class="video" ref={box}>
      {src ? (
        <iframe
          ref={frame}
          src={src}
          title={title}
          loading="lazy"
          allow="accelerometer; gyroscope; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <p class="video-placeholder caption">
          {failed ? 'This video isn’t available right now.' : 'Loading video…'}
        </p>
      )}
    </div>
  );
}
