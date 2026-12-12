import { Module } from '@nestjs/common';
import { NotificationsModule } from '@/notifications/notifications.module';
import { ProvisioningController } from './provisioning.controller';
import { ProvisioningKeyGuard } from './provisioning-key.guard';
import { ProvisioningService } from './provisioning.service';

@Module({
  imports: [NotificationsModule],
  providers: [ProvisioningService, ProvisioningKeyGuard],
  controllers: [ProvisioningController],
})
export class ProvisioningModule {}
