import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Audited } from '@/audit/audited.decorator';
import { CreateReleaseDto } from './dto/create-release.dto';
import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  Req,
  Query,
} from '@nestjs/common';
import { CustomsService } from './customs.service';
import { DutyPaymentsService } from './duty-payments.service';
import { CreateDutyPaymentDto } from './dto/create-duty-payment.dto';
import { UpdateDeclarationItemDto } from './dto/update-declaration-item.dto';
import { CreateDeclarationDto } from './dto/create-declaration.dto';
import { RequiredPermission } from '@/auth/decorators/permissions.decorator';
import { Permission } from '@/auth/permissions';
import { AuthGuard } from '@nestjs/passport';
import { PermissionGuard } from '@/auth/guards/permissions.guards';

@Audited('customsDeclarations')
@ApiTags('Customs')
@ApiBearerAuth()
@Controller('customs')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class CustomsController {
  constructor(
    private readonly customsService: CustomsService,
    private readonly dutyPaymentsService: DutyPaymentsService,
  ) {}

  @Post()
  @RequiredPermission(Permission.CUSTOMS_WRITE)
  async createDeclaration(@Body() dto: CreateDeclarationDto, @Req() req: any) {
    return this.customsService.createDeclaration(
      dto.shipmentId,
      dto,
      req.user.userId,
    );
  }

  @Post(':id/assess')
  @RequiredPermission(Permission.CUSTOMS_WRITE)
  async assessDeclaration(@Param('id') declarationId: string, @Req() req: any) {
    return this.customsService.assessDeclaration(
      declarationId,
      req.user.userId,
    );
  }

  @Post(':id/payments')
  @RequiredPermission(Permission.CUSTOMS_WRITE)
  async recordPayment(
    @Param('id') declarationId: string,
    @Body() dto: CreateDutyPaymentDto,
    @Req() req: any,
  ) {
    return this.dutyPaymentsService.record(declarationId, dto, req.user.userId);
  }

  @Post(':id/release')
  @RequiredPermission(Permission.CUSTOMS_WRITE)
  async releaseDeclaration(
    @Param('id') declarationId: string,
    @Body() dto: CreateReleaseDto,
    @Req() req: any,
  ) {
    return this.customsService.releaseDeclaration(
      declarationId,
      dto,
      req.user.userId,
    );
  }

  @Get()
  @RequiredPermission(Permission.CUSTOMS_READ)
  async findAll(
    @Query('status') status?: string,
    @Query('shipmentId') shipmentId?: string,
  ) {
    return this.customsService.findAll({ status, shipmentId });
  }

  @Get('tariff/:hsCode')
  @RequiredPermission(Permission.CUSTOMS_READ)
  async getTariffByHsCode(@Param('hsCode') hsCode: string) {
    return this.customsService.getTariffByHsCode(hsCode);
  }

  @Get('shipment-context/:shipmentId')
  @RequiredPermission(Permission.CUSTOMS_READ)
  async getShipmentContext(@Param('shipmentId') shipmentId: string) {
    return this.customsService.getShipmentContext(shipmentId);
  }

  @Get(':id')
  @RequiredPermission(Permission.CUSTOMS_READ)
  async findOne(@Param('id') id: string) {
    return this.customsService.findOne(id);
  }

  @Patch(':id/items/:itemId')
  @RequiredPermission(Permission.CUSTOMS_WRITE)
  async overrideItemRate(
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateDeclarationItemDto,
    @Req() req: any,
  ) {
    return this.customsService.overrideItemRate(
      id,
      itemId,
      dto,
      req.user.userId,
    );
  }

  @Get(':id/payments')
  @RequiredPermission(Permission.CUSTOMS_READ)
  async getPayments(@Param('id') id: string) {
    return this.customsService.getPayments(id);
  }
}
