import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SuppliersController } from './suppliers.controller';
import { Permission } from '@/auth/permissions';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import { AUDITED_ENTITY_KEY } from '@/audit/audited.decorator';
import { CreateSupplierPaymentDto } from './dto/create-supplier-payment.dto';

describe('SuppliersController (supplier payments RBAC, audit & DTO validation)', () => {
  const reflector = new Reflector();

  function buildGuardContext(
    handlerName: keyof SuppliersController,
    role: string,
    rolePermissions: Permission[],
  ) {
    const handler = SuppliersController.prototype[handlerName];
    const db = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest
        .fn()
        .mockResolvedValue(
          rolePermissions.map((permission) => ({ permission })),
        ),
    };
    const guard = new PermissionGuard(reflector, db as any);
    const context = {
      getHandler: () => handler,
      getClass: () => SuppliersController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { role } }),
      }),
    } as any;

    return { guard, context };
  }

  it('allows finance_officer and finance_manager with supplier_payments:write to record payments', async () => {
    for (const role of ['finance_officer', 'finance_manager']) {
      const { guard, context } = buildGuardContext('recordPayment', role, [
        Permission.SUPPLIER_PAYMENT_READ,
        Permission.SUPPLIER_PAYMENT_WRITE,
      ]);
      await expect(guard.canActivate(context)).resolves.toBe(true);
    }
  });

  it('rejects unauthorized roles from recording supplier payments', async () => {
    const unauthorizedCases: Array<{
      role: string;
      permissions: Permission[];
    }> = [
      {
        role: 'procurement_officer',
        permissions: [Permission.SUPPLIER_READ, Permission.SUPPLIER_WRITE],
      },
      {
        role: 'auditor',
        permissions: [Permission.SUPPLIER_READ, Permission.SUPPLIER_PAYMENT_READ],
      },
      {
        role: 'warehouse_manager',
        permissions: [Permission.GRN_READ, Permission.GRN_WRITE],
      },
    ];

    for (const testCase of unauthorizedCases) {
      const { guard, context } = buildGuardContext(
        'recordPayment',
        testCase.role,
        testCase.permissions,
      );
      await expect(guard.canActivate(context)).rejects.toThrow(
        ForbiddenException,
      );
    }
  });

  it('rejects roles without supplier_payments:read from listing supplier payments', async () => {
    const { guard, context } = buildGuardContext(
      'findSupplierPayments',
      'procurement_officer',
      [Permission.SUPPLIER_READ, Permission.SUPPLIER_WRITE],
    );
    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows roles with supplier_payments:read to list supplier payments and read suppliers', async () => {
    const listPaymentsCtx = buildGuardContext(
      'findSupplierPayments',
      'auditor',
      [Permission.SUPPLIER_PAYMENT_READ],
    );
    await expect(
      listPaymentsCtx.guard.canActivate(listPaymentsCtx.context),
    ).resolves.toBe(true);

    const readSupplierCtx = buildGuardContext('findOne', 'finance_officer', [
      Permission.SUPPLIER_PAYMENT_READ,
      Permission.SUPPLIER_PAYMENT_WRITE,
    ]);
    await expect(
      readSupplierCtx.guard.canActivate(readSupplierCtx.context),
    ).resolves.toBe(true);
  });

  it('marks recordPayment with @Audited("supplierPayments") for audit logging', () => {
    const entity = reflector.get<string>(
      AUDITED_ENTITY_KEY,
      SuppliersController.prototype.recordPayment,
    );
    expect(entity).toBe('supplierPayments');
  });

  it('rejects zero and negative amounts via ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    });

    for (const invalidAmount of [0, -25]) {
      await expect(
        pipe.transform(
          {
            supplierBankAccountId: '33333333-3333-4333-8333-333333333333',
            invoiceReference: 'INV-100',
            paymentDate: '2026-12-01',
            amount: invalidAmount,
            currency: 'USD',
            bankPaymentReference: 'FT-100',
          },
          { type: 'body', metatype: CreateSupplierPaymentDto },
        ),
      ).rejects.toThrow();
    }
  });
});
