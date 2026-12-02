import type { IncomingHttpHeaders } from 'node:http';
import { isIP, isIPv4 } from 'node:net';

/**
 * One IPv6 customer is usually handed a whole /64, billions of addresses, so limits count the /64.
 * Otherwise a bot would simply take a fresh address for every request.
 */
export function limitKey(address: string): string {
  if (isIPv4(address)) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1] as string;
  if (isIP(address) !== 6) return address;
  const [head = '', tail] = (address.split('%')[0] as string).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups =
    tail === undefined ? left : [...left, ...new Array(8 - left.length - right.length).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => Number.parseInt(g || '0', 16).toString(16))
    .join(':')}::/64`;
}

/**
 * The visitor's address. A header is believed only when the deployment says which one to use, which is
 * safe only when nothing but that proxy can reach the server.
 */
export function clientAddress(
  request: { ip: string; headers: IncomingHttpHeaders },
  header: string | undefined,
): string {
  if (header) {
    const value = request.headers[header];
    if (typeof value === 'string' && isIP(value.trim())) return value.trim();
  }
  return request.ip;
}
