import type { ProductDetails } from '../../db/schema';

/** What islands get about a product: display data only, image URLs resolved. */
export interface ShopProduct {
  id: string;
  slug: string;
  name: string;
  shortDesc: string;
  description: string;
  priceCents: number;
  details: ProductDetails;
  images: string[];
  /** min(stock, cart limit); 0 = sold out. */
  maxQty: number;
}
