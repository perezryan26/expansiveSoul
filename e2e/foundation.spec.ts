import AxeBuilder from '@axe-core/playwright';
import { settled } from './db';
import { expect, test } from '@playwright/test';

const html = (page: import('@playwright/test').Page) => page.locator('html');

test.describe('theme', () => {
  test('follows the system before any choice', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  });

  test('a stored choice beats the system, and is applied before first paint', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'light'));
    await page.emulateMedia({ colorScheme: 'dark' });
    // Record the theme the very first time <body> exists, i.e. before paint.
    await page.addInitScript(() => {
      new MutationObserver((_, obs) => {
        if (document.body) {
          (window as unknown as { firstTheme: string }).firstTheme =
            document.documentElement.dataset.theme ?? '';
          obs.disconnect();
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto('/');
    expect(
      await page.evaluate(() => (window as unknown as { firstTheme: string }).firstTheme),
    ).toBe('light');
  });

  test('toggle flips, updates aria-pressed, and persists', async ({ page, isMobile }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
    const toggle = page.locator('.theme-toggle:visible');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('breathing background', () => {
  // Without a GPU (CI runners: SwiftShader) the background keeps its CSS gradient on purpose.
  // Locally on macOS playwright.config.ts gives Chrome the real GPU, so the live path is covered.
  const gpu = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl');
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      return !!gl && !/swiftshader|llvmpipe|softpipe|software/i.test(renderer);
    });

  test('breathes by default (CSS gradient without a GPU)', async ({ page }) => {
    await page.goto('/');
    if (await gpu(page))
      await expect(page.locator('#breath-canvas')).toHaveAttribute('data-ready', 'live');
    else {
      await page.waitForTimeout(800);
      await expect(page.locator('#breath-canvas')).not.toHaveAttribute('data-ready');
    }
  });

  test('renders one static frame under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    test.skip(!(await gpu(page)), 'no GPU: WebGL is refused, nothing to render');
    await expect(page.locator('#breath-canvas')).toHaveAttribute('data-ready', 'static');
  });

  test('theme switches hand the shader valid colours (minified CSS)', async ({
    page,
    isMobile,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { badUniform: boolean };
      w.badUniform = false;
      const p = WebGLRenderingContext.prototype;
      for (const k of ['uniform3fv', 'uniform1fv'] as const) {
        const orig = p[k] as (...a: unknown[]) => void;
        (p as unknown as Record<string, unknown>)[k] = function (
          this: WebGLRenderingContext,
          loc: unknown,
          v: ArrayLike<number>,
        ) {
          if (Array.from(v).some(Number.isNaN)) w.badUniform = true;
          return orig.call(this, loc, v);
        };
      }
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    test.skip(!(await gpu(page)), 'no GPU: no shader');
    await expect(page.locator('#breath-canvas')).toHaveAttribute('data-ready', 'live');
    if (isMobile) await page.getByRole('button', { name: 'Open menu' }).click();
    const toggle = page.locator('.theme-toggle:visible');
    await toggle.click(); // → light (its palette has a minified #fff)
    await toggle.click(); // → dark
    await page.waitForTimeout(1500);
    expect(
      await page.evaluate(() => (window as unknown as { badUniform: boolean }).badUniform),
    ).toBe(false);
  });

  test('keeps the CSS gradient on low-end devices', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 }),
    );
    await page.goto('/');
    await page.waitForTimeout(800);
    await expect(page.locator('#breath-canvas')).not.toHaveAttribute('data-ready');
  });
});

test('mobile menu opens, closes on Esc, and restores focus', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'mobile only');
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Open menu' });
  await open.click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden();
  await expect(open).toBeFocused();
});

test('unknown routes get the calm 404 with a way home', async ({ page }) => {
  const res = await page.goto('/does-not-exist');
  expect(res?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Back to home' }).click();
  await expect(page).toHaveURL('/');
});

test('styleguide is not served in built environments', async ({ page }) => {
  expect((await page.goto('/styleguide'))?.status()).toBe(404);
});

for (const theme of ['light', 'dark'] as const) {
  for (const path of [
    '/',
    '/does-not-exist',
    '/legal/health',
    '/legal/privacy',
    '/legal/terms',
    '/legal/shipping-returns',
    '/shop/success?session_id=cs_test_unknown',
    '/unsubscribe?token=nope',
    '/signin',
    '/signin?error=x',
    '/signup',
    '/forgot-password',
    '/reset-password#token',
  ]) {
    test(`axe: ${path} in ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(path);
      await settled(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
    });
  }
}
