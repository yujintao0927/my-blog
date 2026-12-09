// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { siteOrigin, trustedClientIpHeader } from './server-config';
afterEach(() => vi.unstubAllEnvs());
it('rejects malformed site identity rather than discarding paths or credentials', () => {
  for (const value of ['https://example.test/path', 'https://user:secret@example.test', 'file:///tmp', '']) {
    vi.stubEnv('SITE_ORIGIN', value);
    expect(siteOrigin()).toBeUndefined();
  }
  vi.stubEnv('SITE_ORIGIN', 'https://example.test');
  expect(siteOrigin()).toBe('https://example.test');
});
it('only accepts the ingress header supported by the deployment trust contract', () => {
  vi.stubEnv('TRUSTED_CLIENT_IP_HEADER', 'cookie'); expect(trustedClientIpHeader()).toBeUndefined();
  vi.stubEnv('TRUSTED_CLIENT_IP_HEADER', 'x-real-ip'); expect(trustedClientIpHeader()).toBe('x-real-ip');
});
