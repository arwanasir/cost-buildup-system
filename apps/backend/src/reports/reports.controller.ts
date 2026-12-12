import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { PlanLimitsService } from '@/plans/plan-limits.service';
import {
  Controller,
  Get,
  Query,
  UseGuards,
  Param,
  Res,
  Req,
  ForbiddenException,
  Inject,
  Optional,
  BadRequestException,
} from '@nestjs/common';
import { Response, Request } from 'express';
import { Role } from '../auth/permissions';
import { ReportExportService } from './report-export.service';
import { ReportsService } from './reports.service';
import { ReportFilterDto } from './dto/report-filter.dto';
import { AuthGuard } from '@nestjs/passport';
import { PermissionGuard } from '../auth/guards/permissions.guards';
import { RequiredPermission } from '../auth/decorators/permissions.decorator';
import { Permission } from '../auth/permissions';
import { Audited } from '../audit/audited.decorator';
import {
  columnLabel,
  isInternalIdColumn,
  sectionLabel,
  summariseArray,
} from './report-presentation';
import { DRIZZLE, DrizzleDB } from '../db/db.token';
import * as schema from '../db/schema';
import { eq } from 'drizzle-orm';

@Audited('reports')
@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly reportExportService: ReportExportService,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Optional() private readonly plans?: PlanLimitsService,
  ) {}

  private formatResponse(data: any) {
    const flatten = (value: any, prefix = ''): Record<string, any> => {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        return {};
      return Object.entries(value).reduce(
        (result, [key, nested]) => {
          const column = prefix ? `${prefix}.${key}` : key;
          if (Array.isArray(nested)) {
            result[column] = nested; // summarised below
          } else if (nested && typeof nested === 'object') {
            Object.assign(result, flatten(nested, column));
          } else {
            result[column] = nested;
          }
          return result;
        },
        {} as Record<string, any>,
      );
    };

    let sourceRows: any[];
    let sectioned = false;
    if (Array.isArray(data)) {
      sourceRows = data;
    } else if (data && typeof data === 'object') {
      const groups = Object.entries(data).filter(
        ([, value]) =>
          Array.isArray(value) &&
          (value.length === 0 ||
            value.every((row) => row && typeof row === 'object')),
      );
      if (groups.length > 0) {
        sectioned = true;
        sourceRows = groups.flatMap(([section, values]) =>
          (values as any[]).map((row) => ({ ...row, reportSection: section })),
        );
      } else {
        sourceRows = [data];
      }
    } else {
      sourceRows = [];
    }

    const unreadableLists = new Set<string>();
    const readableLists = new Set<string>();
    const flatRows = sourceRows.map((row) => {
      const out: Record<string, any> = { ...row, ...flatten(row) };
      // Lists of records become readable text; the rest stay as objects only
      // for the UI's expandable detail rows and never become columns.
      for (const [key, value] of Object.entries(out)) {
        if (Array.isArray(value)) {
          out[key] = summariseArray(value);
          (out[key] === undefined ? unreadableLists : readableLists).add(key);
        }
      }
      return out;
    });
    const columns = Array.from(
      new Set(
        flatRows.flatMap((row) =>
          Object.keys(row).filter((key) => {
            const value = row[key];
            return (
              (value === null || typeof value !== 'object') &&
              !isInternalIdColumn(key) &&
              !(unreadableLists.has(key) && !readableLists.has(key))
            );
          }),
        ),
      ),
    );
    if (sectioned && !columns.includes('reportSection')) {
      columns.unshift('reportSection');
    }

    return {
      columns,
      labels: Object.fromEntries(columns.map((c) => [c, columnLabel(c)])),
      rows: flatRows,
      totals: {},
      generated_at: new Date().toISOString(),
    };
  }

  @Get('landed-cost-by-shipment')
  @RequiredPermission(Permission.REPORT_LANDED_COST_SHIPMENT_READ)
  async getLandedCostByShipment(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getLandedCostByShipment(filters);
    return this.formatResponse(data);
  }

  @Get('landed-cost-by-item')
  @RequiredPermission(Permission.REPORT_LANDED_COST_ITEM_READ)
  async getLandedCostByItem(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getLandedCostByItem(filters);
    return this.formatResponse(data);
  }

  @Get('landed-cost-by-supplier')
  @RequiredPermission(Permission.REPORT_LANDED_COST_SUPPLIER_READ)
  async getLandedCostBySupplier(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getLandedCostBySupplier(filters);
    return this.formatResponse(data);
  }

  @Get('import-cost-summary')
  @RequiredPermission(Permission.REPORT_IMPORT_COST_SUMMARY_READ)
  async getImportCostSummary(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getImportCostSummary(filters);
    return this.formatResponse(data);
  }

  @Get('lc-status')
  @RequiredPermission(Permission.REPORT_LC_STATUS_READ)
  async getLcStatusReport(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getLcStatusReport(filters);
    return this.formatResponse(data);
  }

  @Get('customs-duty')
  @RequiredPermission(Permission.REPORT_CUSTOMS_DUTY_READ)
  async getCustomsDutyReport(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getCustomsDutyReport(filters);
    return this.formatResponse(data);
  }

  @Get('shipment-status')
  @RequiredPermission(Permission.REPORT_SHIPMENT_STATUS_READ)
  async getShipmentStatusReport(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getShipmentStatusReport(filters);
    return this.formatResponse(data);
  }

  @Get('cost-variance')
  @RequiredPermission(Permission.REPORT_COST_VARIANCE_READ)
  async getCostVarianceReport(@Query() filters: ReportFilterDto) {
    const data = await this.reportsService.getCostVarianceReport(filters);
    return this.formatResponse(data);
  }

  @Get('supplier-performance')
  @RequiredPermission(Permission.REPORT_SUPPLIER_PERFORMANCE_READ)
  async getSupplierPerformanceReport(@Query() filters: ReportFilterDto) {
    const data =
      await this.reportsService.getSupplierPerformanceReport(filters);
    return this.formatResponse(data);
  }

  @Get(':reportKey/export/:format')
  async exportReport(
    @Param('reportKey') reportKey: string,
    @Query() filters: ReportFilterDto,
    @Param('format') format: string,
    @Req() req: Request & { user?: { role?: Role } },
    @Res() res: Response,
  ) {
    if (!['pdf', 'excel', 'xlsx'].includes(format)) {
      throw new BadRequestException('format must be pdf, excel, or xlsx');
    }
    // PDF is on every plan; Excel export is a plan feature.
    if (format !== 'pdf') {
      await this.plans?.requireFeature('excelExport', 'Excel export');
    }

    const userRole = req.user?.role;
    if (!userRole) throw new ForbiddenException('User role not found');
    let permissions: Permission[] = [];
    if (userRole === Role.SYSTEM_ADMIN) {
      permissions = [Permission.ADMIN_ALL];
    } else {
      const rolePerms = await this.db.query.rolePermissions.findMany({
        where: eq(schema.rolePermissions.roleCode, userRole),
      });
      permissions = rolePerms.map((rp) => rp.permissionCode as Permission);
    }

    const keyMap: Record<string, { perm: Permission; method: string }> = {
      'landed-cost-by-shipment': {
        perm: Permission.REPORT_LANDED_COST_SHIPMENT_READ,
        method: 'getLandedCostByShipment',
      },
      'landed-cost-by-item': {
        perm: Permission.REPORT_LANDED_COST_ITEM_READ,
        method: 'getLandedCostByItem',
      },
      'landed-cost-by-supplier': {
        perm: Permission.REPORT_LANDED_COST_SUPPLIER_READ,
        method: 'getLandedCostBySupplier',
      },
      'import-cost-summary': {
        perm: Permission.REPORT_IMPORT_COST_SUMMARY_READ,
        method: 'getImportCostSummary',
      },
      'lc-status': {
        perm: Permission.REPORT_LC_STATUS_READ,
        method: 'getLcStatusReport',
      },
      'customs-duty': {
        perm: Permission.REPORT_CUSTOMS_DUTY_READ,
        method: 'getCustomsDutyReport',
      },
      'shipment-status': {
        perm: Permission.REPORT_SHIPMENT_STATUS_READ,
        method: 'getShipmentStatusReport',
      },
      'cost-variance': {
        perm: Permission.REPORT_COST_VARIANCE_READ,
        method: 'getCostVarianceReport',
      },
      'supplier-performance': {
        perm: Permission.REPORT_SUPPLIER_PERFORMANCE_READ,
        method: 'getSupplierPerformanceReport',
      },
    };

    const map = keyMap[reportKey];
    if (!map) throw new ForbiddenException('Invalid report key');

    if (
      !permissions.includes(map.perm) &&
      !permissions.includes(Permission.ADMIN_ALL)
    ) {
      throw new ForbiddenException('Access denied for this report');
    }

    const data = await (this.reportsService as any)[map.method](filters);
    const formatted = {
      ...this.formatResponse(data),
      title: sectionLabel(reportKey.replace(/-/g, '_')),
    };

    if (format === 'pdf') {
      const buffer = await this.reportExportService.toPdf(formatted);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=${reportKey}.pdf`,
      );
      return res.send(buffer);
    } else {
      const buffer = await this.reportExportService.toExcel(formatted);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=${reportKey}.xlsx`,
      );
      return res.send(buffer);
    }
  }
}
