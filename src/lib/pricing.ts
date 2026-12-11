import { MEMBER_DISCOUNT_PCT } from '../config';

/** Display-only member price. Stripe's coupon computes the charged discount. */
export const memberPrice = (cents: number) =>
  Math.round((cents * (100 - MEMBER_DISCOUNT_PCT)) / 100);
