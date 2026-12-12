import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ProvisioningKeyGuard } from './provisioning-key.guard';
import { ProvisioningService } from './provisioning.service';

class ProvisionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  companyName!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(63)
  slug!: string;

  @IsEmail()
  @MaxLength(255)
  adminEmail!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(200)
  adminName!: string;

  @IsString()
  @Matches(/^[a-z0-9_-]{2,30}$/)
  planCode!: string;

  /** Months paid for (1, 3, 6 or 12 on the website). */
  @IsInt()
  @Min(1)
  @Max(60)
  months!: number;

  /** The website's order id; makes retries safe. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  orderRef?: string;
}

class RenewDto {
  @IsInt()
  @Min(1)
  @Max(60)
  months!: number;
}

class ChangePlanDto {
  @IsString()
  @Matches(/^[a-z0-9_-]{2,30}$/)
  planCode!: string;
}

class PackDto {
  @IsInt()
  @Min(1)
  @Max(10000)
  shipments!: number;
}

/** The API the website calls after Chapa confirms a payment. */
@ApiTags('Provisioning')
@ApiHeader({ name: 'x-provisioning-key', required: true })
@UseGuards(ProvisioningKeyGuard)
@Controller('provisioning')
export class ProvisioningController {
  constructor(private readonly service: ProvisioningService) {}

  /** Live check for the "workspace address" field in the cart form. */
  @Get('workspaces/availability')
  availability(@Query('slug') slug = '') {
    return this.service.checkSlug(slug);
  }

  @Post('workspaces')
  create(@Body() dto: ProvisionDto) {
    return this.service.provision(dto);
  }

  @Get('workspaces/:slug')
  get(@Param('slug') slug: string) {
    return this.service.get(slug);
  }

  @Post('workspaces/:slug/renew')
  @HttpCode(HttpStatus.OK)
  renew(@Param('slug') slug: string, @Body() dto: RenewDto) {
    return this.service.renew(slug, dto.months);
  }

  @Post('workspaces/:slug/plan')
  @HttpCode(HttpStatus.OK)
  plan(@Param('slug') slug: string, @Body() dto: ChangePlanDto) {
    return this.service.changePlan(slug, dto.planCode);
  }

  @Post('workspaces/:slug/shipment-pack')
  @HttpCode(HttpStatus.OK)
  pack(@Param('slug') slug: string, @Body() dto: PackDto) {
    return this.service.addShipmentPack(slug, dto.shipments);
  }

  @Post('workspaces/:slug/suspend')
  @HttpCode(HttpStatus.OK)
  suspend(@Param('slug') slug: string) {
    return this.service.setStatus(slug, 'suspended');
  }

  @Post('workspaces/:slug/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(@Param('slug') slug: string) {
    return this.service.setStatus(slug, 'active');
  }

  @Post('workspaces/:slug/resend-activation')
  @HttpCode(HttpStatus.OK)
  resend(@Param('slug') slug: string) {
    return this.service.resendActivation(slug);
  }
}
