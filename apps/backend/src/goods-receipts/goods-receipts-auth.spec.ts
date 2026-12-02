import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthGuard } from '@nestjs/passport';
import { DRIZZLE } from '@/db/db.token';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import {
  ClaimsController,
  GoodsReceiptsController,
} from './goods-receipts.controller';
import { GoodsReceiptsService } from './goods-receipts.service';
const request = require('supertest');

describe('GoodsReceiptsController & ClaimsController permissions', () => {
  let app: INestApplication;
  let role: string;
  const permissionsByRole: Record<string, string[]> = {
    auditor: ['grn:read'],
    warehouse_manager: ['grn:read', 'grn:write'],
    procurement_officer: ['po:read'],
  };

  beforeAll(async () => {
    const dbMock = {
      select: jest.fn(() => ({
        from: jest.fn(() => ({
          where: jest.fn(async () =>
            (permissionsByRole[role] || []).map((permission) => ({
              permission,
            })),
          ),
        })),
      })),
    };
    const serviceMock = {
      getGrns: jest.fn().mockResolvedValue([]),
      createGrn: jest.fn().mockResolvedValue({ id: 'grn-1' }),
      updateClaim: jest.fn().mockResolvedValue({ id: 'claim-1' }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [GoodsReceiptsController, ClaimsController],
      providers: [
        PermissionGuard,
        { provide: GoodsReceiptsService, useValue: serviceMock },
        { provide: DRIZZLE, useValue: dbMock },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use((req: any, _res: any, next: any) => {
      req.user = { userId: 'test-user', role };
      next();
    });
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('allows an auditor to read GRNs but blocks creating GRNs or updating claims', async () => {
    role = 'auditor';
    await request(app.getHttpServer()).get('/goods-receipts').expect(200);
    await request(app.getHttpServer())
      .post('/goods-receipts')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .patch('/claims/claim-1')
      .send({ status: 'closed' })
      .expect(403);
  });

  it('blocks procurement_officer without grn:read from viewing GRNs', async () => {
    role = 'procurement_officer';
    await request(app.getHttpServer()).get('/goods-receipts').expect(403);
  });

  it('allows warehouse_manager with grn:write to update claims', async () => {
    role = 'warehouse_manager';
    await request(app.getHttpServer())
      .patch('/claims/claim-1')
      .send({ status: 'closed' })
      .expect(200);
  });
});
