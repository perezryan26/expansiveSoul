import { formatMoney } from '../../lib/money';

interface Props {
  cents: number;
  /** Set when the viewer gets the member price. */
  memberCents?: number;
  currency?: string;
}

/** Struck-through price + "Member price" when discounted (SPEC §5.5). */
export default function Price({ cents, memberCents, currency = 'usd' }: Props) {
  if (memberCents === undefined || memberCents >= cents) {
    return <span className="price">{formatMoney(cents, currency)}</span>;
  }
  return (
    <span className="price">
      <s>
        <span className="visually-hidden">Regular price </span>
        {formatMoney(cents, currency)}
      </s>
      <span>{formatMoney(memberCents, currency)}</span>
      <span className="caption">Member price</span>
    </span>
  );
}
