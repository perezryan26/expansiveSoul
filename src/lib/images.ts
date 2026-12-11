/** Uploaded images exist at 480/960/1600 widths next to the stored 960w URL. Placeholders have none. */
export function srcSet(url: string) {
  const base = /^(.*)-960\.webp$/.exec(url)?.[1];
  return base ? `${base}-480.webp 480w, ${url} 960w, ${base}-1600.webp 1600w` : undefined;
}

/** The 1200×630 share card made with an upload; placeholders have none. */
export const shareImage = (url: string) => /^(.*)-960\.webp$/.exec(url)?.[1]?.concat('-og.jpg');
