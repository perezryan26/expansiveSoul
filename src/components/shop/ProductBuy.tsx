/** @jsxImportSource preact */
import { useMe } from './hooks';
import ProductInfo from './ProductInfo';
import type { ShopProduct } from './types';

/** Product page column (SSR'd anonymous, member price after /api/me). */
export default function ProductBuy({ product }: { product: ShopProduct }) {
  const me = useMe();
  return <ProductInfo product={product} member={!!me?.isPaid} heading="h1" />;
}
