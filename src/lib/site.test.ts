import { expect, test } from 'vitest';
import { jsonLd } from './site';

test('jsonLd cannot close its script tag', () => {
  const out = jsonLd({ name: '</script><script>alert(1)</script>' });
  expect(out).not.toContain('<');
  expect(JSON.parse(out)).toEqual({ name: '</script><script>alert(1)</script>' });
});
