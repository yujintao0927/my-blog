// Node-only configuration. Never import this module from a Client Component.
import 'server-only';

function origin(value: string | undefined): string | undefined {
  if (!value || value !== value.trim()) return;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) return;
    return url.origin;
  } catch { return; }
}
export function apiOrigin(): string | undefined { return origin(process.env.API_ORIGIN); }
export function siteOrigin(): string | undefined { return origin(process.env.SITE_ORIGIN); }
export function trustedClientIpHeader(): string | undefined {
  return process.env.TRUSTED_CLIENT_IP_HEADER === 'x-real-ip' ? 'x-real-ip' : undefined;
}
