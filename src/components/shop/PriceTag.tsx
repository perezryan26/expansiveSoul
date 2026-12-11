/** @jsxImportSource preact */
import { formatMoney } from '../../lib/money';
import { memberPrice } from '../../lib/pricing';

/** Struck-through price + "Member price" for paid members (SPEC §5.5). */
export default function PriceTag({ cents, member }: { cents: number; member: boolean }) {
  if (!member) return <span class="price">{formatMoney(cents)}</span>;
  return (
    <span class="price">
      <s>
        <span class="visually-hidden">Regular price </span>
        {formatMoney(cents)}
      </s>
      <span>{formatMoney(memberPrice(cents))}</span>
      <span class="caption">Member price</span>
    </span>
  );
}
