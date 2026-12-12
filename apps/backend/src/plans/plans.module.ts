import { Global, Module } from '@nestjs/common';
import { PlanExpiryService } from './plan-expiry.service';
import { PlanLimitsService } from './plan-limits.service';
import { SubscriptionController } from './subscription.controller';

@Global()
@Module({
  providers: [PlanLimitsService, PlanExpiryService],
  controllers: [SubscriptionController],
  exports: [PlanLimitsService],
})
export class PlansModule {}
