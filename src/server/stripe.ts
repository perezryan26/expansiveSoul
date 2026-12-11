import { env } from 'cloudflare:workers';
import Stripe from 'stripe';

let client: Stripe | undefined;
/** The workerd build of the SDK uses fetch and WebCrypto. */
export const stripe = () => (client ??= new Stripe(env.STRIPE_SECRET_KEY));
