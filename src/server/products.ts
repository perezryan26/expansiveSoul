import { and, asc, eq } from 'drizzle-orm';
import type { ShopProduct } from '../components/shop/types';
import { CART_MAX_QTY } from '../config';
import type { Db } from '../db';
import { products } from '../db/schema';
import { mediaUrl } from '../lib/site';

type Product = typeof products.$inferSelect;

export const activeProducts = (db: Db) =>
  db
    .select()
    .from(products)
    .where(eq(products.status, 'active'))
    .orderBy(asc(products.sortOrder), asc(products.name));

export const activeProduct = (db: Db, slug: string) =>
  db
    .select()
    .from(products)
    .where(and(eq(products.slug, slug), eq(products.status, 'active')))
    .get();

/** Island props: no raw stock count, just how many fit in a bag. */
export const toShopProduct = (p: Product): ShopProduct => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  shortDesc: p.shortDesc,
  description: p.description,
  priceCents: p.priceCents,
  details: p.details,
  images: p.images.map(mediaUrl),
  maxQty: Math.max(0, Math.min(p.stock, CART_MAX_QTY)),
});
