import { ForbiddenException, BadRequestException } from '@nestjs/common';
import { BrandingService } from './branding.service';
import { tenantStorage } from '@/tenancy/tenant-context';

const TENANT = '11111111-1111-1111-1111-111111111111';

function setup(level: string, row: any = {}) {
  const set = jest.fn().mockReturnValue({ where: jest.fn() });
  const db: any = {
    select: () => ({
      from: () => ({
        where: () =>
          Promise.resolve([
            {
              name: 'Acme Ltd',
              displayName: null,
              logoKey: null,
              primaryColor: null,
              ...row,
            },
          ]),
      }),
    }),
    update: () => ({ set }),
  };
  const plans: any = {
    getEntitlements: jest
      .fn()
      .mockResolvedValue({ features: { branding: level } }),
    requireFeature: jest.fn(async () => {
      if (level === 'none') throw new ForbiddenException('no');
    }),
  };
  const storage: any = {
    upload: jest.fn(),
    delete: jest.fn(),
    getSignedUrl: jest.fn().mockResolvedValue('https://signed/logo'),
  };
  const config: any = { get: () => undefined };
  return { svc: new BrandingService(db, config, plans, storage), set, storage };
}

const inTenant = <T>(fn: () => Promise<T>) =>
  tenantStorage.run({ tenantId: TENANT, tx: {} }, fn);

describe('BrandingService', () => {
  const prev = process.env.MULTI_TENANT;
  beforeAll(() => (process.env.MULTI_TENANT = 'true'));
  afterAll(() => (process.env.MULTI_TENANT = prev));

  it('shows the company name on every plan, but no logo on starter', async () => {
    const { svc } = setup('none', {
      logoKey: 'branding/x.png',
      primaryColor: '#112233',
    });
    const b = await inTenant(() => svc.get());
    expect(b.name).toBe('Acme Ltd');
    expect(b.logoUrl).toBeNull();
    expect(b.primaryColor).toBeNull();
    expect(b.level).toBe('none');
  });

  it('shows the logo on business but not the colour', async () => {
    const { svc } = setup('logo', {
      logoKey: 'branding/x.png',
      primaryColor: '#112233',
    });
    const b = await inTenant(() => svc.get());
    expect(b.logoUrl).toBe('https://signed/logo');
    expect(b.primaryColor).toBeNull();
  });

  it('shows everything on enterprise', async () => {
    const { svc } = setup('full', {
      logoKey: 'branding/x.png',
      primaryColor: '#112233',
    });
    const b = await inTenant(() => svc.get());
    expect(b.primaryColor).toBe('#112233');
  });

  it('refuses a colour below the full level', async () => {
    const { svc } = setup('logo');
    await expect(
      inTenant(() => svc.update({ primaryColor: '#112233' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets any plan change the company name', async () => {
    const { svc, set } = setup('none');
    await inTenant(() => svc.update({ name: 'New Name' }));
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'New Name' }),
    );
  });

  it('refuses a logo on starter, and wrong file types or sizes', async () => {
    const starter = setup('none');
    await expect(
      inTenant(() =>
        starter.svc.setLogo({
          buffer: Buffer.from('x'),
          mimetype: 'image/png',
        }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const biz = setup('logo');
    await expect(
      inTenant(() =>
        biz.svc.setLogo({
          buffer: Buffer.from('x'),
          mimetype: 'image/svg+xml',
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      inTenant(() =>
        biz.svc.setLogo({
          buffer: Buffer.alloc(600 * 1024),
          mimetype: 'image/png',
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('stores an allowed logo under branding/', async () => {
    const { svc, storage } = setup('logo');
    await inTenant(() =>
      svc.setLogo({ buffer: Buffer.from('x'), mimetype: 'image/png' }),
    );
    expect(storage.upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.stringMatching(/^branding\/logo-.*\.png$/),
      'image/png',
    );
  });
});
