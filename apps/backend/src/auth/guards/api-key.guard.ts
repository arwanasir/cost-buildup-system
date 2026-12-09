import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers['x-api-key'];
    const validKey = this.configService.get<string>('ERP_API_KEY');

    // No key configured means the ERP integration is off: nothing may call in.
    if (!validKey || !apiKey || apiKey !== validKey) {
      throw new UnauthorizedException('Invalid API Key');
    }
    return true;
  }
}
