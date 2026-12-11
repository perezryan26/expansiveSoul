import { Button, Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

export interface ShippedProps {
  brand: string;
  items: string[];
  carrier: string;
  tracking: string;
  trackingUrl: string | null;
}

export const subject = (p: ShippedProps) => `Your order is on its way · ${p.brand}`;

/** Sent when the admin marks an order fulfilled (SPEC §11). */
export default function Shipped(p: ShippedProps) {
  return (
    <Layout brand={p.brand} preview={`Shipped with ${p.carrier}. Tracking: ${p.tracking}`}>
      <Text style={s.h1}>Your order is on its way.</Text>
      <Text style={s.p}>TODO: copy. We packed it by hand. It should reach you in a few days.</Text>
      {p.items.map((i) => (
        <Text key={i} style={{ ...s.p, margin: '0 0 4px' }}>
          {i}
        </Text>
      ))}
      <Text style={{ ...s.p, marginTop: '20px' }}>
        {p.carrier} tracking: <strong>{p.tracking}</strong>
      </Text>
      {p.trackingUrl && (
        <Button href={p.trackingUrl} style={s.button}>
          Track your package
        </Button>
      )}
      <Text style={s.muted}>Questions? Just reply to this email.</Text>
    </Layout>
  );
}

Shipped.PreviewProps = {
  brand: 'Expansive Soul',
  items: ['1 × Amethyst cluster', '2 × Rose quartz palm stone'],
  carrier: 'USPS',
  tracking: '9400 1000 0000 0000 0000 00',
  trackingUrl: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400100000000000000000',
} satisfies ShippedProps;
