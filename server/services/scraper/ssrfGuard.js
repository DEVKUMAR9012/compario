import net from 'node:net';
import dns from 'node:dns/promises';

export class ScrapeError extends Error {
  constructor(message, code, statusCode = 422, meta = {}) {
    super(message);
    this.name = 'ScrapeError';
    this.code = code;
    this.statusCode = statusCode;
    Object.assign(this, meta);
  }
}

// ─── URL VALIDATION & SSRF PROTECTION ────────────────────────────────────────
function ipv4ToInt(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function isPrivateIpv4(ip) {
  const n = ipv4ToInt(ip);
  if (n === null) return false;

  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10
  if (first === 127) return true; // 127.0.0.0/8
  if (first === 169 && second === 254) return true; // 169.254.0.0/16
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  if (first >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateOrLoopbackIp(rawIp) {
  const ip = String(rawIp || '').replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  const ipType = net.isIP(ip);
  if (ipType === 4) return isPrivateIpv4(ip);
  if (ipType === 6) {
    if (ip === '::1' || ip === '::') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
    if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice(7);
      if (net.isIPv4(mapped)) return isPrivateIpv4(mapped);
      // Hex IPv4-mapped form e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateIpv4(v4);
        }
      }
    }
    return false;
  }
  return false;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateOrLoopbackIp(host);
  }
  return false;
}

export function validateProductUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new ScrapeError('Please provide a product URL.', 'INVALID_URL', 400);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new ScrapeError('Please enter a valid http or https URL.', 'INVALID_URL', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ScrapeError('Only http and https URLs are supported.', 'INVALID_URL', 400);
  }

  if (parsed.username || parsed.password) {
    throw new ScrapeError('URLs containing credentials are not allowed.', 'INVALID_URL', 400);
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new ScrapeError(
      'Local, loopback, and private network URLs are blocked.',
      'SSRF_BLOCKED',
      400
    );
  }

  return parsed;
}

export async function assertSafePublicAddress(hostname, dnsLookup = dns.lookup) {
  if (isBlockedHostname(hostname)) {
    throw new ScrapeError(
      'Local, loopback, and private network URLs are blocked.',
      'SSRF_BLOCKED',
      400
    );
  }
  if (net.isIP(hostname)) return;

  try {
    const records = await dnsLookup(hostname, { all: true });
    for (const record of records) {
      if (isPrivateOrLoopbackIp(record.address)) {
        throw new ScrapeError(
          'Resolved IP address belongs to a private or loopback range.',
          'SSRF_BLOCKED',
          400
        );
      }
    }
  } catch (err) {
    if (err instanceof ScrapeError) throw err;
    throw new ScrapeError('Could not resolve the store hostname.', 'FETCH_FAILED', 502);
  }
}
