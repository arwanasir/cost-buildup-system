import { BadRequestException, ConflictException } from '@nestjs/common';
import { RolesService } from './roles.service';

describe('RolesService', () => {
  function createMockDb() {
    const db: any = {
      select: jest.fn(),
      insert: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      transaction: jest.fn(async (fn: any) => fn(db)),
    };
    return db;
  }

  it('rejects creating a role when the generated or explicit code already exists', async () => {
    const db = createMockDb();
    db.select.mockReturnValueOnce({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([{ code: 'import_coordinator' }]),
      }),
    });

    const service = new RolesService(db);

    await expect(
      service.createRole({
        name: 'Import Coordinator',
        permissions: ['shipment:read'],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects unknown permission codes when creating a role', async () => {
    const db = createMockDb();
    db.select
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([]),
        }),
      })
      .mockReturnValueOnce({
        from: jest
          .fn()
          .mockResolvedValue([{ code: 'shipment:read' }, { code: 'po:read' }]),
      });

    const service = new RolesService(db);

    await expect(
      service.createRole({
        name: 'Import Coordinator',
        permissions: ['non_existent:perm'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents removing admin:all from system_admin', async () => {
    const db = createMockDb();
    db.select
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              code: 'system_admin',
              name: 'System Admin',
              isSystem: true,
            },
          ]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ permissionCode: 'admin:all' }]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ count: 1 }]),
        }),
      })
      .mockReturnValueOnce({
        from: jest
          .fn()
          .mockResolvedValue([{ code: 'po:read' }, { code: 'admin:all' }]),
      });

    const service = new RolesService(db);

    await expect(
      service.updateRolePermissions('system_admin', ['po:read']),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks deleting built-in system roles or roles assigned to users', async () => {
    const db = createMockDb();
    db.select
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              code: 'finance_manager',
              name: 'Finance Manager',
              isSystem: true,
            },
          ]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ count: 0 }]),
        }),
      });

    const service = new RolesService(db);
    await expect(service.deleteRole('finance_manager')).rejects.toThrow(
      BadRequestException,
    );

    const db2 = createMockDb();
    db2.select
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              code: 'custom_buyer',
              name: 'Custom Buyer',
              isSystem: false,
            },
          ]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ permissionCode: 'po:read' }]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ count: 2 }]),
        }),
      });

    const service2 = new RolesService(db2);
    await expect(service2.deleteRole('custom_buyer')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('deletes an unassigned custom role cleanly', async () => {
    const db = createMockDb();
    const deleteWhere = jest.fn().mockResolvedValue(undefined);
    db.delete.mockReturnValue({ where: deleteWhere });
    db.select
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([
            {
              code: 'custom_buyer',
              name: 'Custom Buyer',
              isSystem: false,
            },
          ]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ permissionCode: 'po:read' }]),
        }),
      })
      .mockReturnValueOnce({
        from: jest.fn().mockReturnValue({
          where: jest.fn().mockResolvedValue([{ count: 0 }]),
        }),
      });

    const service = new RolesService(db);
    await expect(service.deleteRole('custom_buyer')).resolves.toEqual({
      deleted: true,
      code: 'custom_buyer',
    });
    expect(deleteWhere).toHaveBeenCalled();
  });
});
