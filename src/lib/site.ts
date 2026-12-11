// Server-only site config from wrangler.toml vars (per environment).
import { env } from 'cloudflare:workers';

export const BRAND_NAME = env.BRAND_NAME;
export const DOMAIN = env.DOMAIN;
export const MAILING_ADDRESS = env.MAILING_ADDRESS;
export const REPLY_WINDOW_DAYS = Number(env.REPLY_WINDOW_DAYS);

const local = DOMAIN.startsWith('localhost');
export const SITE_URL = `${local ? 'http' : 'https'}://${DOMAIN}`;

/** Product/event image URL: R2 keys live on media.DOMAIN; `/…` keys are local placeholders. */
export const mediaUrl = (key: string) =>
  key.startsWith('/') ? key : `https://media.${DOMAIN}/${key}`;
