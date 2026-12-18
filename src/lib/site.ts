// Server-only site config from wrangler.toml vars (per environment).
import { env } from 'cloudflare:workers';

export const BRAND_NAME = env.BRAND_NAME;
export const DOMAIN = env.DOMAIN;
export const MAILING_ADDRESS = env.MAILING_ADDRESS;
export const REPLY_WINDOW_DAYS = Number(env.REPLY_WINDOW_DAYS);

const local = DOMAIN.startsWith('localhost');
export const SITE_URL = `${local ? 'http' : 'https'}://${DOMAIN}`;

/**
 * Product/event image URL: R2 keys live on media.DOMAIN; `/…` keys are local placeholders.
 * Locally there's no media domain, so /media/* serves the local R2 bucket.
 */
export const mediaUrl = (key: string) =>
  key.startsWith('/') ? key : local ? `/media/${key}` : `https://media.${DOMAIN}/${key}`;

/** Uploaded images come in three widths; the stored key is the 960w one. */
export const IMAGE_WIDTHS = [480, 960, 1600] as const;

/** JSON for `<script type="application/ld+json" set:html>`: `<` escaped so a `</script>` in data can't end the tag. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, '\\u003c');
