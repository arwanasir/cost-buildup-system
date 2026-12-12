import {
  Body,
  Controller,
  Delete,
  Get,
  Put,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsHexColor, IsOptional, IsString, MaxLength } from 'class-validator';
import { PermissionGuard } from '@/auth/guards/permissions.guards';
import { RequiredPermission } from '@/auth/decorators/permissions.decorator';
import { Permission } from '@/auth/permissions';
import { BrandingService, LOGO_MAX_BYTES } from './branding.service';

class UpdateBrandingDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string | null;

  /** #RRGGBB, or null to go back to the default colour. */
  @IsOptional()
  @IsHexColor()
  primaryColor?: string | null;
}

@ApiTags('Branding')
@ApiBearerAuth()
@Controller('branding')
@UseGuards(AuthGuard('jwt'), PermissionGuard)
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  /** Every signed-in user: the app dresses itself with this. */
  @Get()
  get() {
    return this.branding.get();
  }

  @Put()
  @RequiredPermission(Permission.SETTINGS_WRITE)
  update(@Body() dto: UpdateBrandingDto) {
    const color = dto.primaryColor;
    if (color && !/^#[0-9a-fA-F]{6}$/.test(color)) {
      throw new BadRequestException('Colour must look like #0F766E.');
    }
    return this.branding.update({
      name: dto.name,
      primaryColor: color === undefined ? undefined : color || null,
    });
  }

  @Post('logo')
  @RequiredPermission(Permission.SETTINGS_WRITE)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: LOGO_MAX_BYTES + 1 } }),
  )
  uploadLogo(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose a logo file.');
    return this.branding.setLogo(file);
  }

  @Delete('logo')
  @RequiredPermission(Permission.SETTINGS_WRITE)
  removeLogo() {
    return this.branding.removeLogo();
  }
}
