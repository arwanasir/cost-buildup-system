import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isMultiTenant } from '@/tenancy/tenant-context';

const digest = (v: string) => createHash('sha256').update(v).digest();

/**
 * Protects the provisioning API. The website sends the shared secret in the
 * `x-provisioning-key` header. With no key configured the API is off, and it
 * does not exist at all in a single-customer installation.
 */
@Injectable()
export class ProvisioningKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    if (!isMultiTenant()) throw new NotFoundException();
    const configured = this.config.get<string>('PROVISIONING_API_KEY');
    const sent = context.switchToHttp().getRequest().headers[
      'x-provisioning-key'
    ];
    if (
      !configured ||
      typeof sent !== 'string' ||
      !timingSafeEqual(digest(sent), digest(configured))
    ) {
      throw new UnauthorizedException('Invalid provisioning key');
    }
    return true;
  }
}
