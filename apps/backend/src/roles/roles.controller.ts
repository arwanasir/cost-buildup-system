import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Audited } from '@/audit/audited.decorator';
import {
  RequiredAnyPermission,
  RequiredPermission,
} from '@/auth/decorators/permissions.decorator';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import { Permission } from '@/auth/permissions';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { UpdateRolePermissionsDto } from './dto/update-role-permissions.dto';
import { RolesService } from './roles.service';

@Audited('roles')
@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@Controller('roles')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequiredAnyPermission(
    Permission.ROLES_READ,
    Permission.ROLES_WRITE,
    Permission.USERS_READ,
    Permission.USERS_WRITE,
  )
  findAll() {
    return this.rolesService.findAllRoles();
  }

  @Get(':code')
  @RequiredAnyPermission(
    Permission.ROLES_READ,
    Permission.ROLES_WRITE,
    Permission.USERS_READ,
    Permission.USERS_WRITE,
  )
  findOne(@Param('code') code: string) {
    return this.rolesService.findOneRole(code);
  }

  @Post()
  @RequiredPermission(Permission.ROLES_WRITE)
  create(@Body() dto: CreateRoleDto) {
    return this.rolesService.createRole(dto);
  }

  @Patch(':code')
  @RequiredPermission(Permission.ROLES_WRITE)
  update(@Param('code') code: string, @Body() dto: UpdateRoleDto) {
    return this.rolesService.updateRole(code, dto);
  }

  @Put(':code/permissions')
  @RequiredPermission(Permission.ROLES_WRITE)
  updatePermissions(
    @Param('code') code: string,
    @Body() dto: UpdateRolePermissionsDto,
  ) {
    return this.rolesService.updateRolePermissions(code, dto.permissions);
  }

  @Delete(':code')
  @HttpCode(HttpStatus.OK)
  @RequiredPermission(Permission.ROLES_WRITE)
  remove(@Param('code') code: string) {
    return this.rolesService.deleteRole(code);
  }
}

@ApiTags('Roles & Permissions')
@ApiBearerAuth()
@Controller('permissions')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class PermissionsController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @RequiredAnyPermission(
    Permission.ROLES_READ,
    Permission.ROLES_WRITE,
    Permission.USERS_READ,
    Permission.USERS_WRITE,
  )
  getCatalog() {
    return this.rolesService.getPermissionCatalog();
  }
}
