import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Audited } from '@/audit/audited.decorator';
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { AuthGuard } from '@nestjs/passport';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import {
  RequiredAnyPermission,
  RequiredPermission,
} from '@/auth/decorators/permissions.decorator';
import { Permission } from '@/auth/permissions';
import { ResetPasswordAdminDto } from './dto/reset-password-admin.dto';
import { Request } from 'express';

@Audited('users')
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch('me/language')
  @RequiredPermission() // Empty array means no specific permissions required beyond being logged in
  updateLanguage(
    @Req() req: Request & { user: { userId: string } },
    @Body('language') language: string,
  ) {
    return this.usersService.updateLanguage(req.user.userId, language);
  }

  @Post()
  @RequiredPermission(Permission.USERS_WRITE)
  create(@Body() createUserDto: CreateUserDto) {
    return this.usersService.create(createUserDto);
  }

  @Get()
  @RequiredAnyPermission(
    Permission.USERS_READ,
    Permission.USERS_WRITE,
    Permission.ROLES_READ,
  )
  findAll() {
    return this.usersService.findAll();
  }

  @Patch(':id')
  @RequiredPermission(Permission.USERS_WRITE)
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.usersService.update(id, updateUserDto);
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  @RequiredPermission(Permission.USERS_WRITE)
  deactivate(@Param('id') id: string) {
    return this.usersService.deactivate(id);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @RequiredPermission(Permission.USERS_WRITE)
  resetPassword(
    @Param('id') id: string,
    @Body() resetPasswordDto: ResetPasswordAdminDto,
  ) {
    return this.usersService.resetPassword(id, resetPasswordDto.newPassword);
  }
}
