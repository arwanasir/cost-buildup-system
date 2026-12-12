import {
  Controller,
  Get,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/auth/guards/jwt-auth.guard';
import { currentTenantId, isMultiTenant } from '@/tenancy/tenant-context';
import { PlanLimitsService } from './plan-limits.service';

/** The signed-in company's own plan and usage. */
@ApiTags('Subscription')
@ApiBearerAuth()
@Controller('subscription')
@UseGuards(JwtAuthGuard)
export class SubscriptionController {
  constructor(private readonly plans: PlanLimitsService) {}

  @Get()
  async mine() {
    if (!isMultiTenant()) return { multiTenant: false };
    const tenantId = currentTenantId();
    if (!tenantId) throw new UnauthorizedException();
    return { multiTenant: true, ...(await this.plans.summary(tenantId)) };
  }
}
