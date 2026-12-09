import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { isErpEnabled } from './erp-sync/erp-enabled';
import { AppService } from './app.service';

@ApiTags('App')
@ApiBearerAuth()
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /** Tells the UI which optional integrations this deployment has. */
  @Get('system/capabilities')
  @UseGuards(AuthGuard('jwt'))
  getCapabilities() {
    return { erpIntegration: isErpEnabled() };
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
