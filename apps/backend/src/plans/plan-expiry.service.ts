import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { isMultiTenant } from '@/tenancy/tenant-context';
import { PlanLimitsService } from './plan-limits.service';

/** Hourly: suspends workspaces whose subscription ran out (after the grace period). */
@Injectable()
export class PlanExpiryService {
  private readonly logger = new Logger(PlanExpiryService.name);

  constructor(private readonly plans: PlanLimitsService) {}

  @Cron('0 * * * *')
  async run() {
    if (!isMultiTenant()) return;
    const n = await this.plans.suspendExpired();
    if (n > 0) this.logger.warn(`Suspended ${n} expired workspace(s).`);
  }
}
