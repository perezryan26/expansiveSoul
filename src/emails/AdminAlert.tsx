import { Button, Text } from '@react-email/components';
import Layout, { s } from './_components/Layout';

export interface AdminAlertProps {
  brand: string;
  title: string;
  rows: [label: string, value: string][];
  cta?: { label: string; url: string };
}

export const subject = (p: AdminAlertProps) => `${p.title} · ${p.brand}`;

/** New private-session request (Phase 2) or new order (Phase 4). */
export default function AdminAlert(p: AdminAlertProps) {
  return (
    <Layout brand={p.brand} preview={p.title}>
      <Text style={s.h1}>{p.title}</Text>
      {p.rows.map(([label, value]) => (
        <div key={label}>
          <Text style={s.muted}>{label}</Text>
          <Text style={label === 'Message' ? s.quote : s.p}>{value}</Text>
        </div>
      ))}
      {p.cta && (
        <Button href={p.cta.url} style={s.button}>
          {p.cta.label}
        </Button>
      )}
    </Layout>
  );
}

AdminAlert.PreviewProps = {
  brand: 'Expansive Soul',
  title: 'New private-session request',
  rows: [
    ['Name', 'Avery Example'],
    ['Email', 'avery@example.com'],
    ['Phone', '+1 512 555 0101'],
    ['Message', 'I’ve been curious about breathwork for stress.'],
  ],
  cta: { label: 'Open requests', url: 'https://DOMAIN/admin' },
} satisfies AdminAlertProps;
