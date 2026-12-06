import { BadRequestException } from '@nestjs/common';
import { ShipmentStatusService } from './shipment-status.service';

function makeService(shipmentStatus: string, released: boolean) {
  const updated = { id: 's1', status: 'cleared' };
  const tx = {
    query: {
      importShipments: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 's1', status: shipmentStatus }),
      },
      customsDeclarations: {
        findFirst: jest
          .fn()
          .mockResolvedValue(released ? { id: 'd1' } : undefined),
      },
    },
    update: jest.fn().mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockReturnValue({
          returning: jest.fn().mockResolvedValue([updated]),
        }),
      }),
    }),
  };
  const db = { transaction: (fn: any) => fn(tx) } as any;
  return new ShipmentStatusService(db);
}

describe('ShipmentStatusService - clearing', () => {
  it('rejects manual clearing without a released customs declaration', async () => {
    const service = makeService('at_customs', false);
    await expect(
      service.updateStatus('s1', { status: 'cleared' } as any, 'u1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows clearing once a declaration is released', async () => {
    const service = makeService('at_customs', true);
    await expect(
      service.updateStatus('s1', { status: 'cleared' } as any, 'u1'),
    ).resolves.toMatchObject({ status: 'cleared' });
  });
});
