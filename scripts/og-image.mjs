// Renders the static share images (SPEC §5.6) to public/og/*.png with Playwright.
// Usage: node scripts/og-image.mjs   (re-run when copy or palette changes)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const serif = readFileSync(
  'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
).toString('base64');

const pages = {
  landing: {
    eyebrow: 'Expansive Soul',
    title: 'Come back to your <em>breath</em>.',
    sub: 'Guided breathwork, events and an at-home course.',
  },
  shop: {
    eyebrow: 'Expansive Soul · Shop',
    title: 'Small things to <em>hold</em>.',
    sub: 'A few natural crystals, chosen by hand.',
  },
  course: {
    eyebrow: 'Expansive Soul · Course',
    title: 'Three lessons to <em>breathe</em> with.',
    sub: 'Short, gentle, guided. Start with a free intro.',
  },
};

const html = ({ eyebrow, title, sub }) => `<!doctype html><html><head><style>
  @font-face{font-family:'Instrument Serif';font-style:italic;src:url(data:font/woff2;base64,${serif}) format('woff2')}
  html,body{margin:0;width:1200px;height:630px}
  body{font-family:-apple-system,BlinkMacSystemFont,'Inter',system-ui,sans-serif;color:#EDEAF5;-webkit-font-smoothing:antialiased;
    background:
      radial-gradient(48% 62% at 18% 28%, rgb(110 90 168 / .55), transparent 70%),
      radial-gradient(42% 58% at 82% 22%, rgb(46 63 120 / .6), transparent 70%),
      radial-gradient(52% 64% at 70% 88%, rgb(42 94 102 / .45), transparent 70%),
      radial-gradient(30% 40% at 40% 70%, rgb(185 168 232 / .18), transparent 70%),
      #0B0A12;
    display:flex;flex-direction:column;justify-content:center;padding:0 96px;box-sizing:border-box}
  p{margin:0}
  .e{font-size:22px;font-weight:600;letter-spacing:-.01em;opacity:.9;margin-bottom:28px}
  .t{font-size:84px;font-weight:600;letter-spacing:-.035em;line-height:1.02;max-width:900px}
  .t em{font-family:'Instrument Serif',Georgia,serif;font-weight:400;letter-spacing:-.01em}
  .s{font-size:28px;color:#B3AEC6;margin-top:28px;letter-spacing:-.01em}
</style></head><body><p class="e">${eyebrow}</p><p class="t">${title}</p><p class="s">${sub}</p></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [name, copy] of Object.entries(pages)) {
  await page.setContent(html(copy));
  await page.screenshot({ path: `public/og/${name}.png` });
  console.log(`public/og/${name}.png`);
}
await browser.close();
