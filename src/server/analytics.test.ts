import { describe, expect, it } from 'vitest';
import { deviceOf, isAdminTraffic, isBot } from './analytics';

const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPAD =
  'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

describe('analytics filters', () => {
  it.each([
    'Googlebot/2.1 (+http://www.google.com/bot.html)',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Chrome-Lighthouse',
    'curl/8.4.0',
    'python-requests/2.31',
    '',
  ])('drops bot UA %j', (ua) => expect(isBot(ua)).toBe(true));

  it.each([SAFARI_IPHONE, CHROME_MAC, IPAD])('keeps real browsers', (ua) =>
    expect(isBot(ua)).toBe(false),
  );

  it('classifies devices', () => {
    expect(deviceOf(SAFARI_IPHONE)).toBe('mobile');
    expect(deviceOf(CHROME_MAC)).toBe('desktop');
    expect(deviceOf(IPAD)).toBe('tablet');
    expect(deviceOf(ANDROID_TABLET)).toBe('tablet');
  });

  it('recognises admin traffic by the Access cookie', () => {
    const req = (cookie: string) => new Request('https://x/', { headers: { cookie } });
    expect(isAdminTraffic(req('a=1; CF_Authorization=eyJ'))).toBe(true);
    expect(isAdminTraffic(req('CF_Authorization=eyJ'))).toBe(true);
    expect(isAdminTraffic(req('NOT_CF_Authorization=1'))).toBe(false);
  });
});
