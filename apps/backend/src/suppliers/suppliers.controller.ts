import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Audited } from '@/audit/audited.decorator';
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseUUIDPipe,
  UseGuards,
  Req,
  Query,
} from '@nestjs/common';
import { SuppliersService } from './suppliers.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreateBankAccountDto } from './dto/create-bank-account.dto';
import { UpdateBankAccountDto } from './dto/update-bank-account.dto';
import { CreateSupplierPaymentDto } from './dto/create-supplier-payment.dto';
import { AuthGuard } from '@nestjs/passport';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import {
  RequiredAnyPermission,
  RequiredPermission,
} from '@/auth/decorators/permissions.decorator';
import { Permission } from '@/auth/permissions';
import { Request } from 'express';

@Audited('suppliers')
@ApiTags('Suppliers')
@ApiBearerAuth()
@Controller('suppliers')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Post()
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  create(
    @Body() createSupplierDto: CreateSupplierDto,
    @Req() req: Request & { user: { userId: string } },
  ) {
    return this.suppliersService.create(createSupplierDto, req.user.userId);
  }

  @Get()
  @RequiredAnyPermission(
    Permission.SUPPLIER_READ,
    Permission.SUPPLIER_PAYMENT_READ,
  )
  findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('isActive') isActive?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 10;
    const isActiveBool =
      isActive !== undefined ? isActive === 'true' : undefined;

    return this.suppliersService.findAll(
      pageNum,
      limitNum,
      search,
      isActiveBool,
    );
  }

  @Get('payments')
  @RequiredPermission(Permission.SUPPLIER_PAYMENT_READ)
  findAllPayments(
    @Query('supplierId', new ParseUUIDPipe({ optional: true }))
    supplierId?: string,
    @Query('invoiceReference') invoiceReference?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.suppliersService.findPayments({
      supplierId,
      invoiceReference,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
    });
  }

  @Get(':id')
  @RequiredAnyPermission(
    Permission.SUPPLIER_READ,
    Permission.SUPPLIER_PAYMENT_READ,
  )
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.suppliersService.findOne(id);
  }

  @Patch(':id')
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() updateSupplierDto: UpdateSupplierDto,
    @Req() req: Request & { user: { userId: string } },
  ) {
    return this.suppliersService.update(id, updateSupplierDto, req.user.userId);
  }

  @Delete(':id/deactivate')
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  deactivate(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.suppliersService.deactivate(id);
  }

  @Patch(':id/reactivate')
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  reactivate(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.suppliersService.reactivate(id);
  }

  @Post(':id/bank-accounts')
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  addBankAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateBankAccountDto,
  ) {
    return this.suppliersService.addBankAccount(id, dto);
  }

  @Patch(':id/bank-accounts/:accountId')
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  updateBankAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Body() dto: UpdateBankAccountDto,
  ) {
    return this.suppliersService.updateBankAccount(id, accountId, dto);
  }

  @Delete(':id/bank-accounts/:accountId')
  @RequiredPermission(Permission.SUPPLIER_WRITE)
  removeBankAccount(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
  ) {
    return this.suppliersService.removeBankAccount(id, accountId);
  }

  @Get(':supplierId/payments')
  @RequiredPermission(Permission.SUPPLIER_PAYMENT_READ)
  findSupplierPayments(
    @Param('supplierId', new ParseUUIDPipe()) supplierId: string,
    @Query('invoiceReference') invoiceReference?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.suppliersService.findSupplierPayments(supplierId, {
      invoiceReference,
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
    });
  }

  @Post(':supplierId/payments')
  @Audited('supplierPayments')
  @RequiredPermission(Permission.SUPPLIER_PAYMENT_WRITE)
  recordPayment(
    @Param('supplierId', new ParseUUIDPipe()) supplierId: string,
    @Body() dto: CreateSupplierPaymentDto,
    @Req() req: Request & { user: { userId: string } },
  ) {
    return this.suppliersService.recordPayment(
      supplierId,
      dto,
      req.user.userId,
    );
  }

  @Get(':id/purchase-orders')
  @RequiredPermission(Permission.PO_READ)
  findSupplierPurchaseOrders(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 10;

    return this.suppliersService.findSupplierPurchaseOrders(
      id,
      pageNum,
      limitNum,
    );
  }
}
