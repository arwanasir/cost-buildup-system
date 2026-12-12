import { afterEach, describe, expect, it } from '@jest/globals';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ProvisioningKeyGuard } from './provisioning-key.guard';
import { normalizeSlug, slugProblem } from './workspace-slug';

const KEY = 'k'.repeat(32);
const ctx = (header?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        headers: header ? { 'x-provisioning-key': header } : {},
      }),
    }),
  }) as any;
const guard = (key?: string) =>
  new ProvisioningKeyGuard({ get: () => key } as any);

afterEach(() => {
  delete process.env.MULTI_TENANT;
});

describe('ProvisioningKeyGuard', () => {
  it('does not exist in a single-customer installation', () => {
    expect(() => guard(KEY).canActivate(ctx(KEY))).toThrow(NotFoundException);
  });

  it('is off when no key is configured', () => {
    process.env.MULTI_TENANT = 'true';
    expect(() => guard(undefined).canActivate(ctx('anything'))).toThrow(
      UnauthorizedException,
    );
  });

  it('rejects a missing or wrong key and accepts the right one', () => {
    process.env.MULTI_TENANT = 'true';
    expect(() => guard(KEY).canActivate(ctx())).toThrow(UnauthorizedException);
    expect(() => guard(KEY).canActivate(ctx('wrong'))).toThrow(
      UnauthorizedException,
    );
    expect(guard(KEY).canActivate(ctx(KEY))).toBe(true);
  });
});

describe('workspace addresses', () => {
  it('accepts normal addresses', () => {
    for (const s of ['acme', 'acme-trading', 'a1b', 'x'.repeat(30)]) {
      expect(slugProblem(normalizeSlug(s))).toBeNull();
    }
  });

  it('rejects bad ones', () => {
    for (const s of [
      'ab',
      'x'.repeat(31),
      '-acme',
      'acme-',
      'a b',
      'a_b',
      'a--b',
      'www',
      'API',
      'አማርኛ',
    ]) {
      expect(slugProblem(normalizeSlug(s))).not.toBeNull();
    }
  });
});
