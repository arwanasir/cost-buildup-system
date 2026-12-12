import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { eq, sql } from 'drizzle-orm';
import {
  IsDateString,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema/schema';
import { PlatformAuthService } from './platform-auth.service';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import { EmailChannel } from '@/notifications/channels/email.channel';

class PlatformLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

class UpdatePlanDto {
  @IsOptional()
  @IsString()
  name?: string;

  /** null = unlimited */
  @IsOptional()
  @IsInt()
  @Min(0)
  shipmentsPerYear?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  storageMb?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  auditRetentionDays?: number | null;

  @IsOptional()
  @IsObject()
  features?: Record<string, any>;
}

class UpdateSubscriptionDto {
  @IsOptional()
  @IsString()
  planCode?: string;

  @IsOptional()
  @IsDateString()
  paidUntil?: string;

  @IsOptional()
  @IsObject()
  overrides?: Record<string, any>;
}

class TestEmailDto {
  @IsEmail()
  to!: string;
}

class RenewDto {
  @IsInt()
  @Min(1)
  @Max(60)
  months!: number;
}

class ShipmentPackDto {
  @IsInt()
  @Min(1)
  @Max(10000)
  shipments!: number;
}

@ApiTags('Platform')
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly auth: PlatformAuthService,
    private readonly plans: PlanLimitsService,
    private readonly email: EmailChannel,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {}

  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  login(@Body() dto: PlatformLoginDto) {
    return this.auth.login(dto.email, dto.password);
  }

  @Get('tenants')
  @UseGuards(AuthGuard('platform-jwt'))
  async listTenants() {
    // Only the tenants table is read (it holds no customer business data).
    return this.db
      .select({
        id: schema.tenants.id,
        name: schema.tenants.name,
        slug: schema.tenants.slug,
        status: schema.tenants.status,
        createdAt: schema.tenants.createdAt,
      })
      .from(schema.tenants)
      .orderBy(sql`${schema.tenants.createdAt} desc`);
  }

  @Get('tenants/:id')
  @UseGuards(AuthGuard('platform-jwt'))
  async getTenant(@Param('id', ParseUUIDPipe) id: string) {
    const [t] = await this.db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, id));
    if (!t) throw new NotFoundException('Tenant not found');
    return t;
  }

  @Post('tenants/:id/suspend')
  @UseGuards(AuthGuard('platform-jwt'))
  @HttpCode(HttpStatus.OK)
  suspend(@Param('id', ParseUUIDPipe) id: string) {
    return this.setStatus(id, 'suspended');
  }

  @Post('tenants/:id/reactivate')
  @UseGuards(AuthGuard('platform-jwt'))
  @HttpCode(HttpStatus.OK)
  reactivate(@Param('id', ParseUUIDPipe) id: string) {
    return this.setStatus(id, 'active');
  }

  /** Checks the mail server login and sends one test message. */
  @Post('email/test')
  @UseGuards(AuthGuard('platform-jwt'))
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async testEmail(@Body() dto: TestEmailDto) {
    const connection = await this.email.verifyConnection();
    if (!connection.ok) return { sent: false, connection };
    const sent = await this.email.sendTo(
      dto.to,
      'Test email from your Cost Buildup system',
      'If you can read this, email delivery is working.',
    );
    return { sent, connection };
  }

  @Get('plans')
  @UseGuards(AuthGuard('platform-jwt'))
  listPlans() {
    return this.db.select().from(schema.plans).orderBy(schema.plans.sortOrder);
  }

  @Put('plans/:code')
  @UseGuards(AuthGuard('platform-jwt'))
  async updatePlan(@Param('code') code: string, @Body() dto: UpdatePlanDto) {
    const set: Record<string, any> = { updatedAt: new Date().toISOString() };
    for (const k of [
      'name',
      'shipmentsPerYear',
      'storageMb',
      'auditRetentionDays',
      'features',
    ] as const) {
      if (dto[k] !== undefined) set[k] = dto[k];
    }
    const [p] = await this.db
      .update(schema.plans)
      .set(set)
      .where(eq(schema.plans.code, code))
      .returning();
    if (!p) throw new NotFoundException('Plan not found');
    return p;
  }

  @Get('tenants/:id/subscription')
  @UseGuards(AuthGuard('platform-jwt'))
  subscription(@Param('id', ParseUUIDPipe) id: string) {
    return this.plans.summary(id);
  }

  @Put('tenants/:id/subscription')
  @UseGuards(AuthGuard('platform-jwt'))
  async updateSubscription(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSubscriptionDto,
  ) {
    const set: Record<string, any> = { updatedAt: new Date().toISOString() };
    if (dto.planCode !== undefined) set.planCode = dto.planCode;
    if (dto.paidUntil !== undefined) set.paidUntil = dto.paidUntil;
    if (dto.overrides !== undefined) set.overrides = dto.overrides;
    const [s] = await this.db
      .update(schema.subscriptions)
      .set(set)
      .where(eq(schema.subscriptions.tenantId, id))
      .returning();
    if (!s) throw new NotFoundException('Subscription not found');
    return this.plans.summary(id);
  }

  @Post('tenants/:id/renew')
  @UseGuards(AuthGuard('platform-jwt'))
  @HttpCode(HttpStatus.OK)
  async renew(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RenewDto) {
    await this.plans.renew(id, dto.months);
    return this.plans.summary(id);
  }

  @Post('tenants/:id/shipment-pack')
  @UseGuards(AuthGuard('platform-jwt'))
  @HttpCode(HttpStatus.OK)
  async shipmentPack(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ShipmentPackDto,
  ) {
    await this.plans.addShipmentPack(id, dto.shipments);
    return this.plans.summary(id);
  }

  private async setStatus(id: string, status: 'active' | 'suspended') {
    const [t] = await this.db
      .update(schema.tenants)
      .set({ status, updatedAt: new Date().toISOString() })
      .where(eq(schema.tenants.id, id))
      .returning({
        id: schema.tenants.id,
        slug: schema.tenants.slug,
        status: schema.tenants.status,
      });
    if (!t) throw new NotFoundException('Tenant not found');
    return t;
  }
}
