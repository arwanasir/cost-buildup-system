import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import {
  Controller,
  Post,
  Body,
  UseGuards,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { DRIZZLE } from '@/db/db.token';
import { DEFAULT_TENANT_ID } from '@/tenancy/tenant-context';
import { withTenantScope } from '@/tenancy/tenant-db';
import { ApiKeyGuard } from '../auth/guards/api-key.guard';
import { InventoryPostingService } from '../erp-sync/inventory-posting.service';

@ApiTags('Integrations')
@ApiBearerAuth()
@Controller('integrations')
@UseGuards(ApiKeyGuard)
export class IntegrationsController {
  constructor(
    @Inject(DRIZZLE) private readonly db: any,
    private readonly inventoryPostingService: InventoryPostingService,
  ) {}

  @Post('inventory/landed-cost')
  async pullLandedCost(@Body() body: { grn_id: string }) {
    if (!body.grn_id) {
      throw new BadRequestException('grn_id is required');
    }
    // The single ERP key belongs to the operator's own (default) tenant.
    const result = await withTenantScope(this.db, DEFAULT_TENANT_ID, () =>
      this.inventoryPostingService.getPayloadForGrn(body.grn_id),
    );
    return { items: result.items };
  }
}
