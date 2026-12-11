import { expect, it } from 'vitest';
import { shareImage, srcSet } from './images';

it('derives sibling sizes and the share card from an uploaded 960w URL; placeholders get none', () => {
  const url = 'https://media.example.com/images/0123456789abcdef-960.webp';
  expect(srcSet(url)).toBe(
    'https://media.example.com/images/0123456789abcdef-480.webp 480w, https://media.example.com/images/0123456789abcdef-960.webp 960w, https://media.example.com/images/0123456789abcdef-1600.webp 1600w',
  );
  expect(shareImage(url)).toBe('https://media.example.com/images/0123456789abcdef-og.jpg');
  expect(srcSet('/products/amethyst-1.svg')).toBeUndefined();
  expect(shareImage('/products/amethyst-1.svg')).toBeUndefined();
});
