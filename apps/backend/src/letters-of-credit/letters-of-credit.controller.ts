import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Audited } from '@/audit/audited.decorator';
import {
  Controller,
  Post,
  Body,
  Req,
  Param,
  Patch,
  UseGuards,
  Get,
  Query,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { LettersOfCreditService } from './letters-of-credit.service';
import { LcStatusService } from './lc-status.service';
import { LcAlertScheduler } from './lc-alert.scheduler';
import { CreateLcDto } from './dto/create-lc.dto';
import { AmendLcDto } from './dto/amend-lc.dto';
import { AddBankChargeDto } from './dto/add-bank-charge.dto';
import { UpdateLcDto, MarkDocumentReceivedDto } from './dto/update-lc.dto';
import { AuthGuard } from '@nestjs/passport';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import { RequiredPermission } from '@/auth/decorators/permissions.decorator';
import { Permission } from '@/auth/permissions';

@Audited('lettersOfCredit')
@ApiTags('LettersOfCredit')
@ApiBearerAuth()
@Controller('letters-of-credit')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class LettersOfCreditController {
  constructor(
    private readonly lettersOfCreditService: LettersOfCreditService,
    private readonly lcStatusService: LcStatusService,
    private readonly lcAlertScheduler: LcAlertScheduler,
  ) {}

  @Post()
  @RequiredPermission(Permission.LC_WRITE)
  async create(@Body() createLcDto: CreateLcDto, @Req() req: any) {
    return this.lettersOfCreditService.create(createLcDto, req.user.userId);
  }

  @Post(':id/gm-approve')
  @RequiredPermission(Permission.LC_APPROVE)
  async gmApprove(@Param('id') id: string, @Req() req: any) {
    return this.lettersOfCreditService.gmApprove(id, req.user.userId);
  }

  @Patch(':id/status')
  @RequiredPermission(Permission.LC_WRITE)
  async transitionStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Body('remarks') remarks: string | undefined,
    @Req() req: any,
  ) {
    return this.lcStatusService.transition(
      id,
      status,
      req.user.userId,
      remarks,
    );
  }
  @Get()
  @RequiredPermission(Permission.LC_READ)
  async findAll(
    @Query('status') status?: string,
    @Query('supplierId') supplierId?: string,
    @Query('expiringWithinDays') expiringWithinDays?: number,
  ) {
    return this.lettersOfCreditService.findAll({
      status,
      supplierId,
      expiringWithinDays,
    });
  }

  @Get(':id')
  @RequiredPermission(Permission.LC_READ)
  async findOne(@Param('id') id: string) {
    return this.lettersOfCreditService.findOne(id);
  }

  @Patch(':id')
  @RequiredPermission(Permission.LC_WRITE)
  async update(
    @Param('id') id: string,
    @Body() updateLcDto: UpdateLcDto,
    @Req() req: any,
  ) {
    return this.lettersOfCreditService.update(id, updateLcDto, req.user.userId);
  }

  @Get(':id/charges')
  @RequiredPermission(Permission.LC_READ)
  async getCharges(@Param('id') id: string) {
    return this.lettersOfCreditService.getCharges(id);
  }

  @Post(':id/charges')
  @RequiredPermission(Permission.LC_WRITE)
  async addCharge(
    @Param('id') id: string,
    @Body() dto: AddBankChargeDto,
    @Req() req: any,
  ) {
    return this.lettersOfCreditService.addCharge(id, dto, req.user.userId);
  }

  @Patch(':id/charges/:chargeId')
  @RequiredPermission(Permission.LC_WRITE)
  async updateCharge(
    @Param('id') id: string,
    @Param('chargeId') chargeId: string,
    @Body() dto: AddBankChargeDto,
    @Req() req: any,
  ) {
    return this.lettersOfCreditService.updateCharge(
      id,
      chargeId,
      dto,
      req.user.userId,
    );
  }

  @Patch(':id/documents/:docId')
  @RequiredPermission(Permission.LC_WRITE)
  async markDocumentReceived(
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Body() dto: MarkDocumentReceivedDto,
  ) {
    return this.lettersOfCreditService.markDocumentReceived(
      id,
      docId,
      dto.isReceived,
    );
  }

  @Post(':id/documents/:docId/upload')
  @RequiredPermission(Permission.LC_WRITE)
  @UseInterceptors(FileInterceptor('file'))
  async uploadDocument(
    @Param('id') id: string,
    @Param('docId') docId: string,
    @Req() req: any,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }),
          new FileTypeValidator({
            fileType: /^(application\/pdf|image\/jpeg|image\/png)$/,
          }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Document file is required.');
    }
    return this.lettersOfCreditService.uploadDocument(
      id,
      docId,
      file,
      req.user.userId,
    );
  }

  @Post('alerts/run')
  @RequiredPermission(Permission.ADMIN_ALL)
  async runAlertsManually() {
    await this.lcAlertScheduler.checkLcAlertsForTenant();
    return { success: true, message: 'LC Alert Scheduler triggered manually' };
  }

  @Post(':id/amendments')
  @RequiredPermission(Permission.LC_WRITE)
  async amend(
    @Param('id') id: string,
    @Body() amendLcDto: AmendLcDto,
    @Req() req: any,
  ) {
    return this.lettersOfCreditService.amend(id, amendLcDto, req.user.userId);
  }
}
