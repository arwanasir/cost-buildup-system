import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { NotificationsModule } from '@/notifications/notifications.module';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformController } from './platform.controller';
import { PlatformJwtStrategy } from './platform-jwt.strategy';

/** Endpoints for the company's own staff: manage tenants, outside any tenant. */
@Module({
  imports: [PassportModule, JwtModule.register({}), NotificationsModule],
  providers: [PlatformAuthService, PlatformJwtStrategy],
  controllers: [PlatformController],
})
export class PlatformModule {}
