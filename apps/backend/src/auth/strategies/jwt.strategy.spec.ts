jest.mock('@nestjs/passport', () => ({
  PassportStrategy: () => class {},
}));
jest.mock('passport-jwt', () => ({
  ExtractJwt: { fromAuthHeaderAsBearerToken: () => () => null },
  Strategy: class {},
}));
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';

function makeStrategy(account: unknown) {
  const db = {
    select: () => ({
      from: () => ({ where: () => Promise.resolve(account ? [account] : []) }),
    }),
  };
  const config = { getOrThrow: () => 'secret-for-tests' };
  return new JwtStrategy(config as never, db as never);
}
const payload = { sub: 'u1', email: 'a@b.c', role: 'auditor' };

describe('JwtStrategy.validate', () => {
  it('lets a normal user through', async () => {
    const s = makeStrategy({ mustChangePassword: false, isActive: true });
    await expect(
      s.validate({ originalUrl: '/api/v1/purchase-orders' }, payload),
    ).resolves.toMatchObject({ userId: 'u1' });
  });

  it('blocks everything but password change while a temporary password is pending', async () => {
    const s = makeStrategy({ mustChangePassword: true, isActive: true });
    await expect(
      s.validate({ originalUrl: '/api/v1/purchase-orders' }, payload),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      s.validate({ originalUrl: '/api/v1/auth/change-password' }, payload),
    ).resolves.toBeDefined();
    await expect(
      s.validate({ originalUrl: '/api/v1/auth/me?x=1' }, payload),
    ).resolves.toBeDefined();
  });

  it('rejects deactivated or missing accounts', async () => {
    await expect(
      makeStrategy({ mustChangePassword: false, isActive: false }).validate(
        { originalUrl: '/api/v1/items' },
        payload,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      makeStrategy(null).validate({ originalUrl: '/api/v1/items' }, payload),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
