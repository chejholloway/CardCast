import { BlockList, isIP } from 'node:net';

/** IPv4 ranges that are not ordinary public internet addresses (IANA registry). */
const RESERVED_IPV4: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, including cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // retired 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
];

/**
 * Public IPv6 all sits inside 2000::/3, so everything outside it is refused:
 * loopback, private, link-local, and IPv4 addresses written as IPv6. These are
 * the special ranges inside it.
 */
const RESERVED_IPV6: Array<[string, number]> = [
  ['2001::', 23], // protocol assignments, including Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4, which can wrap a private IPv4 address
  ['3fff::', 20], // documentation
];

const reservedV4 = new BlockList();
for (const [net, prefix] of RESERVED_IPV4) {
  reservedV4.addSubnet(net, prefix, 'ipv4');
}

const reservedV6 = new BlockList();
for (const [net, prefix] of RESERVED_IPV6) {
  reservedV6.addSubnet(net, prefix, 'ipv6');
}

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

/** True only for an IP address on the public internet. */
export const isPublicAddress = (address: string): boolean => {
  switch (isIP(address)) {
    case 4:
      return !reservedV4.check(address, 'ipv4');
    case 6:
      return (
        globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6')
      );
    default:
      return false;
  }
};

/** Web ports only, so the server can't be used to reach mail or other services. */
export const isAllowedPort = (port: string): boolean =>
  port === '' || port === '80' || port === '443';
