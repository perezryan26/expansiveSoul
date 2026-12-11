/** Uploaded images exist at 480/960/1600 widths next to the stored 960w URL. Placeholders have none. */
export function srcSet(url: string) {
  const base = /^(.*)-960\.webp$/.exec(url)?.[1];
  return base ? `${base}-480.webp 480w, ${url} 960w, ${base}-1600.webp 1600w` : undefined;
}
