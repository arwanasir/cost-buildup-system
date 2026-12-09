import { clientIpFrom } from './client-ip';

describe('clientIpFrom', () => {
  it('takes the first address of a proxy chain', () => {
    expect(clientIpFrom('203.0.113.5, 10.0.0.1, 10.0.0.2', '127.0.0.1')).toBe(
      '203.0.113.5',
    );
  });
  it('accepts a single address and an array header', () => {
    expect(clientIpFrom('203.0.113.5', 'x')).toBe('203.0.113.5');
    expect(clientIpFrom(['2001:db8::1, 10.0.0.1'], 'x')).toBe('2001:db8::1');
  });
  it('falls back when the header is missing or not an IP', () => {
    expect(clientIpFrom(undefined, '127.0.0.1')).toBe('127.0.0.1');
    expect(clientIpFrom('garbage', '127.0.0.1')).toBe('127.0.0.1');
    expect(clientIpFrom('', '127.0.0.1')).toBe('127.0.0.1');
  });
});
