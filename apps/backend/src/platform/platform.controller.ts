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
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { eq, sql } from 'drizzle-orm';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';
import { DRIZZLE, DrizzleDB } from '@/db/db.token';
import * as schema from '@/db/schema/schema';
import { PlatformAuthService } from './platform-auth.service';

class PlatformLoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;
}

@ApiTags('Platform')
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly auth: PlatformAuthService,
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
